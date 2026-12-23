import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import { prepareDestination } from 'next/dist/shared/lib/router/utils/prepare-destination';
import { expect, test } from 'vitest';
import nextConfig from '../../next.config';
import { MAX_BODY_BYTES } from '../lib/constants';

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

test('the proxy keeps just enough of a body for the route to see that it is too large', () => {
  const kept = nextConfig.experimental?.proxyClientMaxBodySize;

  expect(kept).toBe('2mb');
  expect(2 * 1024 * 1024).toBeGreaterThan(MAX_BODY_BYTES);
});
