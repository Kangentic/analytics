// Holds what this public repository's Actions logs can show.
//
// GitHub prints every step's `env:` block, and every expression a `run:` script interpolates, into
// the run's log, and masks only secrets. This repository is public, so its logs are too: a value
// read through `vars.` is there for anyone to read, and stays readable in every copy anyone took
// before the log was deleted. The deploy once read the Storage Box's user and host that way
// (kangentic/CHANGELOG.md, the Security entry that moved them to secrets).
//
// 1. Every variable a kangentic-* workflow reads, as `vars.NAME` or `vars['NAME']`, is on
//    PUBLIC_VARIABLES, with the reason its value is already public, and no workflow reads the
//    whole `vars` context (`toJSON(vars)`). Anything else that a workflow reads is a secret.
// 2. Every `secrets.NAME` and `vars.NAME` those workflows read is in kangentic/README.md's
//    "Secrets and variables" table, or its "Repository variables" line, with the same kind, so the
//    runbook and GitHub cannot disagree about what is masked (.claude/rules/docs-stay-in-sync.md).
// 3. No kangentic-* workflow and no script under kangentic/deploy/ traces its commands (`set -x`,
//    `bash -x`, `ssh -v`, an ssh LogLevel of VERBOSE or DEBUG): a trace prints every expanded
//    value, and only secrets are masked. A command is read with its `\` continuation lines joined,
//    so a flag on a line of its own still counts.
// 4. deploy.sh, whose output streams back into the deploy's log, writes the services' own logs only
//    to a file on the box, under `umask 077` so that only the analytics user can read it.
// 5. The deploy refuses to run without the Storage Box pair, before it writes anything to the box.
//    The nightly backup reads the pair from the .env the deploy overwrites, and nothing alarms when
//    that backup fails, so a deploy with an empty pair would stop every backup silently.
//
//   node --test kangentic/test/workflowExposure.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const REPOSITORY_ROOT = path.join(import.meta.dirname, '..', '..');
const WORKFLOWS_DIRECTORY = path.join(REPOSITORY_ROOT, '.github', 'workflows');
const DEPLOY_DIRECTORY = path.join(REPOSITORY_ROOT, 'kangentic', 'deploy');
const README_PATH = path.join(REPOSITORY_ROOT, 'kangentic', 'README.md');

/** The only names a workflow may read as a variable, each with why its value is already public. */
const PUBLIC_VARIABLES = new Map([
  ['DEPLOY_SSH_USER', '`analytics`, fixed in kangentic/deploy/install-box.sh and named in the README'],
  ['DEPLOY_SSH_PORT', "22, sshd's default, named in the README"],
  ['ANALYTICS_MONITOR_ENABLED', 'an on/off switch for the heartbeat'],
  ['ANALYTICS_PUBLIC_HOSTNAME', 'the public hostname, analytics.kangentic.com by default'],
]);

/** Provided by GitHub to every run, never set by hand, so never in the README's table. */
const BUILT_IN_SECRETS = new Set(['GITHUB_TOKEN']);

/** The name a read of the whole `vars` context comes back with, which no allowlist can hold. */
const WHOLE_CONTEXT = '*';

/** Every value the deploy must refuse to run without. The last two are the Storage Box pair. */
const REQUIRED_DEPLOY_VALUES = ['DEPLOY_SSH_USER', 'DB_PASSWORD', 'APP_SECRET', 'STORAGE_BOX_USER', 'STORAGE_BOX_HOST'];

function readRepositoryFile(absolutePath) {
  return readFileSync(absolutePath, 'utf8');
}

const workflowFiles = readdirSync(WORKFLOWS_DIRECTORY)
  .filter((fileName) => /^kangentic-.*\.ya?ml$/.test(fileName))
  .sort()
  .map((fileName) => ({ name: `.github/workflows/${fileName}`, text: readRepositoryFile(path.join(WORKFLOWS_DIRECTORY, fileName)) }));

const deployScripts = readdirSync(DEPLOY_DIRECTORY)
  .filter((fileName) => fileName.endsWith('.sh'))
  .sort()
  .map((fileName) => ({ name: `kangentic/deploy/${fileName}`, text: readRepositoryFile(path.join(DEPLOY_DIRECTORY, fileName)) }));

/**
 * Every secret and variable a workflow's text reads, as `{ kind, name, line }`: `secrets.NAME`,
 * `vars.NAME`, and the bracket forms `secrets['NAME']` and `vars['NAME']`. A read of the whole
 * `vars` context outside a comment, such as `toJSON(vars)`, prints every variable at once and
 * comes back with the name WHOLE_CONTEXT.
 */
function contextReferencesIn(workflowText) {
  const references = [];
  workflowText.split('\n').forEach((lineText, lineIndex) => {
    const isComment = /^\s*#/.test(lineText);
    for (const match of lineText.matchAll(/\b(secrets|vars)\b(?:\.([A-Za-z_][A-Za-z0-9_]*)|\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\])?/g)) {
      const kind = match[1] === 'secrets' ? 'secret' : 'variable';
      const name = match[2] ?? match[3];
      if (name) {
        references.push({ kind, name, line: lineIndex + 1 });
      } else if (kind === 'variable' && !isComment) {
        references.push({ kind, name: WHOLE_CONTEXT, line: lineIndex + 1 });
      }
    }
  });
  return references;
}

/**
 * The README's "Secrets and variables" section as a Map of name to kind: every table row
 * (`| \`NAME\` | secret | ... |`) and every name on its "Repository variables" paragraph.
 */
function documentedKindsIn(readmeText) {
  const headingIndex = readmeText.indexOf('### Secrets and variables');
  assert.notEqual(headingIndex, -1, 'kangentic/README.md has no "### Secrets and variables" section');
  // The section runs from the line after its heading to the next heading of any level.
  const bodyStart = readmeText.indexOf('\n', headingIndex) + 1;
  const body = readmeText.slice(bodyStart);
  const nextHeading = body.search(/^#{1,6} /m);
  const section = nextHeading === -1 ? body : body.slice(0, nextHeading);

  const kinds = new Map();
  for (const match of section.matchAll(/^\|\s*`([A-Z0-9_]+)`\s*\|\s*(secret|variable)\s*\|/gm)) {
    kinds.set(match[1], match[2]);
  }
  // The paragraph runs to the next blank line, so a name wrapped onto its second line still counts.
  // A name the table already gives a kind keeps it.
  const paragraphStart = section.search(/^Repository variables:/m);
  if (paragraphStart !== -1) {
    const fromParagraph = section.slice(paragraphStart);
    const blankLine = fromParagraph.search(/\n[ \t]*\n/);
    const paragraph = blankLine === -1 ? fromParagraph : fromParagraph.slice(0, blankLine);
    for (const match of paragraph.matchAll(/`([A-Z][A-Z0-9_]+)`/g)) {
      if (!kinds.has(match[1])) kinds.set(match[1], 'variable');
    }
  }
  return kinds;
}

/**
 * A script's commands as `{ line, text }`, where `line` is the command's first line: whole-line
 * comments dropped, and a line ending in `\` joined to the next, so a flag on a continuation line
 * is read with the command it belongs to.
 */
function logicalLinesIn(scriptText) {
  const logicalLines = [];
  let pending = null;
  scriptText.split('\n').forEach((lineText, lineIndex) => {
    if (/^\s*#/.test(lineText)) return;
    const continues = /\\\s*$/.test(lineText);
    const content = lineText.replace(/\\\s*$/, '');
    if (pending) {
      pending.text += ` ${content.trim()}`;
    } else {
      pending = { line: lineIndex + 1, text: content };
    }
    if (!continues) {
      logicalLines.push(pending);
      pending = null;
    }
  });
  if (pending) logicalLines.push(pending);
  return logicalLines;
}

/** ssh's flags that take no value, so a cluster of them (`-Tv`) can carry the verbose flag. */
const SSH_FLAGS_WITHOUT_VALUE = '46AaCfGgKkMNnqsTtVvXxYy';
const SSH_VERBOSE_FLAG = new RegExp(`(?:^|\\s)-[${SSH_FLAGS_WITHOUT_VALUE}]*v[${SSH_FLAGS_WITHOUT_VALUE}]*(?=\\s|$)`);

/** Each way a command can print its own expanded values into the log. */
const COMMAND_TRACES = [
  // `set -x`, `set -euxo pipefail`, `set -e -x`, `set -o xtrace`. Never `set +x`, which turns it off.
  (commandText) => /\bset\b[^;&|#]*\s-(?:[A-Za-z]*x|o\s+xtrace\b)/.test(commandText),
  // `bash -x script`, `sh -ex`, a step's `shell: bash -x {0}`. The boundary before it keeps
  // `ssh -x`, which only turns X11 forwarding off, out of this.
  (commandText) => /(?:^|[\s;|&(])(?:ba)?sh\s+-[A-Za-z]*x/.test(commandText),
  // `ssh -v`, `ssh -i key -vvv host`, or `-v` on a continuation line of an ssh call. A value such
  // as `-p "$PORT"` never matches, since only the flags that take no value may share the cluster.
  (commandText) => /(?:^|[\s;|&(])ssh\s/.test(commandText) && SSH_VERBOSE_FLAG.test(commandText),
  (commandText) => /\bLogLevel\s*=?\s*(?:VERBOSE|DEBUG)/i.test(commandText),
];

/** The commands in a script that trace themselves. */
function commandTracesIn(scriptText) {
  return logicalLinesIn(scriptText).filter(({ text }) => COMMAND_TRACES.some((traces) => traces(text)));
}

/**
 * The commands in a script that send a service's own log anywhere but the box: every `compose` or
 * `docker` call that reaches `logs`, whatever flags sit between, unless it both redirects into
 * "$deploy_failure_log" and runs under `umask 077`, which keeps that file readable by its owner only.
 */
function serviceLogLeaksIn(scriptText) {
  return logicalLinesIn(scriptText).filter(
    ({ text }) =>
      /\b(?:compose|docker)\b.*\slogs\b/.test(text) &&
      !(/>\s*"\$deploy_failure_log"/.test(text) && /\(\s*umask 077\s*;/.test(text)),
  );
}

describe('workflow exposure: the readers this file relies on', () => {
  it('finds secrets and variables wherever an expression names them', () => {
    const sample = [
      'env:',
      '  HOST: ${{ vars.SOME_HOST }}',
      "  KEY: ${{ secrets.SOME_KEY || '' }}",
      "if: vars.SWITCH == 'true'",
      "  BRACKETED: ${{ vars['OTHER_HOST'] }}",
      '  EVERYTHING: ${{ toJSON(vars) }}',
      '# the vars and secrets a comment talks about',
    ].join('\n');
    assert.deepEqual(contextReferencesIn(sample), [
      { kind: 'variable', name: 'SOME_HOST', line: 2 },
      { kind: 'secret', name: 'SOME_KEY', line: 3 },
      { kind: 'variable', name: 'SWITCH', line: 4 },
      { kind: 'variable', name: 'OTHER_HOST', line: 5 },
      { kind: 'variable', name: WHOLE_CONTEXT, line: 6 },
    ]);
  });

  it('reads the table rows and the repository variables line, and nothing after the section', () => {
    const sample = [
      '### Secrets and variables (GitHub environment `analytics`)',
      '',
      '| Name | Kind | What |',
      '|---|---|---|',
      '| `ONE_SECRET` | secret | a secret |',
      '| `ONE_VARIABLE` | variable | public by design |',
      '| `BOTH_PLACES` | secret | named in the paragraph below too |',
      '',
      'Repository variables: `SWITCH` (an on/off), `BOTH_PLACES` and, optionally,',
      '`OTHER_NAME`.',
      '',
      '## Deploy',
      '',
      '| `LATER_ROW` | secret | not in this section |',
    ].join('\n');
    assert.deepEqual(
      [...documentedKindsIn(sample)].sort(),
      [['BOTH_PLACES', 'secret'], ['ONE_SECRET', 'secret'], ['ONE_VARIABLE', 'variable'], ['OTHER_NAME', 'variable'], ['SWITCH', 'variable']],
    );
  });

  it('reads a trace on any line of a command, and never a flag that prints nothing', () => {
    const traced = [
      'set -x',
      'set -euxo pipefail',
      'set -e -o xtrace',
      'bash -x deploy.sh',
      'shell: bash -ex {0}',
      'ssh -vvv host',
      'ssh -i "$HOME/.ssh/key" -v host',
      'ssh -Tv host',
      'ssh -i "$HOME/.ssh/key" \\\n  -p 22 \\\n  -vvv \\\n  host deploy',
      'ssh -o LogLevel=DEBUG3 host',
    ];
    for (const sample of traced) {
      assert.equal(commandTracesIn(sample).length, 1, `not read as a trace: ${sample}`);
    }
    const untraced = [
      'set -euo pipefail',
      'set +x',
      'set -- $SSH_ORIGINAL_COMMAND',
      '# set -x',
      'bash -n "$script"',
      'ssh -x host',
      'ssh -i "$HOME/.ssh/key" -o StrictHostKeyChecking=yes -p "${DEPLOY_SSH_PORT:-22}" host',
      'docker run -v /data:/data image',
    ];
    for (const sample of untraced) {
      assert.deepEqual(commandTracesIn(sample), [], `read as a trace: ${sample}`);
    }
  });

  it("reads a service log call whatever flags it carries, and passes only the box's own file", () => {
    const leaks = [
      'compose logs --tail 40 db umami >&2',
      'compose --profile jobs logs db',
      'docker compose -f compose.yml logs db',
      'docker logs "$container_id"',
      'compose logs db > "$deploy_failure_log"',
    ];
    for (const sample of leaks) {
      assert.equal(serviceLogLeaksIn(sample).length, 1, `not read as a leak: ${sample}`);
    }
    const kept = [
      '(umask 077; compose logs --no-color --tail 200 "${services[@]}" > "$deploy_failure_log" 2>&1) || true',
      '(umask 077; compose logs --no-color db \\\n  > "$deploy_failure_log" 2>&1) || true',
      'compose_jobs jobs psql -c "SELECT 1"',
      "log \"the services' logs are on the box\"",
      '# compose logs db',
    ];
    for (const sample of kept) {
      assert.deepEqual(serviceLogLeaksIn(sample), [], `read as a leak: ${sample}`);
    }
  });
});

describe('workflow exposure: what a public log can show', () => {
  it('finds the kangentic-* workflows, the deploy among them', () => {
    assert.ok(workflowFiles.some((workflow) => workflow.name.endsWith('kangentic-deploy.yml')));
  });

  it('reads a variable only when its value is already public, since variables print unmasked', () => {
    const unlisted = [];
    for (const workflow of workflowFiles) {
      for (const reference of contextReferencesIn(workflow.text)) {
        if (reference.kind === 'variable' && !PUBLIC_VARIABLES.has(reference.name)) {
          unlisted.push(`${workflow.name}:${reference.line} vars.${reference.name}`);
        }
      }
    }
    assert.deepEqual(
      unlisted,
      [],
      'a variable prints in plain text in this public repository\'s run logs; make it a secret, or add it to PUBLIC_VARIABLES with the reason its value is already public',
    );
  });

  it('documents every secret and variable in the README with the kind the workflow reads it as', () => {
    const documented = documentedKindsIn(readRepositoryFile(README_PATH));
    const mismatches = [];
    for (const workflow of workflowFiles) {
      for (const reference of contextReferencesIn(workflow.text)) {
        if (reference.kind === 'secret' && BUILT_IN_SECRETS.has(reference.name)) continue;
        // A read of the whole context names nothing to document; the allowlist check above fails it.
        if (reference.name === WHOLE_CONTEXT) continue;
        const documentedKind = documented.get(reference.name);
        if (documentedKind !== reference.kind) {
          mismatches.push(`${workflow.name}:${reference.line} reads ${reference.name} as a ${reference.kind}; the README says ${documentedKind ?? 'nothing'}`);
        }
      }
    }
    assert.deepEqual(mismatches, []);
  });

  it('traces no commands in a workflow or a deploy script, since a trace prints every value', () => {
    const traces = [];
    for (const file of [...workflowFiles, ...deployScripts]) {
      for (const command of commandTracesIn(file.text)) {
        traces.push(`${file.name}:${command.line} ${command.text.trim()}`);
      }
    }
    assert.deepEqual(traces, []);
  });

  it("keeps the services' own logs out of the deploy's log, in a file only its owner reads", () => {
    const deployScript = deployScripts.find((script) => script.name === 'kangentic/deploy/deploy.sh');
    assert.ok(deployScript, 'kangentic/deploy/deploy.sh is missing');
    const leaks = serviceLogLeaksIn(deployScript.text).map((command) => `kangentic/deploy/deploy.sh:${command.line} ${command.text.trim()}`);
    assert.deepEqual(leaks, []);
    assert.match(deployScript.text, /^deploy_failure_log="\$ANALYTICS_STATE_DIR\/deploy-failure\.log"$/m);
  });

  it('refuses to deploy without the Storage Box pair, before it writes anything to the box', () => {
    const deployWorkflow = workflowFiles.find((workflow) => workflow.name.endsWith('kangentic-deploy.yml'));
    const lines = deployWorkflow.text.split('\n');
    const loopIndex = lines.findIndex((lineText) => /^\s*for required in [A-Z0-9_ ]+; do\s*$/.test(lineText));
    assert.notEqual(loopIndex, -1, 'kangentic-deploy.yml has no `for required in ...; do` check');
    const requiredNames = lines[loopIndex].trim().replace(/^for required in /, '').replace(/;\s*do$/, '').split(/\s+/);
    assert.deepEqual(
      REQUIRED_DEPLOY_VALUES.filter((name) => !requiredNames.includes(name)),
      [],
      "an empty value the deploy does not refuse overwrites the box's .env with it",
    );
    const firstWriteIndex = lines.findIndex((lineText) => /\bwrite-secret\b/.test(lineText));
    assert.ok(firstWriteIndex > loopIndex, 'the deploy checks its required values only after it writes to the box');
  });
});
