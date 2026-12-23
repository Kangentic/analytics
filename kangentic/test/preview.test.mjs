// Pins kangentic/tooling/preview.mjs, the /preview skill's script: the promises that keep a local
// copy of production's data local (loopback only, never port 3310, the box only read, a foreign
// host name refused), the ones that keep the copy looking like production (compose.yml's own image
// and settings, our label file where production mounts it), and the ones that make a launch land
// signed in on the dashboard. No Docker and no ssh: the steps that need them are the skill's to run,
// and these are the rules they run by.
//
//   node --test kangentic/test/preview.test.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import { after, describe, it } from 'node:test';
import vm from 'node:vm';
import {
  agentDatabaseUrl,
  assertCopyMatches,
  assertLocalPreviewUrl,
  containerName,
  copyHashed,
  copyPlan,
  createPreviewProxy,
  databaseSettings,
  databaseUrl,
  dumpTakenAt,
  ENTRY_PATH,
  entryPage,
  FIRST_PAGE,
  isPreviewHost,
  isPreviewOrigin,
  LABEL_PATH,
  LOCAL_ADMIN_PASSWORD,
  LOCAL_APP_SECRET,
  newestDumpName,
  parseCommandLine,
  parseSha256,
  pinnedPostgresImage,
  previewEnvironment,
  remoteCommand,
  removeContainerArguments,
  restoredDumpFromListing,
  restoredMarkerName,
  stopRemovesContainer,
  umamiLiteralEnvironment,
  WARM_PATHS,
} from '../tooling/preview.mjs';

const ANALYTICS_DIRECTORY = path.join(import.meta.dirname, '..');
const COMPOSE_TEXT = fs.readFileSync(path.join(ANALYTICS_DIRECTORY, 'compose.yml'), 'utf8');
const SYNTHETIC_ID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

describe('the command line', () => {
  it('takes one command and the default ports', () => {
    assert.deepEqual(parseCommandLine(['up']), { command: 'up', port: 7350, databasePort: 7349 });
    assert.deepEqual(parseCommandLine(['wait', '--port', '7352', '--db-port', '7351']), {
      command: 'wait',
      port: 7352,
      databasePort: 7351,
    });
    for (const command of ['boards', 'stop']) assert.equal(parseCommandLine([command]).command, command);
  });

  it('refuses no command, an unknown one, a stray argument or an unknown flag', () => {
    assert.throws(() => parseCommandLine([]), /name one command/);
    assert.throws(() => parseCommandLine(['restore']), /name one command/);
    assert.throws(() => parseCommandLine(['up', 'now']), /unexpected argument/);
    assert.throws(() => parseCommandLine(['up', '--url', 'http://127.0.0.1:3310']), /Unknown option/);
  });

  // 3310 is the README's port forward to production's Umami, and setup.mjs's fallback address.
  it("refuses port 3310, a port outside 1024 to 65535, and the two ports being one", () => {
    assert.throws(() => parseCommandLine(['up', '--port', '3310']), /port forward to production/);
    assert.throws(() => parseCommandLine(['up', '--db-port', '3310']), /port forward to production/);
    assert.throws(() => parseCommandLine(['up', '--port', '80']), /between 1024 and 65535/);
    assert.throws(() => parseCommandLine(['up', '--port', '7350x']), /a port number/);
    assert.throws(() => parseCommandLine(['up', '--port', '7349']), /must differ/);
  });
});

describe('a launch lands signed in on the dashboard', () => {
  // Runs the entry page's script against a stand-in browser, so what it stores is what Umami reads.
  function runEntryPage(html) {
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
    assert.equal(scripts.length, 1);
    const stored = {};
    const visited = [];
    vm.runInNewContext(scripts[0], {
      localStorage: { setItem: (key, value) => { stored[key] = value; } },
      location: { replace: (address) => visited.push(address) },
    });
    return { stored, visited };
  }

  it("stores the sign-in and English (UK) as Umami's own setItem does, then opens the board", () => {
    const { stored, visited } = runEntryPage(entryPage({ token: 'synthetic-token', path: `/teams/${SYNTHETIC_ID}/boards/${SYNTHETIC_ID}` }));
    // src/lib/storage.ts writes JSON.stringify(value), and getItem parses it back.
    assert.deepEqual(stored, { 'umami.auth': '"synthetic-token"', 'umami.locale': '"en-GB"' });
    assert.deepEqual(visited, [`/teams/${SYNTHETIC_ID}/boards/${SYNTHETIC_ID}`]);
  });

  it('keeps a value that holds a closing script tag inside the script', () => {
    const token = 'a</script><script>alert(1)</script>"\'\\';
    const html = entryPage({ token, path: '/boards/</script>' });
    assert.equal(html.match(/<\/script>/g).length, 1);
    const { stored, visited } = runEntryPage(html);
    assert.equal(JSON.parse(stored['umami.auth']), token);
    assert.deepEqual(visited, ['/boards/</script>']);
  });

  // Next's App Router never routes a folder whose name starts with an underscore.
  it('serves the entry at a path no Umami page can take', () => {
    assert.match(ENTRY_PATH, /^\/_[a-z]+$/);
  });

  it('answers only this machine on the preview port, whatever name a page on another site uses', () => {
    for (const host of ['localhost:7350', '127.0.0.1:7350', '[::1]:7350', 'LOCALHOST:7350']) {
      assert.equal(isPreviewHost(host, 7350), true, host);
    }
    for (const host of ['rebound.example:7350', 'localhost', 'localhost:7351', '127.0.0.1.example:7350', 'localhost:7350.example', '', undefined]) {
      assert.equal(isPreviewHost(host, 7350), false, String(host));
    }
  });

  // Umami's API answers any origin and the copy's password is public, so a page on another site
  // must not reach the copy by calling localhost directly.
  it("refuses another site's page by its Origin, and lets a request with none through", () => {
    for (const origin of [undefined, 'http://localhost:7350', 'http://127.0.0.1:7350', 'http://[::1]:7350']) {
      assert.equal(isPreviewOrigin(origin, 7350), true, String(origin));
    }
    for (const origin of ['https://rebound.example', 'http://localhost:7351', 'https://localhost:7350', 'null', '', 'http://localhost:7350.example']) {
      assert.equal(isPreviewOrigin(origin, 7350), false, origin);
    }
  });

  it('compiles ahead only the synthetic id, never a real one', () => {
    for (const warmPath of WARM_PATHS) {
      assert.match(warmPath, /^\//, warmPath);
      for (const id of warmPath.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g) ?? []) assert.equal(id, SYNTHETIC_ID);
    }
    assert.ok(WARM_PATHS.includes('/login'));
    assert.equal(WARM_PATHS[0], FIRST_PAGE, 'the page a launch opens is ready first');
  });
});

describe('a relaunch reuses a finished copy', () => {
  const DUMP = 'umami-20261207T031700Z.dump';
  const NEWER = 'umami-20261208T031700Z.dump';
  const HERE = '/home/dev/analytics';

  it('marks a finished copy by its dump, and reads the mark back', () => {
    assert.equal(restoredMarkerName(DUMP), `kangentic-restored-${DUMP}`);
    assert.throws(() => restoredMarkerName('umami-x.dump; rm -rf /'), /nightly dump/);
    assert.equal(restoredDumpFromListing(['preview.dump', `kangentic-restored-${DUMP}`, 'kangentic-restored-junk', ''].join('\n')), DUMP);
    assert.equal(restoredDumpFromListing('preview.dump\n'), undefined);
  });

  it('creates a copy, reuses this checkout\'s finished copy of the newest dump, and replaces any other of its own', () => {
    const plan = (fields) => copyPlan({ containerState: 'running', containerCheckout: HERE, restoredDump: DUMP, newestDump: DUMP, checkout: HERE, ...fields });
    assert.equal(plan({ containerState: 'absent' }), 'create');
    assert.equal(plan({}), 'reuse');
    assert.equal(plan({ newestDump: NEWER }), 'replace');
    assert.equal(plan({ containerState: 'stopped' }), 'replace');
    // A restore that never finished leaves no mark, and no mark is never a match, even for no dump.
    assert.equal(plan({ restoredDump: undefined }), 'replace');
    assert.equal(plan({ restoredDump: undefined, newestDump: undefined }), 'replace');
  });

  it("refuses another checkout's copy, which that checkout's stop would remove from under this one", () => {
    const plan = (fields) => copyPlan({ containerState: 'running', restoredDump: DUMP, newestDump: DUMP, checkout: HERE, ...fields });
    assert.equal(plan({ containerCheckout: '/home/dev/other' }), 'refuse');
    assert.equal(plan({ containerCheckout: '' }), 'refuse');
  });

  // Every checkout defaults to the same database port, so to the same container name.
  it("stops only this checkout's copy, and leaves another checkout's running", () => {
    const removes = (fields) => stopRemovesContainer({ containerState: 'running', containerCheckout: HERE, checkout: HERE, ...fields });
    assert.equal(removes({}), true);
    assert.equal(removes({ containerState: 'stopped' }), true);
    assert.equal(removes({ containerState: 'absent' }), false);
    assert.equal(removes({ containerCheckout: '/home/dev/other' }), false);
    assert.equal(removes({ containerCheckout: '' }), false);
  });
});

describe('boards writes to the local copy only', () => {
  it("accepts this machine's loopback on the preview's port", () => {
    for (const address of ['http://localhost:7350', 'http://127.0.0.1:7350', 'http://[::1]:7350']) {
      assert.equal(assertLocalPreviewUrl(address, 7350).port, '7350');
    }
  });

  it('refuses production, the port forward to it, another host, another port and https', () => {
    for (const address of [
      'https://analytics.kangentic.com',
      'http://127.0.0.1:3310',
      'http://192.168.1.20:7350',
      'http://localhost:7351',
      'https://localhost:7350',
      'not an address',
    ]) {
      assert.throws(() => assertLocalPreviewUrl(address, 7350), /preview|not an address/, address);
    }
    assert.throws(() => assertLocalPreviewUrl('http://127.0.0.1:3310', 3310), /preview/);
  });

  it("gives the copy's admin a password setup.mjs accepts, and no credential of production's", () => {
    // setup.mjs refuses an admin password shorter than 12 characters.
    assert.ok(LOCAL_ADMIN_PASSWORD.length >= 12);
    assert.match(LOCAL_ADMIN_PASSWORD, /local/);
    assert.match(LOCAL_APP_SECRET, /local-only/);
    assert.match(databaseUrl(7349), /^postgresql:\/\/umami:[^@]*local[^@]*@127\.0\.0\.1:7349\/umami$/);
  });
});

describe('the box is only read', () => {
  const DUMP = 'umami-20261207T031700Z.dump';

  it('runs exactly ls, sha256sum and cat, as analytics, on the backups directory', () => {
    assert.equal(remoteCommand('list'), 'sudo -iu analytics ls -1 /mnt/analytics/backups');
    assert.equal(remoteCommand('hash', DUMP), `sudo -iu analytics sha256sum /mnt/analytics/backups/${DUMP}`);
    assert.equal(remoteCommand('read', DUMP), `sudo -iu analytics cat /mnt/analytics/backups/${DUMP}`);
    assert.throws(() => remoteCommand('delete', DUMP), /no remote command/);
  });

  it("lets nothing but a nightly dump's name reach the remote shell", () => {
    for (const name of [
      'umami-20261207T031700Z.dump; rm -rf /',
      '../.env',
      'umami-20261207T031700Z.dump.partial',
      'carryover/umami-20261207T031700Z.dump',
      undefined,
    ]) {
      assert.throws(() => remoteCommand('read', name), /nightly dump/, String(name));
    }
  });

  it('takes the newest finished dump, and nothing else in the directory', () => {
    const listing = [
      'umami-20261205T031700Z.dump',
      'umami-20261207T031700Z.dump',
      'umami-20261208T031700Z.dump.partial',
      'carryover',
      'umami-20261206T031700Z.dump',
      '',
    ].join('\r\n');
    assert.equal(newestDumpName(listing), DUMP);
    assert.equal(newestDumpName('carryover\n'), undefined);
    assert.equal(dumpTakenAt(DUMP), '2026-12-07T03:17:00Z');
  });

  it("reads sha256sum's answer, and refuses anything else", () => {
    const sum = 'f'.repeat(64);
    assert.equal(parseSha256(`${sum}  /mnt/analytics/backups/${DUMP}\n`), sum);
    assert.throws(() => parseSha256('sha256sum: no such file'), /SHA-256/);
  });

  it("restores a copy only when its SHA-256 is the box's", () => {
    const sum = 'f'.repeat(64);
    assert.doesNotThrow(() => assertCopyMatches({ expectedSha256: sum, sha256: sum, bytes: 14 }));
    assert.throws(() => assertCopyMatches({ expectedSha256: sum, sha256: 'e'.repeat(64), bytes: 14 }), /does not match the box's \(14 bytes arrived\)/);
    // Two missing answers are never a match.
    assert.throws(() => assertCopyMatches({ expectedSha256: undefined, sha256: undefined, bytes: 0 }), /does not match/);
    assert.throws(() => assertCopyMatches({ expectedSha256: '', sha256: '', bytes: 0 }), /does not match/);
  });

  it('copies the dump whole while hashing it, and fails rather than crash when the container side breaks', async () => {
    const chunks = () => Readable.from([Buffer.from('synthetic '), Buffer.from('dump')]);
    const received = [];
    const collecting = new Writable({
      write(chunk, _encoding, callback) {
        received.push(chunk);
        callback();
      },
    });
    assert.deepEqual(await copyHashed(chunks(), collecting), {
      sha256: crypto.createHash('sha256').update('synthetic dump').digest('hex'),
      bytes: 14,
    });
    assert.equal(Buffer.concat(received).toString(), 'synthetic dump');
    // docker exec dying mid-copy reaches its stdin as EPIPE.
    const broken = new Writable({
      write(_chunk, _encoding, callback) {
        callback(Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
      },
    });
    await assert.rejects(copyHashed(chunks(), broken), /EPIPE/);
  });
});

describe('the copy runs as production does', () => {
  // pg_restore must be the dump's own version, so the copy's database is compose.yml's, digest and all.
  it("runs the database compose.yml pins, by digest", () => {
    const image = pinnedPostgresImage(COMPOSE_TEXT);
    assert.match(image, /^postgres:[^@]+@sha256:[0-9a-f]{64}$/);
    assert.equal(image, COMPOSE_TEXT.match(/^ {2}db:\r?\n {4}image: (\S+)/m)?.[1]);
  });

  // Query plans follow these, so a page that is quick on the copy is quick for the same reason.
  it('starts it with the settings compose.yml gives production', () => {
    const settings = databaseSettings(COMPOSE_TEXT);
    // Without the last one every page of a long range is its own trip to the volume, and nothing but
    // the box shows it: a workstation's disk is quick either way.
    for (const setting of [
      'shared_buffers=48MB',
      'max_parallel_workers_per_gather=0',
      'jit=off',
      'effective_io_concurrency=0',
    ]) {
      assert.equal(settings[settings.indexOf(setting) - 1], '-c', setting);
    }
    assert.equal(settings.length % 2, 0);
    assert.throws(() => databaseSettings('services:\n  db:\n    image: example\n'), /no settings/);
  });

  it("takes the umami service's literal settings from compose.yml, and none of its secrets", () => {
    const environment = umamiLiteralEnvironment(COMPOSE_TEXT);
    assert.equal(environment.FAVICON_URL, 'https://kangentic.com/app-icons/{{domain}}');
    assert.equal(environment.SALT_ROTATION, 'kangentic-fixed-1');
    assert.equal(environment.SESSION_FROM_DISTINCT_ID, '1');
    assert.equal(environment.DATABASE_URL, undefined);
    assert.equal(environment.AGENT_DATABASE_URL, undefined);
    assert.equal(environment.APP_SECRET, undefined);
    for (const value of Object.values(environment)) assert.ok(!value.includes('${'), value);
  });

  it('reads a settings block by its indent, past comments, and stops at the next key', () => {
    const composeText = [
      'services:',
      '  umami:',
      '    image: example',
      '    environment:',
      '      # a comment',
      '      PLAIN: value',
      '      QUOTED: "a {{template}}"',
      '      FROM_ENV: ${SECRET:?must be set}',
      '    labels:',
      '      NOT_SETTING: x',
      '  db:',
      '    environment:',
      '      OTHER: y',
    ].join('\n');
    assert.deepEqual(umamiLiteralEnvironment(composeText), { PLAIN: 'value', QUOTED: 'a {{template}}' });
  });

  it("gives the dev server the copy's database and secret, with telemetry and update checks off", () => {
    const environment = previewEnvironment({ composeText: COMPOSE_TEXT, databasePort: 7349, baseEnvironment: { PATH: 'x', APP_SECRET: 'inherited' } });
    assert.equal(environment.PATH, 'x');
    assert.equal(environment.DATABASE_URL, databaseUrl(7349));
    assert.equal(environment.AGENT_DATABASE_URL, agentDatabaseUrl(7349));
    assert.match(agentDatabaseUrl(7349), /^postgresql:\/\/umami_agent:[^@]*local[^@]*@127\.0\.0\.1:7349\/umami$/);
    assert.equal(environment.APP_SECRET, LOCAL_APP_SECRET);
    assert.equal(environment.FAVICON_URL, 'https://kangentic.com/app-icons/{{domain}}');
    assert.equal(environment.NEXT_TELEMETRY_DISABLED, '1');
    assert.equal(environment.DISABLE_TELEMETRY, '1');
    assert.equal(environment.DISABLE_UPDATES, '1');
  });

  it('names its container after the database port, so two previews never share one', () => {
    assert.equal(containerName(7349), 'analytics-preview-7349');
    assert.notEqual(containerName(7349), containerName(7351));
  });

  // The copy lives in the Postgres image's anonymous volume, which `docker rm -f` alone leaves behind.
  it('removes the copy with its container, volume and all', () => {
    assert.deepEqual(removeContainerArguments(7349), ['rm', '-f', '-v', 'analytics-preview-7349']);
  });

  // Production mounts kangentic/umami/en-GB.json at this path (compose.yml), and Umami's client
  // fetches it from here (src/components/hooks/useLocale.ts).
  it('serves the label file where production mounts it', () => {
    assert.ok(COMPOSE_TEXT.includes(`./umami/en-GB.json:/app/public${LABEL_PATH}:ro`));
  });
});

describe('the preview proxy', () => {
  const servers = [];
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-proxy-'));
  after(() => {
    for (const server of servers) {
      server.closeAllConnections?.();
      server.close();
    }
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  });

  async function listen(server) {
    servers.push(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    return server.address().port;
  }

  // A stand-in for the dev server: echoes what reached it, and answers a websocket upgrade.
  async function startUpstream() {
    const seen = [];
    const upstream = http.createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => {
        body += chunk;
      });
      request.on('end', () => {
        seen.push({ method: request.method, url: request.url, host: request.headers.host, body });
        response.writeHead(201, { 'content-type': 'text/plain', 'x-upstream': 'yes' });
        response.end(`upstream ${request.url}`);
      });
    });
    upstream.on('upgrade', (request, socket) => {
      seen.push({ upgrade: request.url });
      socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
      socket.on('data', (chunk) => socket.write(`echo:${chunk}`));
      socket.on('end', () => socket.end());
    });
    return { port: await listen(upstream), seen };
  }

  async function startProxy(upstreamPort, getEntry) {
    const labelFile = path.join(temporaryDirectory, 'en-GB.json');
    fs.writeFileSync(labelFile, '{"label.visitors":"Users"}');
    return listen(createPreviewProxy({ upstreamPort, labelFile, getEntry }));
  }

  // fetch sets Host itself, so a request under another name goes through http.request.
  function requestAs(host, port, requestPath, origin) {
    return new Promise((resolve, reject) => {
      const headers = origin === undefined ? { host } : { host, origin };
      const request = http.request({ host: '127.0.0.1', port, path: requestPath, headers }, (response) => {
        let body = '';
        response.on('data', (chunk) => {
          body += chunk;
        });
        response.on('end', () => resolve({ status: response.statusCode, body }));
      });
      request.on('error', reject);
      request.end();
    });
  }

  function upgradeAs(host, port, origin) {
    return new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1', () => {
        const originLine = origin === undefined ? '' : `Origin: ${origin}\r\n`;
        socket.write(`GET /_next/hmr?id=synthetic HTTP/1.1\r\nHost: ${host}\r\n${originLine}Upgrade: websocket\r\nConnection: Upgrade\r\n\r\n`);
      });
      let text = '';
      socket.on('data', (chunk) => {
        text += chunk;
        if (text.includes('\r\n\r\n')) {
          socket.destroy();
          resolve(text);
        }
      });
      socket.on('close', () => resolve(text));
      socket.on('error', reject);
    });
  }

  it("refuses a request or an upgrade under any name but this machine's on its port", async () => {
    const upstream = await startUpstream();
    const proxyPort = await startProxy(upstream.port, () => ({ token: 'synthetic-token', path: '/boards/x' }));
    for (const requestPath of [ENTRY_PATH, LABEL_PATH, '/api/websites']) {
      const refused = await requestAs(`rebound.example:${proxyPort}`, proxyPort, requestPath);
      assert.equal(refused.status, 421, requestPath);
      assert.doesNotMatch(refused.body, /synthetic-token/);
    }
    assert.match(await upgradeAs(`rebound.example:${proxyPort}`, proxyPort), /^HTTP\/1\.1 421/);
    assert.deepEqual(upstream.seen, []);
    assert.equal((await requestAs(`localhost:${proxyPort}`, proxyPort, '/api/websites')).status, 201);
  });

  it("refuses another site's page that calls localhost directly, and serves the preview's own", async () => {
    const upstream = await startUpstream();
    const proxyPort = await startProxy(upstream.port, () => ({ token: 'synthetic-token', path: '/boards/x' }));
    const host = `localhost:${proxyPort}`;
    for (const requestPath of [ENTRY_PATH, '/api/auth/login']) {
      const refused = await requestAs(host, proxyPort, requestPath, 'https://rebound.example');
      assert.equal(refused.status, 403, requestPath);
      assert.doesNotMatch(refused.body, /synthetic-token/);
    }
    assert.match(await upgradeAs(host, proxyPort, 'https://rebound.example'), /^HTTP\/1\.1 403/);
    assert.deepEqual(upstream.seen, []);
    assert.equal((await requestAs(host, proxyPort, '/api/auth/login', `http://localhost:${proxyPort}`)).status, 201);
    assert.match(await upgradeAs(host, proxyPort, `http://localhost:${proxyPort}`), /^HTTP\/1\.1 101/);
  });

  it('answers the entry page itself, once the launch has a sign-in and a board for it', async () => {
    const upstream = await startUpstream();
    let entry;
    const proxyPort = await startProxy(upstream.port, () => entry);
    const starting = await fetch(`http://127.0.0.1:${proxyPort}${ENTRY_PATH}`);
    assert.equal(starting.status, 503);
    assert.match(await starting.text(), /wait/);
    entry = { token: 'synthetic-token', path: `/teams/${SYNTHETIC_ID}/boards/${SYNTHETIC_ID}` };
    const ready = await fetch(`http://localhost:${proxyPort}${ENTRY_PATH}`);
    assert.equal(ready.status, 200);
    assert.match(ready.headers.get('content-type'), /text\/html/);
    assert.equal(ready.headers.get('cache-control'), 'no-store');
    // The page carries the sign-in, so the board it opens must not learn its address.
    assert.equal(ready.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(await ready.text(), entryPage(entry));
    assert.deepEqual(upstream.seen, []);
  });

  it('answers HEAD on its own two paths with no body, passes their other methods on, and says when the label file is unreadable', async () => {
    const upstream = await startUpstream();
    const proxyPort = await startProxy(upstream.port, () => ({ token: 'synthetic-token', path: '/boards/x' }));
    for (const requestPath of [ENTRY_PATH, LABEL_PATH]) {
      const response = await fetch(`http://127.0.0.1:${proxyPort}${requestPath}`, { method: 'HEAD' });
      assert.equal(response.status, 200, requestPath);
      assert.ok(Number(response.headers.get('content-length')) > 0, requestPath);
      assert.equal(await response.text(), '', requestPath);
    }
    assert.deepEqual(upstream.seen, []);
    const posted = await fetch(`http://127.0.0.1:${proxyPort}${ENTRY_PATH}`, { method: 'POST', body: 'synthetic' });
    assert.equal(posted.status, 201);
    assert.doesNotMatch(await posted.text(), /synthetic-token/);
    const missingLabels = await listen(createPreviewProxy({ upstreamPort: upstream.port, labelFile: path.join(temporaryDirectory, 'missing.json') }));
    const unreadable = await fetch(`http://127.0.0.1:${missingLabels}${LABEL_PATH}`);
    assert.equal(unreadable.status, 500);
    assert.match(await unreadable.text(), /cannot read/);
  });

  it('answers the English (UK) label file itself', async () => {
    const upstream = await startUpstream();
    const proxyPort = await startProxy(upstream.port);
    const response = await fetch(`http://127.0.0.1:${proxyPort}${LABEL_PATH}?v=1`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /application\/json/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { 'label.visitors': 'Users' });
    assert.deepEqual(upstream.seen, []);
  });

  it('passes every other request through, with its method, body and host', async () => {
    const upstream = await startUpstream();
    const proxyPort = await startProxy(upstream.port);
    const response = await fetch(`http://127.0.0.1:${proxyPort}/api/auth/login?x=1`, { method: 'POST', body: 'synthetic' });
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('x-upstream'), 'yes');
    assert.equal(await response.text(), 'upstream /api/auth/login?x=1');
    const other = await fetch(`http://127.0.0.1:${proxyPort}/intl/messages/en-US.json`);
    assert.equal(await other.text(), 'upstream /intl/messages/en-US.json');
    assert.deepEqual(upstream.seen[0], { method: 'POST', url: '/api/auth/login?x=1', host: `127.0.0.1:${proxyPort}`, body: 'synthetic' });
  });

  it('carries a websocket upgrade through both ways, for live reload', async () => {
    const upstream = await startUpstream();
    const proxyPort = await startProxy(upstream.port);
    const received = await new Promise((resolve, reject) => {
      const socket = net.connect(proxyPort, '127.0.0.1', () => {
        socket.write(`GET /_next/hmr?id=synthetic HTTP/1.1\r\nHost: localhost:${proxyPort}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n`);
      });
      let text = '';
      let pinged = false;
      socket.on('data', (chunk) => {
        text += chunk;
        if (!pinged && text.includes('\r\n\r\n')) {
          pinged = true;
          socket.write('ping');
        }
        if (text.includes('echo:ping')) {
          socket.destroy();
          resolve(text);
        }
      });
      socket.on('error', reject);
    });
    assert.match(received, /^HTTP\/1\.1 101/);
    assert.deepEqual(upstream.seen, [{ upgrade: '/_next/hmr?id=synthetic' }]);
  });

  // A refused upgrade (a wrong path, a blocked origin) answers and closes at once, and the browser
  // still gets the answer rather than a bare close.
  it("delivers the dev server's refusal of an upgrade, then closes", async () => {
    const refusing = net.createServer((socket) => {
      socket.once('data', () => socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'));
    });
    const proxyPort = await startProxy(await listen(refusing));
    const received = await new Promise((resolve, reject) => {
      const socket = net.connect(proxyPort, '127.0.0.1', () => {
        socket.write(`GET /_next/unknown HTTP/1.1\r\nHost: localhost:${proxyPort}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n`);
      });
      let text = '';
      socket.on('data', (chunk) => {
        text += chunk;
      });
      socket.on('close', () => resolve(text));
      socket.on('error', reject);
    });
    assert.match(received, /^HTTP\/1\.1 400 Bad Request/);
  });

  it('answers 502 while the dev server is not up yet', async () => {
    // Port 1 is never handed out, so nothing listens there. One just closed can be taken again.
    const proxyPort = await startProxy(1);
    const response = await fetch(`http://127.0.0.1:${proxyPort}/`);
    assert.equal(response.status, 502);
  });
});
