#!/usr/bin/env node
/**
 * Names the Umami image this fork runs, and checks that kangentic/compose.yml pins the one built
 * from the Umami source the commit carries.
 *
 * The image is ghcr.io/kangentic/analytics:<Umami version>-<source hash>. The source hash is a
 * sha256 over `git ls-tree -r HEAD` with the fork's own paths left out (the same paths
 * .dockerignore keeps out of the build), so it names the Umami source and nothing else:
 *   - a commit that changes only our own paths keeps its parent's hash. That is how a commit pins
 *     the digest of the image built from the commit before it, since no commit can carry the
 *     digest of an image built from itself;
 *   - a rebase, or the rebase merge that lands a pull request, gives the same source new commit
 *     ids and keeps the hash.
 * kangentic-checks.yml ("Umami image") builds and pushes each hash's image once, never again, and
 * fails until compose.yml pins it. kangentic-deploy.yml refuses to deploy a commit whose pin was
 * built from other source. kangentic/README.md, "Our image", has the whole flow.
 *
 * Usage: node kangentic/tooling/umami-image.mjs <command>
 *   expected          the image (repository and tag) this commit's Umami source runs
 *   source-hash       the source hash alone
 *   pinned            the image compose.yml pins for the umami service
 *   verify <digest>   exit 1, printing the line to pin, unless the pin is the expected image at
 *                     <digest> (sha256:<64 hex>)
 *   check-tag         exit 1 unless the pin's tag is the expected one, whatever its digest
 *   label <image>     exit 1 unless the local Docker image's kangentic.analytics.umami-source
 *                     label is this commit's source hash
 * Every command reads the checkout this script lives in, at HEAD. Exit 2 is a usage or git error.
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isEntrypoint } from './lib/is-entrypoint.mjs';

const CHECKOUT_ROOT = path.join(import.meta.dirname, '..', '..');
const COMPOSE_FILE = path.join(CHECKOUT_ROOT, 'kangentic', 'compose.yml');

export const IMAGE_REPOSITORY = 'ghcr.io/kangentic/analytics';
export const SOURCE_LABEL = 'kangentic.analytics.umami-source';

// The paths left out of the hash: the fork's own, plus all of .github/. Upstream's files there
// (its disabled workflows and issue templates) are left out with ours on purpose: the build never
// reads them, and .dockerignore's Kangentic lines drop the whole directory. Those lines must name
// this same set (kangentic/test/umamiImage.test.mjs holds them equal). The hash still covers
// files upstream's own .dockerignore lines drop, which only makes it move more often than needed.
const OWN_DIRECTORIES = ['kangentic/', '.claude/', '.github/'];
const OWN_FILES = ['CLAUDE.md', 'kangentic.json', '.mcp.json'];

class UsageError extends Error {}

export function isOwnPath(filePath) {
  return OWN_FILES.includes(filePath) || OWN_DIRECTORIES.some((directory) => filePath.startsWith(directory));
}

// A command that could not start (no git or docker on the PATH) has no stderr, only an error.
function failureDetail(result) {
  return (result.error?.message ?? result.stderr).trim();
}

function git(args, cwd) {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new UsageError(`git ${args.join(' ')} failed: ${failureDetail(result)}`);
  return result.stdout;
}

/** The first 12 hex characters of a sha256 over every tracked Umami file's mode, id and path. */
export function umamiSourceHash({ ref = 'HEAD', cwd = CHECKOUT_ROOT } = {}) {
  const entries = git(['ls-tree', '-r', '--full-tree', '-z', ref], cwd)
    .split('\0')
    .filter((entry) => entry !== '')
    .filter((entry) => !isOwnPath(entry.slice(entry.indexOf('\t') + 1)));
  return crypto.createHash('sha256').update(entries.join('\n')).digest('hex').slice(0, 12);
}

/** The Umami version the root package.json declares at `ref`. */
export function umamiVersion({ ref = 'HEAD', cwd = CHECKOUT_ROOT } = {}) {
  const version = JSON.parse(git(['show', `${ref}:package.json`], cwd)).version;
  if (!version) throw new UsageError(`package.json at ${ref} has no version`);
  return version;
}

export function expectedImage({ ref = 'HEAD', cwd = CHECKOUT_ROOT } = {}) {
  return `${IMAGE_REPOSITORY}:${umamiVersion({ ref, cwd })}-${umamiSourceHash({ ref, cwd })}`;
}

/** The `image:` of the umami service in a compose file's text. */
export function pinnedImage(composeText) {
  const lines = composeText.split(/\r?\n/);
  const serviceStart = lines.findIndex((line) => /^ {2}umami:\s*$/.test(line));
  if (serviceStart === -1) throw new UsageError('compose.yml has no umami service');
  for (const line of lines.slice(serviceStart + 1)) {
    // A comment sits at any indent, so only a key at service depth or above ends the service.
    if (/^\s*#/.test(line)) continue;
    if (/^ {0,2}\S/.test(line)) break;
    const match = line.match(/^ {4}image:\s*(\S+)\s*$/);
    if (match) return match[1];
  }
  throw new UsageError('the umami service in compose.yml has no image');
}

/** Whether `pinned` is `expected` at `digest`, and the line to pin when it is not. */
export function verifyPin({ pinned, expected, digest }) {
  if (!/^sha256:[0-9a-f]{64}$/.test(digest)) throw new UsageError(`not an image digest: ${digest}`);
  const wanted = `${expected}@${digest}`;
  if (pinned === wanted) return { ok: true, message: `kangentic/compose.yml pins ${wanted}` };
  return {
    ok: false,
    message: [
      `kangentic/compose.yml pins ${pinned},`,
      'but the image built from this commit\'s Umami source is the one below.',
      'Pin it as the umami service\'s image in kangentic/compose.yml, in a commit that changes',
      'nothing outside kangentic/ (kangentic/README.md, "Our image"):',
      '',
      `    image: ${wanted}`,
    ].join('\n'),
  };
}

export function checkTag({ pinned, expected }) {
  const pinnedTag = pinned.split('@')[0];
  if (pinnedTag === expected) return { ok: true, message: `kangentic/compose.yml pins ${expected}` };
  return {
    ok: false,
    message: `kangentic/compose.yml pins ${pinnedTag}, but this commit's Umami source runs ${expected}: the pin is stale, so the deploy would run other source (kangentic/README.md, "Our image")`,
  };
}

/** Whether a local image's source label is `sourceHash`; an image with no label reads as (none). */
export function checkLabel({ image, label, sourceHash }) {
  if (label === sourceHash) return { ok: true, message: `${image} was built from this commit's Umami source (${sourceHash})` };
  return { ok: false, message: `${image} carries ${SOURCE_LABEL}=${label || '(none)'}, but this commit's Umami source is ${sourceHash}` };
}

function imageSourceLabel(image) {
  const result = spawnSync('docker', ['image', 'inspect', '--format', `{{ index .Config.Labels "${SOURCE_LABEL}" }}`, image], { encoding: 'utf8' });
  if (result.status !== 0) throw new UsageError(`docker image inspect ${image} failed: ${failureDetail(result)}`);
  return result.stdout.trim();
}

function run(argv) {
  const [command, argument] = argv;
  const readPin = () => pinnedImage(fs.readFileSync(COMPOSE_FILE, 'utf8'));
  switch (command) {
    case 'expected':
      console.log(expectedImage());
      return 0;
    case 'source-hash':
      console.log(umamiSourceHash());
      return 0;
    case 'pinned':
      console.log(readPin());
      return 0;
    case 'verify': {
      if (!argument) throw new UsageError('verify takes the built image\'s digest');
      const result = verifyPin({ pinned: readPin(), expected: expectedImage(), digest: argument });
      (result.ok ? console.log : console.error)(result.message);
      return result.ok ? 0 : 1;
    }
    case 'check-tag': {
      const result = checkTag({ pinned: readPin(), expected: expectedImage() });
      (result.ok ? console.log : console.error)(result.message);
      return result.ok ? 0 : 1;
    }
    case 'label': {
      if (!argument) throw new UsageError('label takes an image');
      const result = checkLabel({ image: argument, label: imageSourceLabel(argument), sourceHash: umamiSourceHash() });
      (result.ok ? console.log : console.error)(result.message);
      return result.ok ? 0 : 1;
    }
    default:
      throw new UsageError(`unknown command ${command ?? '(none)'}; see the header of kangentic/tooling/umami-image.mjs`);
  }
}

if (isEntrypoint(import.meta.url)) {
  try {
    process.exitCode = run(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(error.message);
    process.exitCode = 2;
  }
}
