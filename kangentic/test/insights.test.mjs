// The dashboard in Umami's source and the stack under kangentic/ never import each other, so
// whatever both must know is written twice. These tests read the source as text and fail when the
// two copies differ.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DASHBOARD_REQUESTS, dashboardLoad } from '../scripts/replay.mjs';
import { DESKTOP_WEBSITE_ID, MOBILE_WEBSITE_ID, WEBSITE_WEBSITE_ID } from '../scripts/setup.mjs';
import { checkDashboard, checkPages, checkSignIn, DASHBOARD_ROUTES, PAGES } from '../tooling/verify-release.mjs';

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readSource = (...parts) => readFileSync(join(repositoryRoot, ...parts), 'utf8');

test('the dashboard reports on the apps setup.mjs creates', () => {
  const source = readSource('src', 'lib', 'insights', 'apps.ts');
  const ids = Object.fromEntries(
    [...source.matchAll(/^ {2}(\w+): \{\s+id: '([0-9a-f-]{36})'/gm)].map(([, app, id]) => [app, id]),
  );

  assert.deepEqual(ids, {
    website: WEBSITE_WEBSITE_ID,
    desktop: DESKTOP_WEBSITE_ID,
    mobile: MOBILE_WEBSITE_ID,
  });
});

test('the release check reads routes the dashboard has', () => {
  for (const route of DASHBOARD_ROUTES) {
    const [app, name] = route.split('/');
    assert.ok(['website', 'desktop', 'mobile'].includes(app), route);
    assert.ok(existsSync(join(repositoryRoot, 'src', 'app', 'api', 'insights', '[app]', name, 'route.ts')), route);
  }
});

test('every route of an app is one its page opens with, or the breakdown a click opens', () => {
  const routes = readdirSync(join(repositoryRoot, 'src', 'app', 'api', 'insights', '[app]'));
  assert.deepEqual(routes.sort(), [...new Set(Object.values(DASHBOARD_REQUESTS).flat()), 'breakdown'].sort());
});

test('a replay forgives a server with no agent password, and no other refusal', async (context) => {
  let code;
  const asked = new Set();
  context.mock.method(globalThis, 'fetch', async (address) => {
    const { pathname } = new URL(address);
    asked.add(pathname);
    if (pathname === '/api/auth/login') return Response.json({ token: 'synthetic-token' });
    if (pathname === '/api/insights/sql') return Response.json({ error: { code } }, { status: 503 });
    return Response.json({});
  });
  const failuresWith = async (answer) => {
    code = answer;
    const { failures } = await dashboardLoad({ url: 'http://localhost', minutes: 0.0001, adminPassword: 'synthetic', log: () => {} });
    return Object.keys(failures);
  };

  assert.deepEqual(await failuresWith('sql-not-configured'), []);
  assert.deepEqual(await failuresWith('sql-busy'), ['503']);
  for (const route of DASHBOARD_ROUTES) assert.ok(asked.has(`/api/insights/${route}`), route);
});

test('the release check passes on answers, names a route that fails, and prints no figure', async () => {
  const figure = 98765;
  const asked = new Set();
  const clientAnswering = (answers) => ({
    call: async (_method, path, { token }) => {
      assert.equal(token, 'synthetic-key');
      asked.add(path);
      return answers[path] ?? { status: 200, body: { metrics: [{ value: figure }], views: [{ name: 'users' }] } };
    },
  });
  const run = async (answers) => {
    const lines = [];
    const problems = await checkDashboard(clientAnswering(answers), 'synthetic-key', (line) => lines.push(line));
    return { problems, printed: lines.join('\n') };
  };

  const healthy = await run({});
  assert.deepEqual(healthy.problems, []);
  assert.match(healthy.printed, /every route a page opens with answered 200.*desktop\/summary \d+ ms.*sql views \d+ ms/);
  assert.ok(!healthy.printed.includes(String(figure)));
  // The routes that take a range are timed over 30 days, and the others refuse one.
  assert.ok(asked.has('/api/insights/desktop/summary?period=30d'));
  assert.ok(asked.has('/api/insights/desktop/growth'));
  // The two heaviest are timed over 90 days as well.
  assert.match(healthy.printed, /desktop\/summary over 90 days \d+ ms, desktop\/properties over 90 days \d+ ms/);
  assert.ok(asked.has('/api/insights/desktop/summary?period=90d'));
  assert.ok(asked.has('/api/insights/desktop/properties?period=90d'));

  const withoutSql = await run({ '/api/insights/sql': { status: 503, body: { error: { code: 'sql-not-configured' } } } });
  assert.deepEqual(withoutSql.problems, []);
  assert.match(withoutSql.printed, /SQL for agents is not set up/);

  const withoutViews = await run({ '/api/insights/sql': { status: 200, body: { views: [] } } });
  assert.deepEqual(withoutViews.problems, ['dashboard: SQL for agents is set up but has no view to read; deploy.sh builds them']);

  const broken = await run({
    '/api/insights/mobile/growth': { status: 500, body: null },
    '/api/insights/desktop/properties?period=90d': { status: 504, body: null },
    '/api/insights/sql': { status: 503, body: { error: { code: 'sql-busy' } } },
  });
  assert.deepEqual(broken.problems, [
    'dashboard: GET /api/insights/mobile/growth answered 500 to the mcp key',
    'dashboard: GET /api/insights/desktop/properties over 90 days answered 504 to the mcp key',
    'dashboard: GET /api/insights/sql answered 503 to the mcp key',
  ]);
});

test('every page the release check opens is one the dashboard has', () => {
  const pages = join(repositoryRoot, 'src', 'app', '(insights)');
  for (const page of PAGES) {
    const folder = ['/website', '/desktop', '/mobile'].includes(page) ? '[app]' : page.slice(1);
    assert.ok(existsSync(join(pages, folder, 'page.tsx')), page);
  }
});

test('the release check opens every page, and an old address that must keep its query', async (context) => {
  const asked = [];
  let answers;
  context.mock.method(globalThis, 'fetch', async (address, { redirect }) => {
    assert.equal(redirect, 'manual');
    const { pathname, search } = new URL(address);
    asked.push(`${pathname}${search}`);
    const { status = 200, location } = answers[pathname] ?? {};
    return new Response(null, { status, headers: location ? { location } : {} });
  });
  const run = async (given) => {
    answers = given;
    return checkPages('https://analytics.example', () => {});
  };
  const moved = { status: 307, location: '/desktop?period=7d' };

  assert.deepEqual(await run({ '/insights/desktop': moved }), []);
  assert.deepEqual(asked, [...PAGES, '/insights/desktop?period=7d']);
  assert.deepEqual(await run({ '/insights/desktop': { status: 307, location: 'https://analytics.example/desktop?period=7d' } }), []);
  assert.deepEqual(await run({ '/insights/desktop': moved, '/settings': { status: 404 } }), ['pages: /settings answered 404']);
  assert.deepEqual(await run({ '/insights/desktop': { status: 307, location: '/desktop' } }), [
    'pages: /insights/desktop?period=7d answered 307 to /desktop, not a redirect to /desktop?period=7d',
  ]);
  assert.deepEqual(await run({}), ['pages: /insights/desktop?period=7d answered 200, not a redirect to /desktop?period=7d']);
});

test('the release check asks once whether a wrong password is refused, and passes on nothing else', async () => {
  const route = readSource('src', 'app', 'api', 'auth', 'login', 'route.ts');
  assert.match(route, /unauthorized\(\{ code: 'incorrect-username-password' \}\)/);

  const refusal = (status, code) => ({ status, body: { error: { code } } });
  const run = async (answer) => {
    const asked = [];
    const call = async (...request) => {
      asked.push(request);
      return answer;
    };
    const problems = await checkSignIn({ call }, () => {});
    assert.equal(asked.length, 1);
    assert.deepEqual(asked[0].slice(0, 2), ['POST', '/api/auth/login']);
    assert.deepEqual(Object.keys(asked[0][2].body), ['username', 'password']);
    return problems;
  };

  assert.deepEqual(await run(refusal(401, 'incorrect-username-password')), []);
  for (const [answer, said] of [
    [{ status: 404, body: '<html>' }, '404'],
    [refusal(500, 'server-error'), '500 (server-error)'],
    // Every route refuses a stranger this way, so it says nothing about signing in.
    [refusal(401, 'unauthorized'), '401 (unauthorized)'],
    [{ status: 200, body: { token: 'synthetic' } }, '200'],
  ]) {
    assert.deepEqual(await run(answer), [
      `sign-in: POST /api/auth/login answered ${said} to a wrong password, not 401 (incorrect-username-password)`,
    ]);
  }
});

test('the release check as /release runs it: every part, the exit code, and never the key', async (context) => {
  const folder = mkdtempSync(join(tmpdir(), 'verify-release-'));
  const keyFile = join(folder, 'mcp-api-key');
  writeFileSync(keyFile, 'synthetic-key\n');
  let broken = {};
  const server = createServer((request, response) => {
    const { pathname, search } = new URL(request.url, 'http://localhost');
    request.resume();
    if (pathname === '/insights/desktop') response.writeHead(307, { location: `/desktop${search}` }).end();
    else if (broken[pathname]) response.writeHead(broken[pathname]).end();
    else if (pathname === '/api/auth/login') {
      response.writeHead(401).end(JSON.stringify({ error: { code: 'incorrect-username-password' } }));
    } else if (pathname.startsWith('/api/') && request.headers.authorization !== 'Bearer synthetic-key') response.writeHead(401).end();
    else response.end(JSON.stringify({ views: [{ name: 'users' }] }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => {
    server.close();
    rmSync(folder, { recursive: true, force: true });
  });
  // Not spawnSync: the server it asks runs in this process.
  const run = async (...args) => {
    const child = spawn(process.execPath, [join(repositoryRoot, 'kangentic', 'tooling', 'verify-release.mjs'), ...args], {
      env: { ...process.env, UMAMI_URL: `http://127.0.0.1:${server.address().port}` },
    });
    let printed = '';
    let complaints = '';
    child.stdout.on('data', (chunk) => (printed += chunk));
    child.stderr.on('data', (chunk) => (complaints += chunk));
    const code = await new Promise((resolve) => child.on('close', resolve));
    assert.ok(!`${printed}${complaints}`.includes('synthetic-key'));
    return { code, printed, complaints: complaints.split(/\r?\n/).filter(Boolean) };
  };

  const healthy = await run('--mcp-key-file', keyFile);
  assert.deepEqual([healthy.code, healthy.complaints], [0, []]);
  assert.deepEqual(healthy.printed.match(/^[a-z-]+(?=: )/gm), ['pages', 'sign-in', 'dashboard']);

  broken = { '/settings': 404, '/api/auth/login': 500, '/api/insights/mobile/growth': 500 };
  assert.deepEqual(await run('--mcp-key-file', keyFile), {
    code: 1,
    printed: '',
    complaints: [
      '- pages: /settings answered 404',
      '- sign-in: POST /api/auth/login answered 500 to a wrong password, not 401 (incorrect-username-password)',
      '- dashboard: GET /api/insights/mobile/growth answered 500 to the mcp key',
    ],
  });
  assert.equal((await run('--mcp-key-file', join(folder, 'missing'))).code, 2);
});

// The repository is public, and the file is copied to other projects as it stands.
test('the MCP connection at the root names our server and holds no key', () => {
  const { mcpServers } = JSON.parse(readSource('.mcp.json'));
  const { enabledMcpjsonServers } = JSON.parse(readSource('.claude', 'settings.json'));

  assert.deepEqual(mcpServers, {
    'kangentic-analytics': {
      type: 'http',
      url: 'https://analytics.kangentic.com/mcp',
      headers: { Authorization: 'Bearer ${KANGENTIC_ANALYTICS_MCP_KEY}' },
    },
  });
  assert.deepEqual(enabledMcpjsonServers, Object.keys(mcpServers));
});
