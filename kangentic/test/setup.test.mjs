// kangentic/scripts/setup.mjs without a server: the command line that says where a run goes and who
// it signs in as, and the one app id a shell script repeats. Needs no Docker. jobs.test.mjs runs the
// script against a real server.
//
//   node --test kangentic/test/setup.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DESKTOP_WEBSITE_ID, parseCommandLine, readAdminPassword } from '../scripts/setup.mjs';

test('the command line takes only the flags it knows', () => {
  assert.deepEqual(parseCommandLine([]), { mcpKeyOut: undefined, url: undefined, adminPasswordFile: undefined });
  assert.deepEqual(
    parseCommandLine(['--mcp-key-out', 'mcp-key', '--url', 'https://analytics.example', '--admin-password-file', 'secret.txt']),
    { mcpKeyOut: 'mcp-key', url: 'https://analytics.example', adminPasswordFile: 'secret.txt' },
  );
  // A misspelled flag would otherwise run as a plain run, against the default server.
  assert.throws(() => parseCommandLine(['--ur', 'https://analytics.example']), { code: 'ERR_PARSE_ARGS_UNKNOWN_OPTION' });
  assert.throws(() => parseCommandLine(['mcp-key']), { code: 'ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL' });
  // Each flag takes a value, so a bare one must not swallow the next as its file name or address.
  for (const flag of ['--mcp-key-out', '--url', '--admin-password-file']) {
    assert.throws(() => parseCommandLine([flag]), { code: 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' });
    assert.throws(() => parseCommandLine([flag, '--url']), { code: 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' });
  }
});

/**
 * The password reaches the script as a file path, never as an argument, so it cannot land in a
 * shell history, a process list or an agent's transcript. An empty file is a missing secret, not
 * an empty password: it would otherwise try to log in with "" and report an auth failure instead.
 */
test('the admin password comes from its file when one is named, and the environment otherwise', () => {
  // Outside the repository on purpose: a killed run must not leave a file named admin-password
  // where the next `git add -A` would stage it into a public repo. `*.tmp` is not gitignored.
  const directory = mkdtempSync(path.join(os.tmpdir(), 'analytics-admin-password-'));
  const passwordFile = path.join(directory, 'umami-admin-password.txt');
  writeFileSync(passwordFile, 'from the file\n');
  try {
    assert.equal(
      readAdminPassword({ adminPasswordFile: passwordFile, environmentPassword: 'from the environment' }),
      'from the file',
      'the flag wins over the environment, so an exported password cannot redirect a named run',
    );
    assert.equal(readAdminPassword({ adminPasswordFile: undefined, environmentPassword: 'from the environment' }), 'from the environment');
    assert.equal(readAdminPassword({ adminPasswordFile: undefined, environmentPassword: undefined }), undefined);
    writeFileSync(passwordFile, '   \n');
    assert.throws(() => readAdminPassword({ adminPasswordFile: passwordFile }), /holds no admin password/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  assert.throws(() => readAdminPassword({ adminPasswordFile: passwordFile }), { code: 'ENOENT' });
});

// The nightly strip (kangentic/sql/strip-version-prefix.sql) targets one app by its id, and a shell
// script on the box cannot import one, so the id is written out there as well.
test('the version prefix strip targets the Desktop app', () => {
  const script = readFileSync(new URL('../scripts/strip-version-prefix.sh', import.meta.url), 'utf8');
  const written = /^desktop_website_id=([0-9a-fA-F-]+)$/m.exec(script);
  assert.ok(written, 'strip-version-prefix.sh must set desktop_website_id');
  assert.equal(written[1], DESKTOP_WEBSITE_ID, 'the id in the strip job and DESKTOP_WEBSITE_ID must not drift apart');
});
