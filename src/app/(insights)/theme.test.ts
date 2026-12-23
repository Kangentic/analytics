import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { themeScript } from './theme';

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// The one part of the theme that no component runs: text in the page, before anything is loaded.
test.each([
  ['dark', false, 'dark'],
  ['light', true, 'light'],
  [null, true, 'dark'],
  [null, false, 'light'],
  ['neither', true, 'dark'],
])('with %s picked, on a device that is dark: %s, the page starts %s', (picked, matches, shown) => {
  vi.stubGlobal('matchMedia', () => ({ matches }));

  if (picked) {
    localStorage.setItem('theme', picked);
  }

  new Function(themeScript)();

  expect(document.documentElement.dataset.theme).toBe(shown);
});
