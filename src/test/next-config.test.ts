import { existsSync, readFileSync } from 'node:fs';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import { prepareDestination } from 'next/dist/shared/lib/router/utils/prepare-destination';
import { afterEach, expect, test, vi } from 'vitest';
import nextConfig from '../../next.config';

type Rule = { source: string; destination: string; permanent?: boolean };

afterEach(() => vi.unstubAllEnvs());

/** Where the first rule that takes a path sends it, or null when none does. */
function follow(rules: Rule[], path: string) {
  for (const { source, destination } of rules) {
    const params = getPathMatch(source, { strict: true, removeUnnamedParams: true })(path);

    if (params) {
      return prepareDestination({ appendParamsToQuery: false, destination, params, query: {} })
        .newUrl;
    }
  }

  return null;
}

const rewrite = async (path: string) => follow(await nextConfig.rewrites(), path);
const redirect = async (path: string) => follow(await nextConfig.redirects(), path);

test.each([
  ['/insights/website', '/website'],
  ['/insights/desktop', '/desktop'],
  ['/insights/mobile', '/mobile'],
  ['/insights', '/'],
  ['/insights/anything/else', '/'],
  ['/settings/preferences', '/settings'],
  ['/settings/teams/1', '/settings'],
  ['/admin', '/settings'],
  ['/admin/users/1', '/settings'],
  ['/teams/1/websites', '/'],
  ['/teams/1/boards/2', '/'],
  ['/websites', '/'],
  ['/websites/1/events', '/'],
  ['/boards/1', '/'],
  ['/dashboard', '/'],
  ['/links', '/'],
  ['/pixels', '/'],
  ['/console/1', '/'],
  ['/share/abc', '/'],
  ['/sso', '/'],
])('the old address %s goes to %s', async (path, page) => {
  await expect(redirect(path)).resolves.toBe(page);
});

test.each([
  '/',
  '/website',
  '/desktop',
  '/mobile',
  '/settings',
  '/login',
  '/login/two-factor',
  '/logout',
  '/api/insights/apps',
  '/api/websites/1/stats',
  '/api/teams/1/users',
  '/mcp',
  '/script.js',
])('%s stays where it is', async path => {
  await expect(redirect(path)).resolves.toBeNull();
  await expect(rewrite(path)).resolves.toBeNull();
});

test('no redirect is one a browser would remember after a rollback', async () => {
  const rules = await nextConfig.redirects();

  expect(rules.filter(({ permanent }) => permanent)).toEqual([]);
});

// Cloudflare limits how fast one address may send to /api/send, by that exact path.
test.each([
  '/teams/any/api/send',
  '/teams/any/api/auth/login',
  '/TEAMS/any/API/send',
  '/teams/any/api',
])('%s is not another way to the API', async path => {
  await expect(rewrite(path)).resolves.toBeNull();
});

test('every answer says how a browser should guard it, and none says what serves it', async () => {
  const everywhere = ((await nextConfig.headers?.()) ?? []).find(
    ({ source }) => source === '/:path*',
  );
  const sent = Object.fromEntries(everywhere?.headers.map(({ key, value }) => [key, value]) ?? []);

  expect(sent).toMatchObject({
    'Content-Security-Policy': expect.stringContaining("frame-ancestors 'self'"),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), geolocation=(), microphone=()',
  });
  expect(nextConfig.poweredByHeader).toBe(false);
});

test('a production build tells browsers to come back over https only', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.resetModules();

  const { default: production } = await import('../../next.config');
  const sent = (await production.headers?.())?.flatMap(({ headers }) => headers);

  expect(sent).toContainEqual({
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains',
  });
});

test('the version names the source the image is built from, when the build passes it', async () => {
  expect(nextConfig.env.currentVersion).toMatch(/^\d+\.\d+\.\d+$/);

  vi.stubEnv('SOURCE_HASH', '0123456789ab');
  vi.resetModules();

  const { default: built } = await import('../../next.config');

  expect(built.env.currentVersion).toMatch(/^\d+\.\d+\.\d+-0123456789ab$/);
});

// Next holds a copy of every upload when there is a proxy, before a route can refuse it. Thirty at
// once were enough to run the server out of memory.
test('there is no proxy, in the source or added by the image build', () => {
  const names = ['proxy', 'middleware'].flatMap(name => [`${name}.ts`, `src/${name}.ts`]);

  expect(names.filter(name => existsSync(name))).toEqual([]);
  expect(readFileSync('Dockerfile', 'utf8')).not.toMatch(/proxy|middleware/i);
});
