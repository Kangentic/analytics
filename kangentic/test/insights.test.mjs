// The dashboard in Umami's source and the stack under kangentic/ never import each other, so
// whatever both must know is written twice. These tests read the source as text and fail when the
// two copies differ.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DASHBOARD_REQUESTS, dashboardLoad } from '../scripts/replay.mjs';
import { DESKTOP_WEBSITE_ID, MOBILE_WEBSITE_ID, WEBSITE_WEBSITE_ID } from '../scripts/setup.mjs';
import { checkDashboard, DASHBOARD_ROUTES } from '../tooling/verify-release.mjs';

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
    const { failures } = await dashboardLoad({ url: 'http://localhost', websites: [], minutes: 0.0001, adminPassword: 'synthetic', log: () => {} });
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
