import { expect, test } from 'vitest';
import { isSafeReturnUrl } from './return-url';

test.each(['/', '/insights/desktop?period=7d', '/websites/1#top'])('%j stays on this site', url => {
  expect(isSafeReturnUrl(url)).toBe(true);
});

test.each([
  'https://example.com',
  '//example.com',
  '/\\example.com',
  '/\t/example.com',
  '/\n/example.com',
  'insights',
  null,
])('%j could leave it', url => {
  expect(isSafeReturnUrl(url)).toBe(false);
});
