// Coverage for kangentic/tooling/review-verdict.mjs, the deterministic /code-review verdict.
//
// The verdict used to live in prose ("Needs revision" whenever anything was skipped), which gave
// the same state different labels from pass to pass. These cases pin the contract the skill and
// the board both act on:
//
// 1. The verdict depends on statuses and checks only, never on how many findings there are.
// 2. A non-quick blocked finding, or a failed check, is Blocked on its own and names a step.
// 3. A quick fix never changes the verdict, even when it could not be applied.
// 4. Validation refuses `skipped`, a reasonless refutation, a stepless blocker, a decision on a
//    quick finding, and the retired follow-up keys.
// 5. The closing block is the last thing printed, with no trailing `Next:` line.
// 6. Ledger lines are keyed by file, symbol and mechanism, and carry no line number.
// 7. The three checks are this repo's: `staticChecks`, `umamiLint` (which may be `n/a`) and
//    `scopedTests` (which may be `none`).
//
// The script is driven through its CLI rather than imported: that is exactly how the skill
// invokes it.
//
//   node --test kangentic/test/reviewVerdict.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

const SCRIPT_PATH = path.join(import.meta.dirname, '..', 'tooling', 'review-verdict.mjs');

const temporaryDirectories = [];

after(() => {
  while (temporaryDirectories.length > 0) {
    const directory = temporaryDirectories.pop();
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
  }
});

function newTemporaryDirectory() {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'analytics-review-verdict-'));
  temporaryDirectories.push(directory);
  return directory;
}

/** Runs the script with `scriptArguments`, returning its exit code and both streams. */
function runScript(scriptArguments) {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT_PATH, ...scriptArguments], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { exitCode: 0, stdout, stderr: '' };
  } catch (error) {
    return {
      exitCode: error.status ?? 1,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? '',
    };
  }
}

/** Writes `report` to a temp findings file and runs the script over it. */
function runVerdict(report, extraArguments = []) {
  const findingsPath = path.join(newTemporaryDirectory(), 'findings.json');
  writeFileSync(findingsPath, JSON.stringify(report), 'utf8');
  return runScript([findingsPath, ...extraArguments]);
}

function linesOf(text) {
  return text.trimEnd().split('\n');
}

const PASSING_CHECKS = Object.freeze({ staticChecks: 'pass', umamiLint: 'pass', scopedTests: 'pass' });

function finding(overrides = {}) {
  return {
    id: 1,
    severity: 'high',
    category: 'Correctness',
    location: 'kangentic/scripts/setup.mjs:42',
    file: 'kangentic/scripts/setup.mjs',
    symbol: 'convergeGoals',
    mechanism: 'a renamed goal is created a second time',
    status: 'fixed',
    ...overrides,
  };
}

describe('review-verdict: the verdict itself', () => {
  it('is Ready with no findings at all', () => {
    const result = runVerdict({ checks: PASSING_CHECKS, findings: [] });

    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes('Verdict: Ready'));
  });

  it('is Ready however many findings were fixed or refuted', () => {
    const many = Array.from({ length: 12 }, (_unused, index) =>
      finding({
        id: index + 1,
        status: index % 2 === 0 ? 'fixed' : 'refuted',
        reason: index % 2 === 0 ? undefined : 'the code does not bear it out',
      }),
    );

    const result = runVerdict({ checks: PASSING_CHECKS, findings: many });

    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes('Verdict: Ready'));
  });

  it('is Blocked on a single non-quick blocked finding, and numbers its step', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [
        finding({
          status: 'blocked',
          reason: 'the fix broke the static checks twice',
          step: 'redesign the goal lookup so a rename is adopted, never doubled',
        }),
      ],
    });

    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes('Verdict: Blocked'));
    assert.ok(
      result.stdout.includes('1. kangentic/scripts/setup.mjs:42: redesign the goal lookup so a rename is adopted, never doubled'),
    );
  });

  it('stays Ready when the only blocked finding is a quick one', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [finding({ quick: true, status: 'blocked', reason: 'the stale comment moved' })],
    });

    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes('Verdict: Ready'));
  });

  it('is Blocked on a failed static check alone, naming the command to run', () => {
    const result = runVerdict({ checks: { ...PASSING_CHECKS, staticChecks: 'fail' }, findings: [] });

    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes('Verdict: Blocked'));
    assert.ok(result.stdout.includes('Static checks:'));
    assert.ok(result.stdout.includes('npm --prefix kangentic run check'));
  });

  it('is Blocked on a failed Umami lint alone, naming the command to run', () => {
    const result = runVerdict({ checks: { ...PASSING_CHECKS, umamiLint: 'fail' }, findings: [] });

    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes('Verdict: Blocked'));
    assert.ok(result.stdout.includes('Umami lint:'));
    assert.ok(result.stdout.includes('`pnpm lint`'));
  });

  it('is Blocked on failed scoped tests alone, naming both test runners', () => {
    const result = runVerdict({ checks: { ...PASSING_CHECKS, scopedTests: 'fail' }, findings: [] });

    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes('Scoped tests:'));
    assert.ok(result.stdout.includes('node:test'));
    assert.ok(result.stdout.includes('vitest'));
  });

  // A branch that changed no Umami source has no lint to run, which is not a failure.
  it('accepts umamiLint: n/a, which is not a failure', () => {
    const result = runVerdict({ checks: { ...PASSING_CHECKS, umamiLint: 'n/a' }, findings: [] });

    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes('Verdict: Ready'));
    assert.ok(result.stdout.includes('umami lint n/a'));
  });

  it('accepts scopedTests: none, which is not a failure', () => {
    const result = runVerdict({ checks: { ...PASSING_CHECKS, scopedTests: 'none' }, findings: [] });

    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes('Verdict: Ready'));
  });

  it('ends on the closing block, with no Next line after it', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [
        finding({
          status: 'blocked',
          reason: 'needs a deploy to measure',
          step: 'run the id swap over a restored production dump',
        }),
      ],
    });

    const lines = linesOf(result.stdout);
    // The verdict is LAST, below its numbered steps. The Code Review column's turn-end
    // automations read the final line, so an inverted order would strand every blocked card.
    assert.equal(lines.at(-2), '1. kangentic/scripts/setup.mjs:42: run the id swap over a restored production dump');
    assert.equal(lines.at(-1), 'Verdict: Blocked');
    assert.ok(!result.stdout.includes('Next:'));
  });

  // The same fact the routing relies on, used the other way round: a step only a person can do
  // puts a line the rows cannot match last, so the card parks in Code Review instead of taking an
  // Executing turn that could not clear it either.
  it('puts a Needs owner line below the verdict, as the final line', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [
        finding({
          status: 'blocked',
          needsOwner: true,
          reason: 'this machine cannot be given the production secret',
          step: 'add the STORAGE_BOX_SSH_KEY secret to the analytics environment',
        }),
      ],
    });

    const lines = linesOf(result.stdout);
    assert.equal(lines.at(-2), 'Verdict: Blocked');
    assert.equal(lines.at(-1), 'Needs owner: add the STORAGE_BOX_SSH_KEY secret to the analytics environment');
  });

  it('joins several owner steps onto the one final line', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [
        finding({ id: 1, status: 'blocked', needsOwner: true, reason: 'no access here', step: 'first owner step' }),
        finding({ id: 2, status: 'blocked', needsOwner: true, reason: 'no access here', step: 'second owner step' }),
      ],
    });

    assert.equal(linesOf(result.stdout).at(-1), 'Needs owner: first owner step; second owner step');
  });

  it('leaves the verdict last when a blocked finding is for the task agent', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [finding({ status: 'blocked', reason: 'the static checks broke twice', step: 'narrow the goal lookup' })],
    });

    assert.equal(linesOf(result.stdout).at(-1), 'Verdict: Blocked');
    assert.ok(!result.stdout.includes('Needs owner:'));
  });
});

describe('review-verdict: validation', () => {
  it('refuses the retired `skipped` status and exits 2', () => {
    const result = runVerdict({ checks: PASSING_CHECKS, findings: [finding({ status: 'skipped' })] });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('status must be one of fixed, refuted, blocked'));
  });

  it('refuses a refuted finding with no reason', () => {
    const result = runVerdict({ checks: PASSING_CHECKS, findings: [finding({ status: 'refuted' })] });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('reason is required for a refuted finding'));
  });

  it('refuses a blocked finding with no step', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [finding({ status: 'blocked', reason: 'cannot run it here' })],
    });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('step is required for a blocked finding'));
  });

  it('refuses a decision on a quick finding, since a choice is not mechanical', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [finding({ quick: true, decision: { chosen: 'the first form', alternative: 'the second form' } })],
    });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('decision is not valid on a quick finding'));
  });

  it('refuses a decision that names no alternative', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [finding({ decision: { chosen: 'the first form' } })],
    });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('decision needs both chosen and alternative'));
  });

  // A review pass files no board task. Both keys were once carried by the relay board this was
  // ported from, and a pass used them, which put a repo-wide item on a To Do card nobody was
  // working while the reviewed card moved on. They are refused even when empty, so a driver on
  // stale instructions fails here instead of filing one, and the message says where the items go
  // so the fix is to convert them.
  it('refuses the retired followUps key, even when it is empty', () => {
    const result = runVerdict({ checks: PASSING_CHECKS, findings: [], followUps: [] });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('followUps is retired'));
    assert.ok(result.stderr.includes('blocked finding with a step for the task agent'));
  });

  it('refuses the retired followUpTask key', () => {
    const result = runVerdict({ checks: PASSING_CHECKS, findings: [], followUpTask: '7' });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('followUpTask is retired'));
    assert.ok(result.stderr.includes('files no board task'));
  });

  it('refuses needsOwner on a finding that is not blocked', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [finding({ status: 'fixed', needsOwner: true })],
    });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('needsOwner is only valid on a blocked finding'));
  });

  // A quick finding never decides the verdict, so it could not park the card either.
  it('refuses needsOwner on a quick finding', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [finding({ status: 'blocked', quick: true, needsOwner: true, reason: 'only a person can do it' })],
    });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('needsOwner is not valid on a quick finding'));
  });

  it('refuses a needsOwner that is not literally true', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [finding({ status: 'blocked', needsOwner: 'yes', reason: 'no access', step: 'ask the owner' })],
    });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('needsOwner must be true, or left out'));
  });

  it('refuses a missing check key', () => {
    const result = runVerdict({ checks: { staticChecks: 'pass', scopedTests: 'pass' }, findings: [] });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('checks.umamiLint must be one of pass, fail, n/a'));
  });

  // The relay's checks do not exist here, so a findings file written from its instructions fails
  // loudly instead of reading as a pass.
  it("refuses the relay's checks in place of this repo's", () => {
    const result = runVerdict({ checks: { typecheck: 'pass', blindness: 'pass', scopedTests: 'pass' }, findings: [] });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('checks.staticChecks must be one of pass, fail'));
  });

  it('refuses n/a for the static checks, which always run', () => {
    const result = runVerdict({ checks: { ...PASSING_CHECKS, staticChecks: 'n/a' }, findings: [] });

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('checks.staticChecks must be one of pass, fail'));
  });
});

describe('review-verdict: the ledger', () => {
  it('keys each line by file, symbol and mechanism, with no line number', () => {
    const result = runVerdict(
      {
        checks: PASSING_CHECKS,
        findings: [
          finding({ status: 'refuted', reason: 'the lookup by event finds it first' }),
          finding({
            id: 2,
            file: 'kangentic/compose.yml',
            symbol: 'umami',
            mechanism: 'memory cap below the measured peak',
            location: 'kangentic/compose.yml:138',
            decision: { chosen: 'a re-measure before any change', alternative: 'raising the cap now' },
          }),
        ],
      },
      ['--ledger'],
    );

    assert.equal(result.exitCode, 0);
    assert.ok(
      result.stdout.includes(
        'Refuted: kangentic/scripts/setup.mjs convergeGoals: a renamed goal is created a second time - the lookup by event finds it first',
      ),
    );
    assert.ok(
      result.stdout.includes(
        'Decisions: kangentic/compose.yml umami: memory cap below the measured peak - chose a re-measure before any change over raising the cap now',
      ),
    );
    // Line numbers drift between passes, so a ledger key must never carry one.
    assert.ok(!result.stdout.includes(':42'));
    assert.ok(!result.stdout.includes(':138'));
  });

  it('collapses a multi-line reason onto one line', () => {
    const result = runVerdict(
      {
        checks: PASSING_CHECKS,
        findings: [finding({ status: 'refuted', reason: 'first part\nsecond part\n  third part' })],
      },
      ['--ledger'],
    );

    assert.equal(result.exitCode, 0);
    assert.equal(linesOf(result.stdout).length, 1);
    assert.ok(result.stdout.includes('first part second part third part'));
  });

  it('prints nothing when there is nothing to record', () => {
    const result = runVerdict({ checks: PASSING_CHECKS, findings: [finding()] }, ['--ledger']);

    assert.equal(result.exitCode, 0);
    assert.equal(result.stdout.trim(), '');
  });
});

describe('review-verdict: the summary counts', () => {
  it('leaves quick findings out of the status counts but names them on their own line', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [
        finding(),
        finding({ id: 2, quick: true }),
        finding({ id: 3, quick: true }),
        finding({ id: 4, status: 'refuted', reason: 'not borne out' }),
      ],
    });

    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes('Fixed: 1 (0 by decision). Refuted: 1. Blocked: 0.'));
    assert.ok(result.stdout.includes('Quick fixes: 2'));
  });

  it('lists the severities in critical, high, medium, low order', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [finding({ severity: 'low' }), finding({ id: 2, severity: 'critical' })],
    });

    assert.ok(result.stdout.includes('Findings: 1 critical, 0 high, 0 medium, 1 low'));
  });

  it('lists the three checks by their labels', () => {
    const result = runVerdict({ checks: { ...PASSING_CHECKS, umamiLint: 'n/a', scopedTests: 'none' }, findings: [] });

    assert.ok(result.stdout.includes('- Checks: static checks pass, umami lint n/a, scoped tests none'));
  });

  it('counts a re-raise and lists each decision with its alternative', () => {
    const result = runVerdict({
      checks: PASSING_CHECKS,
      findings: [
        finding({
          decision: { chosen: 'a re-measure before any change', alternative: 'raising the cap now' },
          reRaise: { of: 'Refuted: kangentic/compose.yml umami: memory cap', newEvidence: 'a replay now hits the cap' },
        }),
      ],
    });

    assert.ok(result.stdout.includes('Re-raised with new evidence: 1'));
    assert.ok(result.stdout.includes('### Decisions made (1)'));
    assert.ok(result.stdout.includes('chose a re-measure before any change. The alternative was raising the cap now.'));
  });
});

describe('review-verdict: the CLI contract', () => {
  it('exits 2 with a usage error when given no findings path', () => {
    const result = runScript([]);

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('usage: node kangentic/tooling/review-verdict.mjs'));
  });

  it('exits 2 when the findings file is not valid JSON', () => {
    const findingsPath = path.join(newTemporaryDirectory(), 'findings.json');
    writeFileSync(findingsPath, '{ not json', 'utf8');

    const result = runScript([findingsPath]);

    assert.equal(result.exitCode, 2);
    assert.ok(result.stderr.includes('could not read'));
  });
});
