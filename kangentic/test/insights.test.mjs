// The dashboard in Umami's source and the stack under kangentic/ never import each other, so
// whatever both must know is written twice. These tests read the source as text and fail when the
// two copies differ.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DESKTOP_WEBSITE_ID, MOBILE_WEBSITE_ID, WEBSITE_WEBSITE_ID } from '../scripts/setup.mjs';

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
