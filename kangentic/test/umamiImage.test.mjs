// Coverage for kangentic/tooling/umami-image.mjs, which names our Umami image after its source and
// checks that kangentic/compose.yml pins it. No Docker: the source hash runs against a throwaway
// git repository, and the pin checks are plain functions.
//
// The contract these cases pin, because the image pipeline rests on it:
//
// 1. A change under the fork's own paths never changes the source hash, so a commit that only
//    pins an image keeps the hash of the source that image was built from.
// 2. Any change to Umami source changes it.
// 3. The pin is read from the umami service only, and a stale pin names the exact line to pin.
//
//   node --test kangentic/test/umamiImage.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import {
  IMAGE_REPOSITORY,
  checkTag,
  expectedImage,
  isOwnPath,
  pinnedImage,
  umamiSourceHash,
  verifyPin,
} from '../tooling/umami-image.mjs';

const repositoryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'umami-image-'));
after(() => fs.rmSync(repositoryDirectory, { recursive: true, force: true }));

function git(...args) {
  const result = spawnSync('git', [
    '-C', repositoryDirectory,
    '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false',
    ...args,
  ], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function commitFiles(files) {
  for (const [relativePath, content] of Object.entries(files)) {
    const filePath = path.join(repositoryDirectory, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
  }
  git('add', '-A');
  git('commit', '-q', '-m', 'change');
  return umamiSourceHash({ cwd: repositoryDirectory });
}

git('init', '-q');
const firstHash = commitFiles({
  'package.json': '{ "name": "umami", "version": "3.5.1" }\n',
  'Dockerfile': 'FROM node:22-alpine\n',
  'src/lib/collection-session.ts': 'export const session = 1;\n',
  'kangentic/compose.yml': 'services: {}\n',
  'kangentic.json': '{}\n',
  'CLAUDE.md': '# Notes\n',
  '.claude/rules/rule.md': 'rule\n',
  '.github/workflows/kangentic-checks.yml': 'name: checks\n',
});

describe('the Umami source hash', () => {
  it('is 12 hex characters', () => {
    assert.match(firstHash, /^[0-9a-f]{12}$/);
  });

  it('does not move when only the fork\'s own paths change', () => {
    const afterOwnChange = commitFiles({
      'kangentic/compose.yml': 'services: { umami: {} }\n',
      'kangentic/README.md': '# Runbook\n',
      'kangentic.json': '{ "columns": [] }\n',
      'CLAUDE.md': '# Other notes\n',
      '.claude/rules/rule.md': 'another rule\n',
      '.github/workflows/kangentic-deploy.yml': 'name: deploy\n',
    });
    assert.equal(afterOwnChange, firstHash);
  });

  it('moves when Umami source changes', () => {
    const afterSourceChange = commitFiles({ 'src/lib/collection-session.ts': 'export const session = 2;\n' });
    assert.notEqual(afterSourceChange, firstHash);
    const afterDockerfileChange = commitFiles({ 'Dockerfile': 'FROM node:24-alpine\n' });
    assert.notEqual(afterDockerfileChange, afterSourceChange);
  });

  it('is the same for any commit holding the same source', () => {
    const head = umamiSourceHash({ cwd: repositoryDirectory });
    assert.equal(umamiSourceHash({ ref: git('rev-parse', 'HEAD').trim(), cwd: repositoryDirectory }), head);
    assert.notEqual(umamiSourceHash({ ref: 'HEAD~1', cwd: repositoryDirectory }), head);
  });

  it('names the image after the Umami version and the hash', () => {
    const hash = umamiSourceHash({ cwd: repositoryDirectory });
    assert.equal(expectedImage({ cwd: repositoryDirectory }), `${IMAGE_REPOSITORY}:3.5.1-${hash}`);
  });
});

describe('the fork\'s own paths', () => {
  it('are kangentic/, .claude/, .github/, CLAUDE.md and kangentic.json, and nothing that only looks like them', () => {
    for (const ownPath of ['kangentic/compose.yml', '.claude/skills/x/SKILL.md', '.github/workflows/ci.yml', 'CLAUDE.md', 'kangentic.json']) {
      assert.ok(isOwnPath(ownPath), ownPath);
    }
    for (const umamiPath of ['src/kangentic/x.ts', 'kangentic.config.js', 'docs/CLAUDE.md', '.gitignore', '.dockerignore', 'Dockerfile']) {
      assert.ok(!isOwnPath(umamiPath), umamiPath);
    }
  });

  it('match the Kangentic lines of .dockerignore, so the image is built from the hashed files only', () => {
    const dockerignore = fs.readFileSync(path.join(import.meta.dirname, '..', '..', '.dockerignore'), 'utf8');
    const ownLines = dockerignore.split(/\r?\n/).slice(dockerignore.split(/\r?\n/).findIndex((line) => line.startsWith('# Kangentic')))
      .filter((line) => line !== '' && !line.startsWith('#'));
    assert.deepEqual(ownLines.sort(), ['.claude', '.github', 'CLAUDE.md', 'kangentic', 'kangentic.json']);
    for (const line of ownLines) assert.ok(isOwnPath(line) || isOwnPath(`${line}/file`), line);
  });
});

describe('the pin in compose.yml', () => {
  const digest = `sha256:${'a'.repeat(64)}`;
  const expected = `${IMAGE_REPOSITORY}:3.5.1-0123456789ab`;

  it('is read from the umami service of the real compose.yml', () => {
    const pinned = pinnedImage(fs.readFileSync(path.join(import.meta.dirname, '..', 'compose.yml'), 'utf8'));
    assert.match(pinned, /^ghcr\.io\/[a-z0-9/-]+:[^@]+@sha256:[0-9a-f]{64}$/);
  });

  it('is the umami service\'s image, never another service\'s', () => {
    const composeText = [
      'services:',
      '  db:',
      '    image: postgres:17@sha256:1',
      '  umami:',
      '    # our image',
      '    image: ghcr.io/kangentic/analytics:3.5.1-x@sha256:2',
      '  tunnel:',
      '    image: cloudflare/cloudflared@sha256:3',
    ].join('\r\n');
    assert.equal(pinnedImage(composeText), 'ghcr.io/kangentic/analytics:3.5.1-x@sha256:2');
    assert.throws(() => pinnedImage('services:\n  umami:\n    restart: always\n  db:\n    image: x\n'), /umami service in compose.yml has no image/);
  });

  it('passes when it is the expected image at the built digest', () => {
    assert.equal(verifyPin({ pinned: `${expected}@${digest}`, expected, digest }).ok, true);
  });

  it('fails on a stale pin with the exact line to pin', () => {
    const result = verifyPin({ pinned: `ghcr.io/umami-software/umami:3.5.1@sha256:${'b'.repeat(64)}`, expected, digest });
    assert.equal(result.ok, false);
    assert.ok(result.message.includes(`    image: ${expected}@${digest}`), result.message);
    assert.throws(() => verifyPin({ pinned: expected, expected, digest: 'latest' }), /not an image digest/);
  });

  it('fails the tag check when the pin was built from other source, whatever its digest', () => {
    assert.equal(checkTag({ pinned: `${expected}@${digest}`, expected }).ok, true);
    assert.equal(checkTag({ pinned: `${IMAGE_REPOSITORY}:3.5.1-ba9876543210@${digest}`, expected }).ok, false);
  });
});
