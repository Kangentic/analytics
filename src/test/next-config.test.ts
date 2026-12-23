import { existsSync, readFileSync } from 'node:fs';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import { prepareDestination } from 'next/dist/shared/lib/router/utils/prepare-destination';
import { expect, test } from 'vitest';
import nextConfig from '../../next.config';

type Rule = { source: string; destination: string };

/** Where Next sends a path, or null when no rewrite takes it. */
async function rewrite(path: string) {
  const rules = ((await nextConfig.rewrites?.()) ?? []) as Rule[];

  for (const { source, destination } of rules) {
    const params = getPathMatch(source, { strict: true, removeUnnamedParams: true })(path);

    if (params) {
      return prepareDestination({ appendParamsToQuery: false, destination, params, query: {} })
        .newUrl;
    }
  }

  return null;
}

// Cloudflare limits how fast one address may send to /api/send, by that exact path.
test.each([
  '/teams/any/api/send',
  '/teams/any/api/auth/login',
  '/TEAMS/any/API/send',
  '/teams/any/api',
])('%s is not another way to the API', async path => {
  await expect(rewrite(path)).resolves.toBeNull();
});

test.each([
  ['/teams/any/websites', '/websites'],
  ['/teams/any/websites/1/events', '/websites/1/events'],
  ['/teams/any/apiary', '/apiary'],
])('%s is still the page %s', async (path, page) => {
  await expect(rewrite(path)).resolves.toBe(page);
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
  });
  expect(nextConfig.poweredByHeader).toBe(false);
});

// Next holds a copy of every upload when there is a proxy, before a route can refuse it. Thirty at
// once were enough to run the server out of memory.
test('there is no proxy, in the source or added by the image build', () => {
  const names = ['proxy', 'middleware'].flatMap(name => [`${name}.ts`, `src/${name}.ts`]);

  expect(names.filter(name => existsSync(name))).toEqual([]);
  expect(readFileSync('Dockerfile', 'utf8')).not.toMatch(/proxy|middleware/i);
});
