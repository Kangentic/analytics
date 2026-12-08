// Pins kangentic/tooling/preview.mjs, the /preview skill's script: the promises that keep a local
// copy of production's data local (loopback only, never port 3310, the box only read), and the
// ones that keep the copy looking like production (compose.yml's own image and settings, our label
// file where production mounts it). No Docker and no ssh: the steps that need them are the skill's
// to run, and these are the rules they run by.
//
//   node --test kangentic/test/preview.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import {
  assertLocalPreviewUrl,
  containerName,
  createLabelProxy,
  databaseUrl,
  dumpTakenAt,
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
  umamiLiteralEnvironment,
} from '../tooling/preview.mjs';

const ANALYTICS_DIRECTORY = path.join(import.meta.dirname, '..');
const COMPOSE_TEXT = fs.readFileSync(path.join(ANALYTICS_DIRECTORY, 'compose.yml'), 'utf8');

describe('the command line', () => {
  it('takes one command and the default ports', () => {
    assert.deepEqual(parseCommandLine(['start']), { command: 'start', port: 7350, databasePort: 7349 });
    assert.deepEqual(parseCommandLine(['serve', '--port', '7352', '--db-port', '7351']), {
      command: 'serve',
      port: 7352,
      databasePort: 7351,
    });
  });

  it('refuses no command, an unknown one, a stray argument or an unknown flag', () => {
    assert.throws(() => parseCommandLine([]), /name one command/);
    assert.throws(() => parseCommandLine(['restore']), /name one command/);
    assert.throws(() => parseCommandLine(['start', 'now']), /unexpected argument/);
    assert.throws(() => parseCommandLine(['start', '--url', 'http://127.0.0.1:3310']), /Unknown option/);
  });

  // 3310 is the README's port forward to production's Umami, and setup.mjs's fallback address.
  it("refuses port 3310, a port outside 1024 to 65535, and the two ports being one", () => {
    assert.throws(() => parseCommandLine(['serve', '--port', '3310']), /port forward to production/);
    assert.throws(() => parseCommandLine(['start', '--db-port', '3310']), /port forward to production/);
    assert.throws(() => parseCommandLine(['start', '--port', '80']), /between 1024 and 65535/);
    assert.throws(() => parseCommandLine(['start', '--port', '7350x']), /a port number/);
    assert.throws(() => parseCommandLine(['start', '--port', '7349']), /must differ/);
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
});

describe('the copy runs as production does', () => {
  // pg_restore must be the dump's own version, so the copy's database is compose.yml's, digest and all.
  it("runs the database compose.yml pins, by digest", () => {
    const image = pinnedPostgresImage(COMPOSE_TEXT);
    assert.match(image, /^postgres:[^@]+@sha256:[0-9a-f]{64}$/);
    assert.equal(image, COMPOSE_TEXT.match(/^ {2}db:\r?\n {4}image: (\S+)/m)?.[1]);
  });

  it("takes the umami service's literal settings from compose.yml, and none of its secrets", () => {
    const environment = umamiLiteralEnvironment(COMPOSE_TEXT);
    assert.equal(environment.FAVICON_URL, 'https://kangentic.com/app-icons/{{domain}}');
    assert.equal(environment.SALT_ROTATION, 'kangentic-fixed-1');
    assert.equal(environment.SESSION_FROM_DISTINCT_ID, '1');
    assert.equal(environment.DATABASE_URL, undefined);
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

describe('the label proxy', () => {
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

  async function startProxy(upstreamPort) {
    const labelFile = path.join(temporaryDirectory, 'en-GB.json');
    fs.writeFileSync(labelFile, '{"label.visitors":"Users"}');
    return listen(createLabelProxy({ upstreamPort, labelFile }));
  }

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
        socket.write('GET /_next/hmr?id=synthetic HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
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
        socket.write('GET /_next/unknown HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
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
    const closedPort = await listen(net.createServer());
    servers.pop().close();
    const proxyPort = await startProxy(closedPort);
    const response = await fetch(`http://127.0.0.1:${proxyPort}/`);
    assert.equal(response.status, 502);
  });
});
