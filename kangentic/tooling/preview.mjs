/**
 * A local preview of analytics on a copy of production's data, for the /preview skill
 * (.claude/skills/preview/SKILL.md). It runs this checkout's Umami source in dev mode against the
 * newest nightly dump, so a change to Umami source or to a board layout can be seen on real data
 * before it ships.
 *
 *   node kangentic/tooling/preview.mjs up      [--port 7350] [--db-port 7349]
 *   node kangentic/tooling/preview.mjs wait    [--port 7350]
 *   node kangentic/tooling/preview.mjs boards  [--port 7350]
 *   node kangentic/tooling/preview.mjs stop    [--port 7350] [--db-port 7349]
 *
 * up      Everything, in one run that stays up: the dev server starts while the copy loads, and
 *         once both are ready it applies this checkout's BOARD_LAYOUTS to the copy, signs in as the
 *         copy's admin, and prints `preview: ready at http://localhost:<port>/_preview`. That
 *         address signs the browser in, in English (UK), and opens the desktop dashboard.
 *           The copy: a throwaway Postgres (compose.yml's pinned image and settings, on loopback
 *         only), the newest nightly dump streamed straight into it from the box's volume, its
 *         SHA-256 checked against the box's, restored and deleted, any migration this branch adds
 *         and the agents' SQL views (sql/agent-role.sql) applied, and passwords local to the copy.
 *         The dump never lands on this machine's disk: the only copy of the data is inside the
 *         container. A copy this checkout left running that already holds the newest dump is used
 *         again rather than pulled twice.
 *           The dev server: `next dev` on this checkout behind a small proxy on --port, which serves
 *         kangentic/umami/en-GB.json where production mounts it, and answers only localhost.
 * wait    Prints what `up` has done so far, and returns once it is ready (exit 0) or has failed
 *         (exit 1). `up` runs in the background, so this is how a caller waits on it.
 * boards  Rewrites the copy's four boards to this checkout's BOARD_LAYOUTS again, after an edit to
 *         setup.mjs, on the local copy only, and prints their addresses.
 * stop    Ends the dev server, removes this checkout's container and the copy with it (another
 *         checkout's is left running), and checks the ports it freed are free again.
 *
 * The box is only read, over `ssh $ANALYTICS_SSH_TARGET` (relay-prod by default, as in
 * deploy/install-box.sh), by three commands run as `analytics`: `ls`, `sha256sum` and `cat`, on
 * /mnt/analytics/backups. Nothing here can reach production's Umami: every board write goes to
 * this machine's loopback on --port, and port 3310, the README's port forward to production, which
 * setup.mjs uses when UMAMI_URL is unset, is refused outright.
 *
 * Exit 0 on success, 1 when a step fails, 2 for a usage error.
 */
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { isEntrypoint } from './lib/is-entrypoint.mjs';

const CHECKOUT_ROOT = path.join(import.meta.dirname, '..', '..');
const COMPOSE_FILE = path.join(CHECKOUT_ROOT, 'kangentic', 'compose.yml');
const AGENT_ROLE_FILE = path.join(CHECKOUT_ROOT, 'kangentic', 'sql', 'agent-role.sql');
const LABEL_FILE = path.join(CHECKOUT_ROOT, 'kangentic', 'umami', 'en-GB.json');
const STATE_DIRECTORY = path.join(CHECKOUT_ROOT, '.kangentic');
// Next 16 keeps `next dev`'s output, and Turbopack's cache, apart from a build's (`.next/dev`).
const DEV_OUTPUT_DIRECTORY = path.join(CHECKOUT_ROOT, '.next', 'dev');

export const COMMANDS = ['up', 'wait', 'boards', 'stop'];
export const DEFAULT_PORT = 7350;
export const DEFAULT_DATABASE_PORT = 7349;
// kangentic/README.md, "First stand-up": the SSH port forward to production's Umami. setup.mjs
// falls back to it when UMAMI_URL is unset, which is how a board run meant for a local copy once
// risked rewriting production's boards.
export const PRODUCTION_FORWARD_PORT = 3310;
export const BACKUP_DIRECTORY = '/mnt/analytics/backups';
// Where production mounts the label file over Umami's own English (UK) (compose.yml, the umami
// service's volumes), and where Umami's client fetches it (src/components/hooks/useLocale.ts).
export const LABEL_PATH = '/intl/messages/en-GB.json';
// The proxy's own page, which signs the browser in and opens FIRST_PAGE. Next's App Router never
// routes a folder whose name starts with an underscore, so no Umami page can ever sit here.
export const ENTRY_PATH = '/_preview';
// Every credential below belongs to the copy alone, and says so. None is production's.
export const LOCAL_DATABASE_PASSWORD = 'preview-local-only';
export const LOCAL_APP_SECRET = 'preview-local-only-not-the-production-secret';
export const LOCAL_ADMIN_PASSWORD = 'preview-local-admin';
export const LOCAL_AGENT_PASSWORD = 'preview-local-agent';
// What the entry page opens. Umami's own boards are one click away, in the page's menu.
export const FIRST_PAGE = '/insights/desktop';
// Umami's own localStorage keys (src/lib/constants.ts, AUTH_TOKEN and LOCALE_CONFIG).
const AUTH_STORAGE_KEY = 'umami.auth';
const LOCALE_STORAGE_KEY = 'umami.locale';
// Marks the copy a container holds once it is complete, so a later `up` can use it again.
const RESTORED_MARKER_PREFIX = 'kangentic-restored-';
const CHECKOUT_LABEL = 'kangentic.preview.checkout';
// What `up` compiles while the copy loads: the pages a session opens first, and the API routes they
// and setup.mjs call. Each route compiles in about 0.85 s on its first call, and
// setup.mjs calls them one after another (measured, task #9). A request without a sign-in compiles
// a route as fully as one with it. A route missing here compiles on its first call, so this list
// only ever costs speed, never a wrong page.
const WARM_ID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
export const WARM_PATHS = [
  FIRST_PAGE,
  '/api/insights/desktop/summary',
  '/api/insights/desktop/properties',
  '/api/insights/desktop/live',
  '/api/insights/desktop/layout',
  '/api/insights/desktop/growth',
  '/api/insights/desktop/sessions',
  '/login',
  `/boards/${WARM_ID}`,
  `/api/teams/${WARM_ID}`,
  `/api/teams/${WARM_ID}/websites`,
  `/api/teams/${WARM_ID}/boards`,
  `/api/teams/${WARM_ID}/users`,
  `/api/boards/${WARM_ID}`,
  `/api/websites/${WARM_ID}`,
  `/api/websites/${WARM_ID}/goals`,
  `/api/websites/${WARM_ID}/goals/${WARM_ID}`,
  `/api/websites/${WARM_ID}/goals/${WARM_ID}/stats`,
  `/api/websites/${WARM_ID}/daterange`,
  `/api/websites/${WARM_ID}/stats`,
  `/api/websites/${WARM_ID}/pageviews`,
  `/api/websites/${WARM_ID}/metrics`,
  `/api/websites/${WARM_ID}/events/stats`,
  `/api/websites/${WARM_ID}/event-data/values`,
];
// backup.sh's names, and only those: a `.partial` is a dump still being written.
const DUMP_NAME = /^umami-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.dump$/;

class UsageError extends Error {}

// ---------------------------------------------------------------------------------------------
// Pure helpers, exported for kangentic/test/preview.test.mjs.

/** The command and its ports, or a UsageError for anything else. */
export function parseCommandLine(args) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      strict: true,
      allowPositionals: true,
      options: { port: { type: 'string' }, 'db-port': { type: 'string' } },
    });
  } catch (error) {
    throw new UsageError(error.message);
  }
  const [command, ...extra] = parsed.positionals;
  if (!COMMANDS.includes(command)) throw new UsageError(`name one command: ${COMMANDS.join(', ')}`);
  if (extra.length > 0) throw new UsageError(`unexpected argument: ${extra.join(' ')}`);
  const port = parsePort(parsed.values.port, DEFAULT_PORT, '--port');
  const databasePort = parsePort(parsed.values['db-port'], DEFAULT_DATABASE_PORT, '--db-port');
  if (port === databasePort) throw new UsageError('--port and --db-port must differ');
  return { command, port, databasePort };
}

function parsePort(value, fallback, flag) {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value)) throw new UsageError(`${flag} takes a port number, not ${value}`);
  const port = Number(value);
  if (port < 1024 || port > 65535) throw new UsageError(`${flag} must be between 1024 and 65535`);
  if (port === PRODUCTION_FORWARD_PORT) {
    throw new UsageError(`${flag} ${PRODUCTION_FORWARD_PORT} is the port forward to production (kangentic/README.md, "First stand-up")`);
  }
  return port;
}

/** The newest dump in a listing of the backups directory, or undefined when there is none. */
export function newestDumpName(listing) {
  return listing
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => DUMP_NAME.test(line))
    .sort()
    .at(-1);
}

/** The moment a dump was taken, from its name, as an ISO timestamp. */
export function dumpTakenAt(dumpName) {
  const match = DUMP_NAME.exec(dumpName);
  if (!match) throw new UsageError(`not a nightly dump's name: ${dumpName}`);
  const [, year, month, day, hour, minute, second] = match;
  return `${year}-${month}-${day}T${hour}:${minute}:${second}Z`;
}

/**
 * The command run on the box for each of the three reads, as the `analytics` user (`-i`: its own
 * home, kangentic/README.md, "Backup and restore"). A dump's name is checked first, so nothing
 * but a name backup.sh writes ever reaches the remote shell.
 */
export function remoteCommand(kind, dumpName) {
  if (kind === 'list') return `sudo -iu analytics ls -1 ${BACKUP_DIRECTORY}`;
  if (!DUMP_NAME.test(dumpName ?? '')) throw new UsageError(`not a nightly dump's name: ${dumpName}`);
  if (kind === 'hash') return `sudo -iu analytics sha256sum ${BACKUP_DIRECTORY}/${dumpName}`;
  if (kind === 'read') return `sudo -iu analytics cat ${BACKUP_DIRECTORY}/${dumpName}`;
  throw new UsageError(`no remote command ${kind}`);
}

/** The SHA-256 that `sha256sum` printed. */
export function parseSha256(output) {
  const match = /^([0-9a-f]{64})\s/.exec(output.trim());
  if (!match) throw new Error('the box did not answer with a SHA-256');
  return match[1];
}

/**
 * Refuses a copy whose SHA-256 is not the box's, so a truncated or altered dump is never restored.
 * The box's answer must be a SHA-256 itself, so two missing answers can never match.
 */
export function assertCopyMatches({ expectedSha256, sha256, bytes }) {
  if (!/^[0-9a-f]{64}$/.test(expectedSha256 ?? '') || sha256 !== expectedSha256) {
    throw new Error(`the copy's SHA-256 does not match the box's (${bytes} bytes arrived)`);
  }
}

/**
 * Copies `source` into `destination`, hashing it on the way, and answers its SHA-256 and size. It
 * rejects when either side fails mid-copy: `pipeline` listens for an error on every stream, where
 * `.pipe()` left a destination's EPIPE (docker exec dying mid-copy) to crash the run past every
 * cleanup, its dev server and container left running.
 */
export async function copyHashed(source, destination) {
  const hash = crypto.createHash('sha256');
  let bytes = 0;
  const hashing = new Transform({
    transform(chunk, _encoding, callback) {
      hash.update(chunk);
      bytes += chunk.length;
      callback(null, chunk);
    },
  });
  await pipeline(source, hashing, destination);
  return { sha256: hash.digest('hex'), bytes };
}

/** A service's lines in a compose file's text, up to the next key at service depth or above. */
function serviceLines(composeText, service) {
  const lines = composeText.split(/\r?\n/);
  const start = lines.findIndex((line) => line === `  ${service}:` || line.startsWith(`  ${service}: `));
  if (start === -1) throw new Error(`compose.yml has no ${service} service`);
  const body = [];
  for (const line of lines.slice(start + 1)) {
    // A comment sits at any indent, so only a key at service depth or above ends the service.
    if (/^\s*#/.test(line)) continue;
    if (/^ {0,2}\S/.test(line)) break;
    body.push(line);
  }
  return body;
}

/** The image compose.yml pins for the database, so pg_restore runs the dump's own version. */
export function pinnedPostgresImage(composeText) {
  for (const line of serviceLines(composeText, 'db')) {
    const match = line.match(/^ {4}image:\s*(\S+)\s*$/);
    if (match) return match[1];
  }
  throw new Error('the db service in compose.yml has no image');
}

/**
 * The settings compose.yml starts the database with (`-c name=value`), as arguments for the image,
 * so a query is planned on the copy the way production plans it.
 */
export function databaseSettings(composeText) {
  const settings = [];
  let inCommand = false;
  for (const line of serviceLines(composeText, 'db')) {
    if (/^ {4}\S/.test(line)) {
      inCommand = /^ {4}command:\s*$/.test(line);
      continue;
    }
    const match = inCommand && line.match(/^ {6}- ([a-z_]+=\S+)\s*$/);
    if (match) settings.push('-c', match[1]);
  }
  if (settings.length === 0) throw new Error('the db service in compose.yml has no settings');
  return settings;
}

/**
 * The umami service's literal environment in compose.yml (FAVICON_URL, SALT_ROTATION and the
 * rest), so the copy runs with production's settings. An entry that reads a variable from the
 * box's .env (`${...}`: the database address, the app secret) is left out: the copy has its own.
 */
export function umamiLiteralEnvironment(composeText) {
  const environment = {};
  let inEnvironment = false;
  for (const line of serviceLines(composeText, 'umami')) {
    if (/^ {4}\S/.test(line)) {
      inEnvironment = /^ {4}environment:\s*$/.test(line);
      continue;
    }
    if (!inEnvironment) continue;
    const match = line.match(/^ {6}([A-Z][A-Z0-9_]*):\s*(.*?)\s*$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    const value = rawValue.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
    if (value.includes('${')) continue;
    environment[key] = value;
  }
  return environment;
}

export function databaseUrl(databasePort) {
  return `postgresql://umami:${LOCAL_DATABASE_PASSWORD}@127.0.0.1:${databasePort}/umami`;
}

/** The agents' login on the copy, as compose.yml gives it to Umami in production. */
export function agentDatabaseUrl(databasePort) {
  return `postgresql://umami_agent:${LOCAL_AGENT_PASSWORD}@127.0.0.1:${databasePort}/umami`;
}

export function containerName(databasePort) {
  return `analytics-preview-${databasePort}`;
}

/**
 * Removes the container and the copy with it. The Postgres image keeps its data in an anonymous
 * volume, which `--rm` deletes only when the container exits by itself: a `docker rm -f` without
 * `-v` left the restored copy of production behind in a dangling volume (measured, task #9).
 */
export function removeContainerArguments(databasePort) {
  return ['rm', '-f', '-v', containerName(databasePort)];
}

/** The name of the file that marks a container's copy of `dumpName` as complete. */
export function restoredMarkerName(dumpName) {
  if (!DUMP_NAME.test(dumpName ?? '')) throw new UsageError(`not a nightly dump's name: ${dumpName}`);
  return `${RESTORED_MARKER_PREFIX}${dumpName}`;
}

/** The dump a container's copy was completed from, read off a listing of its /tmp. */
export function restoredDumpFromListing(listing) {
  return listing
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith(RESTORED_MARKER_PREFIX))
    .map((line) => line.slice(RESTORED_MARKER_PREFIX.length))
    .filter((name) => DUMP_NAME.test(name))
    .sort()
    .at(-1);
}

/**
 * What `up` does with the container on the database port: `create` one, `reuse` a running copy of
 * the newest dump that this checkout made, `replace` one of this checkout's that is stopped,
 * unfinished or older, or `refuse` one it did not make (another checkout's preview, which that
 * checkout's `stop` would remove from under this one).
 */
export function copyPlan({ containerState, containerCheckout, restoredDump, newestDump, checkout }) {
  if (containerState === 'absent') return 'create';
  if (containerCheckout !== checkout) return 'refuse';
  if (containerState === 'running' && restoredDump !== undefined && restoredDump === newestDump) return 'reuse';
  return 'replace';
}

/**
 * Whether `stop` removes the container on the database port: only one this checkout made, as
 * copyPlan holds for `up`. Every checkout's preview defaults to the same port, and so to the same
 * container name, and removing another's would delete its copy from under its running dev server.
 */
export function stopRemovesContainer({ containerState, containerCheckout, checkout }) {
  return containerState !== 'absent' && containerCheckout === checkout;
}

/** The dev server's environment: production's literal settings, the copy's own credentials. */
export function previewEnvironment({ composeText, databasePort, baseEnvironment = process.env }) {
  return {
    ...baseEnvironment,
    ...umamiLiteralEnvironment(composeText),
    DATABASE_URL: databaseUrl(databasePort),
    AGENT_DATABASE_URL: agentDatabaseUrl(databasePort),
    APP_SECRET: LOCAL_APP_SECRET,
    NEXT_TELEMETRY_DISABLED: '1',
    DISABLE_TELEMETRY: '1',
    DISABLE_UPDATES: '1',
  };
}

/** Refuses any address but this machine's loopback on the preview's own port. */
export function assertLocalPreviewUrl(address, port) {
  let url;
  try {
    url = new URL(address);
  } catch {
    throw new UsageError(`not an address: ${address}`);
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'http:' || !loopback || url.port !== String(port) || port === PRODUCTION_FORWARD_PORT) {
    throw new UsageError(`${address} is not this machine's preview on port ${port}; the preview writes to nothing else`);
  }
  return url;
}

/**
 * Whether a request's Host header names this machine's preview on its own port. Anything else is
 * a page on another site reaching loopback through a name it controls (DNS rebinding), which must
 * never read a copy of production's data or the entry page's sign-in.
 */
export function isPreviewHost(hostHeader, port) {
  if (typeof hostHeader !== 'string') return false;
  return ['localhost', '127.0.0.1', '[::1]'].some((host) => hostHeader.toLowerCase() === `${host}:${port}`);
}

/**
 * Whether a request's Origin header, when it has one, is this machine's preview. A page on another
 * site that calls http://localhost:<port> directly sends the right Host but its own Origin, and
 * Umami's API answers any origin (next.config.ts), while the copy's password is in this public
 * repository. A request with no Origin is not a cross-site browser request: a same-origin GET, or
 * setup.mjs.
 */
export function isPreviewOrigin(originHeader, port) {
  if (originHeader === undefined) return true;
  if (typeof originHeader !== 'string') return false;
  return ['localhost', '127.0.0.1', '[::1]'].some((host) => originHeader.toLowerCase() === `http://${host}:${port}`);
}

/**
 * The entry page: stores the copy's sign-in and English (UK) the way Umami's own setItem does
 * (src/lib/storage.ts: JSON.stringify of the value), then opens `path`. Each value is written into
 * the script as JSON with `<` escaped, so nothing in it can end the script element.
 */
export function entryPage({ token, path: boardPath }) {
  const literal = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
  return [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8"><title>Preview: signing in</title></head><body>',
    '<script>',
    `localStorage.setItem(${literal(AUTH_STORAGE_KEY)}, ${literal(JSON.stringify(token))});`,
    `localStorage.setItem(${literal(LOCALE_STORAGE_KEY)}, ${literal(JSON.stringify('en-GB'))});`,
    `location.replace(${literal(boardPath)});`,
    '</script>',
    '</body></html>',
    '',
  ].join('\n');
}

/** Why the proxy refuses a request, as [status, reason], or undefined when it is the preview's own. */
function refusal(request, port) {
  if (!isPreviewHost(request.headers.host, port)) return [421, 'this server answers only localhost on its own port'];
  if (!isPreviewOrigin(request.headers.origin, port)) return [403, "this server answers no other site's pages"];
  return undefined;
}

/**
 * A proxy in front of the dev server. It answers only localhost on its own port, and no other
 * site's page (isPreviewHost, isPreviewOrigin), serves the English (UK) label file from
 * `labelFile` as production's bind mount does, serves the entry page at ENTRY_PATH once
 * `getEntry()` names a sign-in and a board, and passes everything else through, websocket upgrades
 * included (the dev server's live reload). Returned unstarted.
 */
export function createPreviewProxy({ upstreamPort, labelFile, upstreamHost = '127.0.0.1', getEntry = () => undefined }) {
  const server = http.createServer((request, response) => {
    const refused = refusal(request, server.address()?.port);
    if (refused) {
      response.writeHead(refused[0], { 'content-type': 'text/plain' });
      response.end(`preview: ${refused[1]}`);
      return;
    }
    const { pathname } = new URL(request.url ?? '/', 'http://preview.invalid');
    const reading = request.method === 'GET' || request.method === 'HEAD';
    if (pathname === ENTRY_PATH && reading) {
      const entry = getEntry();
      if (!entry) {
        response.writeHead(503, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
        response.end('preview: still starting; `node kangentic/tooling/preview.mjs wait` says when it is ready');
        return;
      }
      const body = Buffer.from(entryPage(entry));
      response.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'content-length': body.length,
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      });
      response.end(request.method === 'HEAD' ? undefined : body);
      return;
    }
    if (pathname === LABEL_PATH && reading) {
      fs.readFile(labelFile, (error, body) => {
        if (error) {
          response.writeHead(500, { 'content-type': 'text/plain' });
          response.end(`preview: cannot read ${labelFile}: ${error.code ?? error.message}`);
          return;
        }
        response.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'content-length': body.length,
          'cache-control': 'no-store',
        });
        response.end(request.method === 'HEAD' ? undefined : body);
      });
      return;
    }
    const upstream = http.request(
      { host: upstreamHost, port: upstreamPort, method: request.method, path: request.url, headers: request.headers },
      (upstreamResponse) => {
        response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
        upstreamResponse.pipe(response);
      },
    );
    upstream.on('error', (error) => {
      if (!response.headersSent) response.writeHead(502, { 'content-type': 'text/plain' });
      response.end(`preview: the dev server did not answer (${error.code ?? error.message})`);
    });
    request.pipe(upstream);
  });
  server.on('upgrade', (request, socket, head) => {
    const refused = refusal(request, server.address()?.port);
    if (refused) {
      socket.end(`HTTP/1.1 ${refused[0]} ${http.STATUS_CODES[refused[0]]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      return;
    }
    const upstream = net.connect(upstreamPort, upstreamHost, () => {
      const headerLines = [];
      for (let index = 0; index < request.rawHeaders.length; index += 2) {
        headerLines.push(`${request.rawHeaders[index]}: ${request.rawHeaders[index + 1]}`);
      }
      upstream.write(`${request.method} ${request.url} HTTP/${request.httpVersion}\r\n${headerLines.join('\r\n')}\r\n\r\n`);
      if (head.length > 0) upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    // Each pipe ends the other side once its own side ends, so what is in flight is delivered
    // first. A side that closes without ending (a reset) still ends the other, and once the
    // browser's side is fully closed nothing is left to deliver on the dev server's.
    upstream.on('close', () => socket.end());
    socket.on('close', () => upstream.destroy());
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });
  return server;
}

// ---------------------------------------------------------------------------------------------
// Steps with side effects.

function log(line) {
  console.log(`preview: ${line}`);
}

function failureDetail(result) {
  if (result.error) return result.error.message;
  return (result.stderr || result.stdout || '').toString().trim() || `exit ${result.status}`;
}

/** Runs a program (never a shell) and answers its stdout, or throws with what it said. */
function runProgram(program, args, options = {}) {
  const result = spawnSync(program, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0) throw new Error(`${program} ${args[0]} failed: ${failureDetail(result)}`);
  return result.stdout;
}

/** Runs a program (never a shell) without blocking, with `input` on its stdin, and answers its status and output. */
function runProgramResult(program, args, { input, ...options } = {}) {
  return new Promise((resolve) => {
    const child = spawn(program, args, { ...options, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    // A program that ends before it reads everything answers with its own exit, not with this.
    child.stdin?.on('error', () => {});
    child.stdin?.end(input);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.once('error', (error) => resolve({ status: null, error, stdout, stderr }));
    child.once('close', (status) => resolve({ status, stdout, stderr }));
  });
}

/** runProgram without blocking, so the dev server and the copy can load side by side. */
async function runProgramAsync(program, args, options = {}) {
  const result = await runProgramResult(program, args, options);
  if (result.error || result.status !== 0) throw new Error(`${program} ${args[0]} failed: ${failureDetail(result)}`);
  return result.stdout;
}

function sshTarget() {
  return process.env.ANALYTICS_SSH_TARGET || 'relay-prod';
}

function sshArguments(command) {
  // BatchMode: fail at once rather than wait on a password prompt no one can see.
  return ['-T', '-o', 'BatchMode=yes', sshTarget(), command];
}

function readBox(kind, dumpName) {
  return runProgramAsync('ssh', sshArguments(remoteCommand(kind, dumpName)));
}

/** A package's file in this checkout's node_modules, or a usage error naming the install. */
function checkoutModule(specifier) {
  const require = createRequire(path.join(CHECKOUT_ROOT, 'package.json'));
  try {
    return require.resolve(specifier);
  } catch {
    const { engines } = JSON.parse(fs.readFileSync(path.join(CHECKOUT_ROOT, 'package.json'), 'utf8'));
    throw new UsageError(`${specifier} is not installed here; run \`corepack pnpm@${engines?.pnpm} install --frozen-lockfile\` first`);
  }
}

/** Runs a Node CLI from node_modules with this Node, never through a pnpm or npx shim. */
function runNodeCli(cliPath, args, environment) {
  return runProgramAsync(process.execPath, [cliPath, ...args], { cwd: CHECKOUT_ROOT, env: environment });
}

async function canListen(port, host) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', (error) => resolve(error.code === 'EADDRNOTAVAIL' || error.code === 'EAFNOSUPPORT'));
    probe.listen(port, host, () => probe.close(() => resolve(true)));
  });
}

async function isPortFree(port) {
  return (await canListen(port, '127.0.0.1')) && (await canListen(port, '::1'));
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function containerState(name) {
  const result = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', name], { encoding: 'utf8' });
  if (result.status !== 0) return 'absent';
  return result.stdout.trim() === 'true' ? 'running' : 'stopped';
}

/** The checkout that made a preview container, from its label, or '' when it carries none. */
function containerCheckoutOf(name) {
  const labels = spawnSync('docker', ['inspect', '-f', `{{index .Config.Labels "${CHECKOUT_LABEL}"}}`, name], { encoding: 'utf8' });
  return labels.status === 0 ? labels.stdout.trim() : '';
}

/** What a container is, for copyPlan: its state, the checkout that made it, the dump it holds. */
async function inspectCopy(name) {
  const state = containerState(name);
  if (state === 'absent') return { containerState: state };
  const containerCheckout = containerCheckoutOf(name);
  let restoredDump;
  if (state === 'running') {
    const listing = spawnSync('docker', ['exec', name, 'ls', '-1', '/tmp'], { encoding: 'utf8' });
    if (listing.status === 0) restoredDump = restoredDumpFromListing(listing.stdout);
  }
  return { containerState: state, containerCheckout, restoredDump };
}

/**
 * Waits for the image's first start to finish. pg_isready answers during the image's temporary
 * init server too, so a restore started on it alone lands in a server about to restart.
 */
async function waitForDatabase(name) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    // The image writes its init messages to both streams.
    const logs = await runProgramResult('docker', ['logs', name]);
    if (`${logs.stdout}${logs.stderr}`.includes('PostgreSQL init process complete')) {
      const ready = await runProgramResult('docker', ['exec', name, 'pg_isready', '-U', 'umami', '-d', 'umami']);
      if (ready.status === 0) return;
    }
    await sleep(250);
  }
  throw new Error(`${name} did not finish its first start within two minutes`);
}

/** Streams the dump from the box into the container, hashing it on the way. */
async function streamDumpIntoContainer(name, dumpName, containerPath) {
  const reader = spawn('ssh', sshArguments(remoteCommand('read', dumpName)), { stdio: ['ignore', 'pipe', 'pipe'] });
  const writer = spawn('docker', ['exec', '-i', name, 'sh', '-c', `cat > ${containerPath}`], { stdio: ['pipe', 'ignore', 'pipe'] });
  const stderrOf = (child) => {
    let text = '';
    child.stderr.on('data', (chunk) => {
      text += chunk;
    });
    return () => text.trim();
  };
  const readerErrors = stderrOf(reader);
  const writerErrors = stderrOf(writer);
  const exitOf = (child) => new Promise((resolve) => {
    child.once('error', (error) => resolve({ status: null, error }));
    child.once('close', (status) => resolve({ status }));
  });
  const readerExited = exitOf(reader);
  const writerExited = exitOf(writer);
  // A side that fails mid-copy leaves the other waiting on it, so both are ended and their exits
  // arrive.
  const copied = await copyHashed(reader.stdout, writer.stdin).catch((error) => {
    reader.kill();
    writer.kill();
    return { error };
  });
  const [readerExit, writerExit] = await Promise.all([readerExited, writerExited]);
  // The writer first: once it fails, the reader is ended above, and its exit only echoes the
  // writer's. A reader that fails on its own ends its output, so the writer still exits cleanly.
  if (writerExit.status !== 0) throw new Error(`writing the dump into ${name} failed: ${writerExit.error?.message ?? writerErrors()}`);
  if (readerExit.status !== 0) throw new Error(`reading the dump from the box failed: ${readerExit.error?.message ?? readerErrors()}`);
  if (copied.error) throw new Error(`copying the dump into ${name} failed: ${copied.error.message}`);
  return copied;
}

/** Gives the copy's admin LOCAL_ADMIN_PASSWORD, hashed by pgcrypto in the maintenance database. */
async function setLocalAdminPassword(name) {
  // The extension goes in `postgres`, never in the copy, so the copy's schema stays the dump's.
  const passwordHash = (await runProgramAsync('docker', [
    'exec', name, 'psql', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'umami', '-d', 'postgres',
    '-c', 'create extension if not exists pgcrypto',
    '-c', `select crypt('${LOCAL_ADMIN_PASSWORD}', gen_salt('bf', 10))`,
  ])).trim();
  if (!/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/.test(passwordHash)) throw new Error('pgcrypto did not answer with a bcrypt hash');
  const updated = (await runProgramAsync('docker', [
    'exec', name, 'psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'umami', '-d', 'umami',
    '-c', `update "user" set password = '${passwordHash}' where username = 'admin' and deleted_at is null`,
  ])).trim();
  return updated === 'UPDATE 1';
}

function statePath(port) {
  return path.join(STATE_DIRECTORY, `preview-${port}.json`);
}

function readState(port) {
  try {
    return JSON.parse(fs.readFileSync(statePath(port), 'utf8'));
  } catch {
    return undefined;
  }
}

/** Whether a process id still names a Node process, so a stale state file never ends another. */
function isNodeProcess(pid) {
  if (!pid) return false;
  if (process.platform === 'win32') {
    const result = spawnSync('tasklist', ['/FO', 'CSV', '/NH', '/FI', `PID eq ${pid}`], { encoding: 'utf8' });
    return result.status === 0 && /^"node(\.exe)?"/im.test(result.stdout);
  }
  const result = spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' });
  return result.status === 0 && /node/.test(result.stdout);
}

/** Ends a Node process and its children, and answers whether there was one to end. */
function endProcessTree(pid) {
  if (!pid || !isNodeProcess(pid)) return false;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { encoding: 'utf8' });
    return true;
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // Already gone.
  }
  return true;
}

/** The pid in a running `next dev`'s lock file, when one still runs in this checkout. */
function runningDevServerPid() {
  try {
    const { pid } = JSON.parse(fs.readFileSync(path.join(DEV_OUTPUT_DIRECTORY, 'lock'), 'utf8'));
    return isNodeProcess(pid) ? pid : undefined;
  } catch {
    return undefined;
  }
}

async function waitForHeartbeat(upstreamPort, exited) {
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    if (exited()) return false;
    try {
      const response = await fetch(`http://127.0.0.1:${upstreamPort}/api/heartbeat`);
      if (response.ok) return true;
    } catch {
      // Still starting.
    }
    await sleep(250);
  }
  return false;
}

/** What `up` has done, kept in the state file for `wait` and `stop`, and printed as it goes. */
function createRun(port) {
  const startedAt = Date.now();
  const state = { upPid: process.pid, startedAt, status: 'starting', lines: [] };
  const write = () => {
    fs.mkdirSync(STATE_DIRECTORY, { recursive: true });
    const temporary = `${statePath(port)}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(state)}\n`);
    fs.renameSync(temporary, statePath(port));
  };
  write();
  return {
    log(line) {
      const timed = `${line} [${((Date.now() - startedAt) / 1000).toFixed(1)} s]`;
      state.lines.push(timed);
      log(timed);
      write();
    },
    set(fields) {
      Object.assign(state, fields);
      write();
    },
  };
}

/** The copy, loaded or found: answers the dump it holds and whether this run created it. */
async function loadCopy({ run, databasePort, composeText, prismaCli, onCreated }) {
  const name = containerName(databasePort);
  const copy = await inspectCopy(name);
  const psql = (args, options) => runProgramAsync('docker', ['exec', '-i', '-e', `ANALYTICS_AGENT_PASSWORD=${LOCAL_AGENT_PASSWORD}`, name, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'umami', '-d', 'umami', ...args], options);
  const migrate = async () => {
    // As deploy.sh does: the views would stand in the way of a migration that changes their tables.
    await psql(['-c', 'DROP SCHEMA IF EXISTS agent CASCADE']);
    const output = await runNodeCli(prismaCli, ['migrate', 'deploy'], { ...process.env, DATABASE_URL: databaseUrl(databasePort) });
    run.log(`migrations: ${output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).at(-1)}`);
    await psql([], { input: fs.readFileSync(AGENT_ROLE_FILE, 'utf8') });
    run.log("the agents' SQL views applied");
  };
  let dumpName;
  try {
    dumpName = newestDumpName(await readBox('list'));
  } catch (error) {
    // A copy this checkout already completed is still a copy of production: an unreachable box
    // only means it may not be the newest.
    if (copyPlan({ ...copy, newestDump: copy.restoredDump, checkout: CHECKOUT_ROOT }) !== 'reuse') throw error;
    run.log(`the box did not answer, so ${name}'s copy of ${copy.restoredDump} is used again, newest or not`);
    await migrate();
    return copy.restoredDump;
  }
  if (!dumpName) throw new Error(`no nightly dump in ${BACKUP_DIRECTORY} on the box`);
  const plan = copyPlan({ ...copy, newestDump: dumpName, checkout: CHECKOUT_ROOT });
  if (plan === 'refuse') throw new UsageError(`${name} belongs to another checkout's preview; stop it there, or pick another --db-port`);

  if (plan === 'reuse') {
    run.log(`${name} already holds the newest dump, ${dumpName}; using it again`);
    await migrate();
    return dumpName;
  }

  if (plan === 'replace') {
    runProgram('docker', removeContainerArguments(databasePort));
    run.log(`${name} held an older or unfinished copy; removed`);
  }
  if (!(await isPortFree(databasePort))) throw new UsageError(`port ${databasePort} is in use; pick another --db-port`);
  const [expectedSha256] = await Promise.all([
    readBox('hash', dumpName).then(parseSha256),
    (async () => {
      await runProgramAsync('docker', [
        'run', '-d', '--rm', '--name', name, '--label', `${CHECKOUT_LABEL}=${CHECKOUT_ROOT}`,
        '-e', 'POSTGRES_USER=umami', '-e', `POSTGRES_PASSWORD=${LOCAL_DATABASE_PASSWORD}`, '-e', 'POSTGRES_DB=umami',
        '-p', `127.0.0.1:${databasePort}:5432`,
        pinnedPostgresImage(composeText), 'postgres', ...databaseSettings(composeText),
      ]);
      onCreated();
      await waitForDatabase(name);
    })(),
  ]);
  run.log(`newest dump ${dumpName}, taken ${dumpTakenAt(dumpName)}; ${name} started`);

  const containerPath = '/tmp/preview.dump';
  const { sha256, bytes } = await streamDumpIntoContainer(name, dumpName, containerPath);
  assertCopyMatches({ expectedSha256, sha256, bytes });
  run.log(`copied ${bytes} bytes into ${name}, SHA-256 matches the box's`);
  try {
    await runProgramAsync('docker', ['exec', name, 'pg_restore', '--no-owner', '--no-acl', '--exit-on-error', '-U', 'umami', '-d', 'umami', containerPath]);
  } finally {
    spawnSync('docker', ['exec', name, 'rm', '-f', containerPath], { encoding: 'utf8' });
  }
  run.log('restored, and the dump deleted');
  await migrate();
  // A restore leaves Postgres knowing nothing about its tables, and it would plan badly until it does.
  await psql(['-c', 'VACUUM (ANALYZE)']);
  if (!(await setLocalAdminPassword(name))) throw new Error('the copy has no admin user to sign in as');
  await runProgramAsync('docker', ['exec', name, 'touch', `/tmp/${restoredMarkerName(dumpName)}`]);
  return dumpName;
}

/** The dev server behind the proxy, up and answering: resolves once its heartbeat does. */
async function startDevServer({ run, port, databasePort, composeText, prismaCli, getEntry, onStarted }) {
  const nextCli = checkoutModule('next/dist/bin/next');
  const environment = previewEnvironment({ composeText, databasePort });
  await runNodeCli(prismaCli, ['generate'], environment);
  run.log('prisma client generated');

  // The proxy takes its port before the dev server starts, so a port taken in the meantime stops
  // the run with nothing left behind. It answers 502 until the dev server is up.
  const upstreamPort = await freePort();
  const proxy = createPreviewProxy({ upstreamPort, labelFile: LABEL_FILE, getEntry });
  await new Promise((resolve, reject) => {
    proxy.once('error', reject);
    proxy.listen(port, '127.0.0.1', resolve);
  });
  // Bound to loopback: without -H, next dev listens on every interface, which would put a copy
  // of production's data on the local network.
  const next = spawn(process.execPath, [nextCli, 'dev', '-p', String(upstreamPort), '-H', '127.0.0.1'], {
    cwd: CHECKOUT_ROOT,
    env: environment,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  let exitCode;
  next.once('exit', (code) => {
    exitCode = code ?? 1;
  });
  onStarted({ next, proxy, upstreamPort });
  if (!(await waitForHeartbeat(upstreamPort, () => exitCode !== undefined))) {
    throw new Error(exitCode === undefined
      ? 'the dev server did not answer its heartbeat within five minutes'
      : `the dev server exited (${exitCode}); one runs per checkout, so stop any other here first`);
  }
  run.log('dev server answering');
  // Not awaited: the boards step and the browser wait only on the routes they call, which are then
  // already compiling.
  Promise.all(WARM_PATHS.map((warmPath) => fetch(`http://127.0.0.1:${upstreamPort}${warmPath}`).then((response) => response.arrayBuffer(), () => {})))
    .then(() => run.log(`${WARM_PATHS.length} pages and API routes compiled`), () => {});
  return { next, proxy };
}

async function up({ port, databasePort }) {
  // A running preview keeps its state file, which `wait` and `stop` read. Any other start writes
  // its own at once, so even a check that fails below reaches `wait`.
  const existing = readState(port);
  if (existing && isNodeProcess(existing.upPid) && !(await isPortFree(port))) {
    throw new UsageError(`a preview already runs on port ${port}; open ${existing.entryUrl ?? `http://localhost:${port}${ENTRY_PATH}`}, or \`stop\` it first`);
  }
  const run = createRun(port);
  let entry;
  let next;
  let proxy;
  let createdContainer = false;
  let stopping = false;
  const shutDown = (exitCode, keepState) => {
    if (stopping) return;
    stopping = true;
    if (next) endProcessTree(next.pid);
    proxy?.close();
    if (!keepState) fs.rmSync(statePath(port), { force: true });
    process.exit(exitCode);
  };
  process.on('SIGINT', () => shutDown(0));
  process.on('SIGTERM', () => shutDown(0));

  try {
    if (!(await isPortFree(port))) throw new UsageError(`port ${port} is in use; \`stop\` the preview there, or pick another --port`);
    const otherDevServer = runningDevServerPid();
    if (otherDevServer) throw new UsageError(`a dev server already runs in this checkout (pid ${otherDevServer}); Next 16 runs one per checkout, so stop it first`);
    runProgram('docker', ['version', '--format', '{{.Server.Version}}']);
    const prismaCli = checkoutModule('prisma/build/index.js');
    checkoutModule('next/dist/bin/next');
    const composeText = fs.readFileSync(COMPOSE_FILE, 'utf8');

    // A Turbopack cache left in .next/dev once made every page reload itself in a loop: the dev
    // server sent each new page an update the moment it connected, then reloaded it for being out
    // of date (task #9). Each launch starts from an empty one.
    fs.rmSync(DEV_OUTPUT_DIRECTORY, { recursive: true, force: true, maxRetries: 5 });
    run.log('dev cache cleared; the dev server starts while the copy loads');
    const [dumpName] = await Promise.all([
      loadCopy({ run, databasePort, composeText, prismaCli, onCreated: () => { createdContainer = true; } }),
      startDevServer({
        run, port, databasePort, composeText, prismaCli,
        getEntry: () => entry,
        onStarted: (started) => {
          next = started.next;
          proxy = started.proxy;
          run.set({ nextPid: next.pid, upstreamPort: started.upstreamPort, databasePort });
        },
      }),
    ]);

    const baseUrl = `http://localhost:${port}`;
    assertLocalPreviewUrl(baseUrl, port);
    const { createClient, setup } = await import('../scripts/setup.mjs');
    const result = await setup({
      baseUrl,
      adminPassword: LOCAL_ADMIN_PASSWORD,
      updateBoards: true,
      log: (line) => run.log(`boards: ${line}`),
    });
    if (!result.boards.Overview) throw new Error('setup.mjs wrote no Overview board');
    const token = await createClient(baseUrl).login('admin', LOCAL_ADMIN_PASSWORD);
    if (!token) throw new Error(`the copy's admin did not sign in with ${LOCAL_ADMIN_PASSWORD}`);
    entry = { token, path: FIRST_PAGE };

    const entryUrl = `${baseUrl}${ENTRY_PATH}`;
    run.log(`production's data as of ${dumpTakenAt(dumpName)}, nothing after it`);
    run.log(`ready at ${entryUrl} (signs in as admin, in English (UK), and opens the desktop dashboard)`);
    run.set({ status: 'ready', entryUrl });
  } catch (error) {
    if (next) endProcessTree(next.pid);
    proxy?.close();
    if (createdContainer) spawnSync('docker', removeContainerArguments(databasePort), { encoding: 'utf8' });
    run.log(`failed: ${error.message}`);
    // Its processes are ended, so the ids go too: a later `stop` must not end whatever reuses them.
    run.set({ status: 'failed', error: error.message, upPid: null, nextPid: null });
    process.exit(error instanceof UsageError ? 2 : 1);
  }

  next.once('exit', (code) => {
    if (stopping) return;
    run.log(`the dev server exited (${code ?? 'signal'}); \`stop\`, then \`up\` again`);
    run.set({ status: 'failed', error: 'the dev server exited', upPid: null, nextPid: null });
    shutDown(code ?? 1, true);
  });
}

/**
 * Prints `up`'s lines as they come and returns once it is ready, or throws once it has failed or
 * ended. A state file older than this wait, left by an earlier run, is given a few seconds to be
 * replaced by the `up` just started, since the two commands are launched together.
 */
async function waitForPreview({ port }) {
  const waitStartedAt = Date.now();
  const deadline = waitStartedAt + 15 * 60_000;
  let printedRun;
  let printed = 0;
  while (Date.now() < deadline) {
    const state = readState(port);
    const current = state !== undefined && state.startedAt >= waitStartedAt - 30_000;
    const settling = !current && Date.now() - waitStartedAt < 10_000;
    if (!state) {
      if (!settling) throw new Error(`no preview is starting on port ${port}: run \`up\` first, or read its output if it stopped before it began`);
      await sleep(250);
      continue;
    }
    if (state.startedAt !== printedRun) {
      printedRun = state.startedAt;
      printed = 0;
    }
    for (const line of state.lines.slice(printed)) log(line);
    printed = state.lines.length;
    const alive = isNodeProcess(state.upPid);
    if (state.status === 'ready' && alive) return;
    if (!settling) {
      if (state.status === 'failed') throw new Error('up failed; the line above says why');
      if (!alive) throw new Error(`up (pid ${state.upPid}) is no longer running; \`stop\`, then \`up\` again`);
    }
    await sleep(500);
  }
  throw new Error('the preview was not ready within fifteen minutes');
}

async function boards({ port }) {
  const baseUrl = `http://localhost:${port}`;
  assertLocalPreviewUrl(baseUrl, port);
  const { setup } = await import('../scripts/setup.mjs');
  const result = await setup({
    baseUrl,
    adminPassword: LOCAL_ADMIN_PASSWORD,
    updateBoards: true,
    log: (line) => log(`setup: ${line}`),
  });
  for (const [boardName, boardId] of Object.entries(result.boards)) {
    log(`${boardName}: ${baseUrl}/teams/${result.teamId}/boards/${boardId}`);
  }
}

async function stop({ port, databasePort }) {
  const state = readState(port);
  if (state) {
    const endedUp = endProcessTree(state.upPid);
    // A dev server whose parent was already ended outlives it on Windows, so it is ended by its own id.
    const endedNext = endProcessTree(state.nextPid);
    if (endedUp || endedNext) log(`dev server on port ${port} ended`);
  }
  fs.rmSync(statePath(port), { force: true });
  const name = containerName(databasePort);
  const copyState = containerState(name);
  let leftToAnotherCheckout = false;
  if (copyState !== 'absent') {
    if (stopRemovesContainer({ containerState: copyState, containerCheckout: containerCheckoutOf(name), checkout: CHECKOUT_ROOT })) {
      runProgram('docker', removeContainerArguments(databasePort));
      log(`${name} removed, and the copy with it`);
    } else {
      leftToAnotherCheckout = true;
      log(`${name} is another checkout's preview, so it is left running; stop it from that checkout`);
    }
  }
  await sleep(1000);
  // The database port of a container left to another checkout is that preview's to hold.
  const ports = leftToAnotherCheckout ? [port] : [port, databasePort];
  const busy = [];
  for (const candidate of ports) {
    if (!(await isPortFree(candidate))) busy.push(candidate);
  }
  if (busy.length > 0) throw new Error(`port ${busy.join(' and ')} still answers; find what holds it before the next up`);
  log(`${ports.length === 1 ? 'port' : 'ports'} ${ports.join(' and ')} ${ports.length === 1 ? 'is' : 'are'} free`);
}

if (isEntrypoint(import.meta.url)) {
  try {
    const commandLine = parseCommandLine(process.argv.slice(2));
    const steps = { up, wait: waitForPreview, boards, stop };
    await steps[commandLine.command](commandLine);
  } catch (error) {
    console.error(`preview: ${error.message}`);
    process.exit(error instanceof UsageError ? 2 : 1);
  }
}
