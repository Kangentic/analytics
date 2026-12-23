// Coverage for kangentic/tooling/umami-image.mjs, which names our Umami image after its source and
// checks that kangentic/compose.yml pins it. No Docker: the source hash runs against a throwaway
// git repository, the pin and label checks are plain functions, and the command line runs against
// this checkout.
//
// The contract these cases pin, because the image pipeline rests on it:
//
// 1. A change under the fork's own paths never changes the source hash, so a commit that only
//    pins an image keeps the hash of the source that image was built from.
// 2. Any change to Umami source changes it.
// 3. The pin is read from the umami service only, and a stale pin names the exact line to pin.
// 4. The command line exits 0 on a pass, 1 on a failed check and 2 on a usage error.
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
  checkLabel,
  checkTag,
  expectedImage,
  isOwnPath,
  pinnedImage,
  umamiSourceHash,
  umamiVersion,
  verifyPin,
} from '../tooling/umami-image.mjs';

// A run from inside a git hook inherits GIT_DIR and its kin, which outrank -C and would point
// every git call here, the tool's own included, at the real repository.
for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete process.env[name];

const repositoryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'umami-image-'));
after(() => fs.rmSync(repositoryDirectory, { recursive: true, force: true }));

function runGit(args, { input } = {}) {
  const result = spawnSync('git', [
    '-C', repositoryDirectory,
    '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false',
    ...args,
  ], { encoding: 'utf8', input });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function git(...args) {
  return runGit(args);
}

function commitFiles(files) {
  for (const [relativePath, content] of Object.entries(files)) {
    const filePath = path.join(repositoryDirectory, relativePath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
  }
  git('add', '-A');
  git('commit', '-q', '--no-verify', '-m', 'change');
  return umamiSourceHash({ cwd: repositoryDirectory });
}

git('init', '-q');
const firstHash = commitFiles({
  'package.json': '{ "name": "umami", "version": "3.5.1" }\n',
  'Dockerfile': 'FROM node:22-alpine\n',
  'src/lib/collection-session.ts': 'export const session = 1;\n',
  'kangentic/compose.yml': 'services: {}\n',
  'kangentic.json': '{}\n',
  '.mcp.json': '{}\n',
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
      '.mcp.json': '{ "mcpServers": {} }\n',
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

  it('refuses a package.json with no version, rather than name an image after nothing', () => {
    // A commit object off to the side, so HEAD and the other cases never see it.
    const blob = runGit(['hash-object', '-w', '--stdin'], { input: '{ "name": "umami" }\n' }).trim();
    const tree = runGit(['mktree'], { input: `100644 blob ${blob}\tpackage.json\n` }).trim();
    const commit = git('commit-tree', tree, '-m', 'no version').trim();
    assert.throws(() => umamiVersion({ ref: commit, cwd: repositoryDirectory }), /package\.json at \w+ has no version/);
  });
});

describe('the fork\'s own paths', () => {
  it('are kangentic/, .claude/, .github/, CLAUDE.md, kangentic.json and .mcp.json, and nothing that only looks like them', () => {
    for (const ownPath of ['kangentic/compose.yml', '.claude/skills/x/SKILL.md', '.github/workflows/ci.yml', 'CLAUDE.md', 'kangentic.json', '.mcp.json']) {
      assert.ok(isOwnPath(ownPath), ownPath);
    }
    for (const umamiPath of ['src/kangentic/x.ts', 'kangentic.config.js', 'docs/CLAUDE.md', '.gitignore', '.dockerignore', 'Dockerfile']) {
      assert.ok(!isOwnPath(umamiPath), umamiPath);
    }
  });

  it('match the Kangentic lines of .dockerignore, so the image is built from the hashed files only', () => {
    const dockerignore = fs.readFileSync(path.join(import.meta.dirname, '..', '..', '.dockerignore'), 'utf8');
    const lines = dockerignore.split(/\r?\n/);
    const ownLines = lines.slice(lines.findIndex((line) => line.startsWith('# Kangentic')))
      .filter((line) => line !== '' && !line.startsWith('#'));
    assert.deepEqual(ownLines.sort(), ['.claude', '.github', '.mcp.json', 'CLAUDE.md', 'kangentic', 'kangentic.json']);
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

  it('reads past a comment at any indent, and never takes a key nested deeper', () => {
    const composeText = [
      'services:',
      '  umami:',
      '# a note at the margin',
      '  # a note at service depth',
      '    build:',
      '      image: not-the-pin',
      '    image: ghcr.io/kangentic/analytics:3.5.1-x@sha256:2',
    ].join('\n');
    assert.equal(pinnedImage(composeText), 'ghcr.io/kangentic/analytics:3.5.1-x@sha256:2');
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

describe('the image\'s source label', () => {
  it('passes only on this commit\'s source hash, and names both hashes when it is not', () => {
    const sourceHash = '0123456789ab';
    assert.equal(checkLabel({ image: 'built', label: sourceHash, sourceHash }).ok, true);
    const otherSource = checkLabel({ image: 'built', label: 'ba9876543210', sourceHash });
    assert.equal(otherSource.ok, false);
    assert.match(otherSource.message, /umami-source=ba9876543210, but this commit's Umami source is 0123456789ab/);
    const unlabelled = checkLabel({ image: 'stock', label: '', sourceHash });
    assert.equal(unlabelled.ok, false);
    assert.match(unlabelled.message, /umami-source=\(none\)/);
  });
});

// Settings shows the hash after the version. With any link of this chain gone, the image still
// builds and Settings only says less.
describe('the hash a running server shows', () => {
  const read = (...parts) => fs.readFileSync(path.join(import.meta.dirname, '..', '..', ...parts), 'utf8').replaceAll('\r\n', '\n');

  it('is handed to the build by the workflow', () => {
    const build = read('.github', 'workflows', 'kangentic-checks.yml').match(/docker build \\\n[\s\S]*?\n +\.\n/)?.[0] ?? '';
    assert.match(build, /--build-arg "SOURCE_HASH=\$SOURCE_HASH"/);
  });

  it('is set in the stage that builds Umami, before it does', () => {
    const builder = read('Dockerfile').split(/^FROM /m).find((stage) => /^\S+ AS builder\n/.test(stage)) ?? '';
    assert.match(builder, /^ARG SOURCE_HASH\nENV SOURCE_HASH=\$SOURCE_HASH\n[\s\S]*^RUN pnpm build:docker$/m);
  });

  it('is what the build takes in', () => {
    assert.match(read('next.config.ts'), /process\.env\.SOURCE_HASH/);
  });
});

describe('the command line', () => {
  // Against this checkout, so only results that hold whichever image compose.yml pins.
  const scriptPath = path.join(import.meta.dirname, '..', 'tooling', 'umami-image.mjs');
  const runTool = (...args) => spawnSync(process.execPath, [scriptPath, ...args], { encoding: 'utf8' });

  it('exits 2 on a usage error, with the reason on stderr', () => {
    for (const args of [[], ['unknown'], ['verify'], ['verify', 'latest'], ['label']]) {
      const result = runTool(...args);
      assert.equal(result.status, 2, `${args.join(' ') || '(no command)'}: ${result.stderr}`);
      assert.notEqual(result.stderr.trim(), '', args.join(' ') || '(no command)');
    }
  });

  it('exits 2 when docker is not on the PATH, saying why', () => {
    const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH'));
    const result = spawnSync(process.execPath, [scriptPath, 'label', 'any-image'], { encoding: 'utf8', env: { ...environment, PATH: repositoryDirectory } });
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /docker image inspect any-image failed: .*ENOENT/);
  });

  it('exits 1 when the pin is not the built image, printing the line to pin', () => {
    const result = runTool('verify', `sha256:${'a'.repeat(64)}`);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /^ {4}image: ghcr\.io\/kangentic\/analytics:[^@\s]+@sha256:a{64}$/m);
  });

  it('exits 0 with this checkout\'s source hash', () => {
    const result = runTool('source-hash');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout.trim(), /^[0-9a-f]{12}$/);
  });
});
