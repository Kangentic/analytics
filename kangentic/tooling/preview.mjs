/**
 * A local preview of analytics on a copy of production's data, for the /preview skill
 * (.claude/skills/preview/SKILL.md). It runs this checkout's Umami source in dev mode against the
 * newest nightly dump, so a change to Umami source or to a board layout can be seen on real data
 * before it ships.
 *
 *   node kangentic/tooling/preview.mjs start   [--port 7350] [--db-port 7349]
 *   node kangentic/tooling/preview.mjs serve   [--port 7350] [--db-port 7349]
 *   node kangentic/tooling/preview.mjs boards  [--port 7350]
 *   node kangentic/tooling/preview.mjs stop    [--port 7350] [--db-port 7349]
 *
 * start   Starts a throwaway Postgres (compose.yml's pinned image, on loopback only), streams the
 *         newest nightly dump from the box's volume straight into it, checks its SHA-256 against
 *         the box's, restores it, deletes it, applies any migration this branch adds, and gives
 *         the copy's admin a password that is local to the copy. The dump never lands on this
 *         machine's disk: the only copy of the data is inside the container.
 * serve   Runs `next dev` on this checkout behind a small proxy on --port. The proxy serves
 *         kangentic/umami/en-GB.json where production mounts it, so English (UK) reads as it does
 *         in production. Runs until stopped; prints `preview: ready at <address>` once it answers.
 * boards  Rewrites the copy's four boards to this checkout's BOARD_LAYOUTS (setup.mjs with
 *         --update-boards), on the local copy only, and prints their addresses.
 * stop    Ends the dev server, removes the container and the copy with it, and checks both ports
 *         are free again.
 *
 * The box is only read, over `ssh $ANALYTICS_SSH_TARGET` (relay-prod by default, as in
 * deploy/install-box.sh), by three commands run as `analytics`: `ls`, `sha256sum` and `cat`, on
 * /mnt/analytics/backups. Nothing here can reach production's Umami: `boards` refuses any address
 * but this machine's loopback on --port, and port 3310 outright, the README's port forward to
 * production, which setup.mjs uses when UMAMI_URL is unset.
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
import { parseArgs } from 'node:util';
import { isEntrypoint } from './lib/is-entrypoint.mjs';

const CHECKOUT_ROOT = path.join(import.meta.dirname, '..', '..');
const COMPOSE_FILE = path.join(CHECKOUT_ROOT, 'kangentic', 'compose.yml');
const LABEL_FILE = path.join(CHECKOUT_ROOT, 'kangentic', 'umami', 'en-GB.json');
const STATE_DIRECTORY = path.join(CHECKOUT_ROOT, '.kangentic');

export const COMMANDS = ['start', 'serve', 'boards', 'stop'];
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
// Every credential below belongs to the copy alone, and says so. None is production's.
export const LOCAL_DATABASE_PASSWORD = 'preview-local-only';
export const LOCAL_APP_SECRET = 'preview-local-only-not-the-production-secret';
export const LOCAL_ADMIN_PASSWORD = 'preview-local-admin';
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

/** The dev server's environment: production's literal settings, the copy's own credentials. */
export function previewEnvironment({ composeText, databasePort, baseEnvironment = process.env }) {
  return {
    ...baseEnvironment,
    ...umamiLiteralEnvironment(composeText),
    DATABASE_URL: databaseUrl(databasePort),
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
 * A proxy in front of the dev server that answers the English (UK) label file from
 * `labelFile`, as production's bind mount does, and passes everything else through, websocket
 * upgrades included (the dev server's live reload). Returned unstarted.
 */
export function createLabelProxy({ upstreamPort, labelFile, upstreamHost = '127.0.0.1' }) {
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://preview.invalid');
    if (pathname === LABEL_PATH && (request.method === 'GET' || request.method === 'HEAD')) {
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

function sshTarget() {
  return process.env.ANALYTICS_SSH_TARGET || 'relay-prod';
}

function sshArguments(command) {
  // BatchMode: fail at once rather than wait on a password prompt no one can see.
  return ['-T', '-o', 'BatchMode=yes', sshTarget(), command];
}

function readBox(kind, dumpName) {
  return runProgram('ssh', sshArguments(remoteCommand(kind, dumpName)));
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
  return runProgram(process.execPath, [cliPath, ...args], { cwd: CHECKOUT_ROOT, env: environment });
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

/**
 * Waits for the image's first start to finish. pg_isready answers during the image's temporary
 * init server too, so a restore started on it alone lands in a server about to restart.
 */
async function waitForDatabase(name) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const logs = spawnSync('docker', ['logs', name], { encoding: 'utf8' });
    const text = `${logs.stdout ?? ''}${logs.stderr ?? ''}`;
    if (text.includes('PostgreSQL init process complete')) {
      const ready = spawnSync('docker', ['exec', name, 'pg_isready', '-U', 'umami', '-d', 'umami'], { encoding: 'utf8' });
      if (ready.status === 0) return;
    }
    await sleep(500);
  }
  throw new Error(`${name} did not finish its first start within two minutes`);
}

/** Streams the dump from the box into the container, hashing it on the way. */
async function streamDumpIntoContainer(name, dumpName, containerPath) {
  const hash = crypto.createHash('sha256');
  let bytes = 0;
  const hashing = new Transform({
    transform(chunk, _encoding, callback) {
      hash.update(chunk);
      bytes += chunk.length;
      callback(null, chunk);
    },
  });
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
  reader.stdout.pipe(hashing).pipe(writer.stdin);
  const [readerExit, writerExit] = await Promise.all([exitOf(reader), exitOf(writer)]);
  if (readerExit.status !== 0) throw new Error(`reading the dump from the box failed: ${readerExit.error?.message ?? readerErrors()}`);
  if (writerExit.status !== 0) throw new Error(`writing the dump into ${name} failed: ${writerExit.error?.message ?? writerErrors()}`);
  return { sha256: hash.digest('hex'), bytes };
}

/** Gives the copy's admin LOCAL_ADMIN_PASSWORD, hashed by pgcrypto in the maintenance database. */
function setLocalAdminPassword(name) {
  // The extension goes in `postgres`, never in the copy, so the copy's schema stays the dump's.
  const passwordHash = runProgram('docker', [
    'exec', name, 'psql', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'umami', '-d', 'postgres',
    '-c', 'create extension if not exists pgcrypto',
    '-c', `select crypt('${LOCAL_ADMIN_PASSWORD}', gen_salt('bf', 10))`,
  ]).trim();
  if (!/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/.test(passwordHash)) throw new Error('pgcrypto did not answer with a bcrypt hash');
  const updated = runProgram('docker', [
    'exec', name, 'psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'umami', '-d', 'umami',
    '-c', `update "user" set password = '${passwordHash}' where username = 'admin' and deleted_at is null`,
  ]).trim();
  return updated === 'UPDATE 1';
}

async function start({ port, databasePort }) {
  runProgram('docker', ['version', '--format', '{{.Server.Version}}']);
  const prismaCli = checkoutModule('prisma/build/index.js');
  const name = containerName(databasePort);
  if (containerState(name) !== 'absent') throw new UsageError(`${name} already exists; \`stop\` it first, or pick another --db-port`);
  if (!(await isPortFree(databasePort))) throw new UsageError(`port ${databasePort} is in use; pick another --db-port`);
  const composeText = fs.readFileSync(COMPOSE_FILE, 'utf8');

  const dumpName = newestDumpName(readBox('list'));
  if (!dumpName) throw new Error(`no nightly dump in ${BACKUP_DIRECTORY} on the box`);
  const expectedSha256 = parseSha256(readBox('hash', dumpName));
  log(`newest dump ${dumpName}, taken ${dumpTakenAt(dumpName)}`);

  runProgram('docker', [
    'run', '-d', '--rm', '--name', name,
    '-e', 'POSTGRES_USER=umami', '-e', `POSTGRES_PASSWORD=${LOCAL_DATABASE_PASSWORD}`, '-e', 'POSTGRES_DB=umami',
    '-p', `127.0.0.1:${databasePort}:5432`,
    pinnedPostgresImage(composeText),
  ]);
  try {
    await waitForDatabase(name);
    const containerPath = '/tmp/preview.dump';
    const { sha256, bytes } = await streamDumpIntoContainer(name, dumpName, containerPath);
    if (sha256 !== expectedSha256) throw new Error(`the copy's SHA-256 does not match the box's (${bytes} bytes arrived)`);
    log(`copied ${bytes} bytes into ${name}, SHA-256 matches the box's`);
    try {
      runProgram('docker', ['exec', name, 'pg_restore', '--no-owner', '--no-acl', '--exit-on-error', '-U', 'umami', '-d', 'umami', containerPath]);
    } finally {
      runProgram('docker', ['exec', name, 'rm', '-f', containerPath]);
    }
    log('restored, and the dump deleted');

    const migrate = runNodeCli(prismaCli, ['migrate', 'deploy'], { ...process.env, DATABASE_URL: databaseUrl(databasePort) });
    const migrateSummary = migrate.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).at(-1);
    log(`migrations: ${migrateSummary}`);

    if (setLocalAdminPassword(name)) {
      log(`the copy's admin signs in as admin / ${LOCAL_ADMIN_PASSWORD} (this copy only)`);
    } else {
      log('the copy has no admin user, so no local password was set');
    }
  } catch (error) {
    spawnSync('docker', removeContainerArguments(databasePort), { encoding: 'utf8' });
    throw error;
  }
  log(`database ${name} on 127.0.0.1:${databasePort}; production's data as of ${dumpTakenAt(dumpName)}, nothing after it`);
  log(`next: node kangentic/tooling/preview.mjs serve --port ${port} --db-port ${databasePort}   (in the background)`);
}

function statePath(port) {
  return path.join(STATE_DIRECTORY, `preview-${port}.json`);
}

/** Whether a process id still names a Node process, so a stale state file never ends another. */
function isNodeProcess(pid) {
  if (process.platform === 'win32') {
    const result = spawnSync('tasklist', ['/FO', 'CSV', '/NH', '/FI', `PID eq ${pid}`], { encoding: 'utf8' });
    return result.status === 0 && /^"node(\.exe)?"/im.test(result.stdout);
  }
  const result = spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' });
  return result.status === 0 && /node/.test(result.stdout);
}

function endProcessTree(pid) {
  if (!pid || !isNodeProcess(pid)) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { encoding: 'utf8' });
    return;
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // Already gone.
  }
}

async function waitForHeartbeat(upstreamPort) {
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${upstreamPort}/api/heartbeat`);
      if (response.ok) return true;
    } catch {
      // Still compiling.
    }
    await sleep(1000);
  }
  return false;
}

async function serve({ port, databasePort }) {
  const name = containerName(databasePort);
  if (containerState(name) !== 'running') throw new UsageError(`${name} is not running; run \`start\` first`);
  if (!(await isPortFree(port))) throw new UsageError(`port ${port} is in use; \`stop\` the preview there, or pick another --port`);
  const nextCli = checkoutModule('next/dist/bin/next');
  const prismaCli = checkoutModule('prisma/build/index.js');
  const composeText = fs.readFileSync(COMPOSE_FILE, 'utf8');
  const environment = previewEnvironment({ composeText, databasePort });
  runNodeCli(prismaCli, ['generate'], environment);

  // The proxy takes its port before the dev server starts, so a port taken in the meantime stops
  // the run with nothing left behind. It answers 502 until the dev server is up.
  const upstreamPort = await freePort();
  const proxy = createLabelProxy({ upstreamPort, labelFile: LABEL_FILE });
  await new Promise((resolve, reject) => {
    proxy.once('error', reject);
    proxy.listen(port, '127.0.0.1', resolve);
  });
  // Bound to loopback: without -H, next dev listens on every interface, which would put a copy
  // of production's data on the local network.
  const next = spawn(process.execPath, [nextCli, 'dev', '--turbo', '-p', String(upstreamPort), '-H', '127.0.0.1'], {
    cwd: CHECKOUT_ROOT,
    env: environment,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  fs.mkdirSync(STATE_DIRECTORY, { recursive: true });
  fs.writeFileSync(statePath(port), `${JSON.stringify({ servePid: process.pid, nextPid: next.pid, upstreamPort, databasePort })}\n`);

  let stopping = false;
  const shutDown = (exitCode) => {
    if (stopping) return;
    stopping = true;
    endProcessTree(next.pid);
    proxy.close();
    fs.rmSync(statePath(port), { force: true });
    process.exit(exitCode);
  };
  process.on('SIGINT', () => shutDown(0));
  process.on('SIGTERM', () => shutDown(0));
  next.once('exit', (code) => {
    // Next 16 runs one dev server per checkout, and says so above when another holds it.
    if (!stopping) log(`the dev server exited (${code ?? 'signal'}); one runs per checkout, so stop any other here first`);
    shutDown(code ?? 1);
  });

  if (await waitForHeartbeat(upstreamPort)) {
    log(`ready at http://localhost:${port} (production's English (UK) labels: open any page once with ?locale=en-GB)`);
  } else {
    log('the dev server did not answer its heartbeat within five minutes');
    shutDown(1);
  }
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
  const file = statePath(port);
  if (fs.existsSync(file)) {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    endProcessTree(state.servePid);
    // A dev server whose parent was already ended outlives it on Windows, so it is ended by its own id.
    endProcessTree(state.nextPid);
    fs.rmSync(file, { force: true });
    log(`dev server on port ${port} ended`);
  }
  const name = containerName(databasePort);
  if (containerState(name) !== 'absent') {
    runProgram('docker', removeContainerArguments(databasePort));
    log(`${name} removed, and the copy with it`);
  }
  await sleep(1000);
  const busy = [];
  for (const candidate of [port, databasePort]) {
    if (!(await isPortFree(candidate))) busy.push(candidate);
  }
  if (busy.length > 0) throw new Error(`port ${busy.join(' and ')} still answers; find what holds it before the next start`);
  log(`ports ${port} and ${databasePort} are free`);
}

if (isEntrypoint(import.meta.url)) {
  try {
    const commandLine = parseCommandLine(process.argv.slice(2));
    const steps = { start, serve, boards, stop };
    await steps[commandLine.command](commandLine);
  } catch (error) {
    console.error(`preview: ${error.message}`);
    process.exit(error instanceof UsageError ? 2 : 1);
  }
}
