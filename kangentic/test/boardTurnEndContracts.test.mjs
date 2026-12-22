// Pins the final-line contracts between this repo's own board (`kangentic.json`) and the script
// and skills that print the lines its "On agent turn end" rows read.
//
// A Text match row moves a card only when the whole last line of the agent's final message
// matches it. A row whose match names `from: "user"` reads the owner's own messages in the turn
// instead, which is what makes its column a person's gate. When a row and its producer drift apart
// (a reworded skill, a renamed row, the verdict printed above its steps again) nothing errors
// anywhere: the card just waits in its column forever, which is the failure this file exists to
// catch. Each row is therefore held to the thing that prints its line:
//
// 0. Design: the Design contract, its own On task enter message, asks for exactly the Shelved
//    line, and Shelved is the column's only Move to column row on the agent's line. On to Planning
//    reads the owner's message instead, so Design stays a person's gate: the owner's "signed off"
//    or their drag moves the card on, never the agent. The contract is also held to who draws (the
//    task's Design agent, on a canvas kept in the project) and to where this repo's real page is
//    (the task's Browser pane, on /preview or analytics.kangentic.com).
// 1. Code Review: `kangentic/tooling/review-verdict.mjs`'s closing block ENDS on exactly the
//    "Back for revisions" and "On to Testing" lines. Exact equality is stricter than the board's
//    own matcher on purpose: the script is deterministic, so a lenient matcher is never what
//    makes this pass. The Blocked case also pins the verdict BELOW its numbered steps, which is
//    the ordering bug this chain was built on top of.
// 2. Testing: `/pull-request` prints the "On to Merge" line in its success step and names the row
//    that reads it, and its escalation line does not match that row.
// 3. Executing: the "Apply findings" message asks for exactly the "On to Code Review" line.
// 4. Merge: `/merge-pull-request` prints the "On to Release" line in its report step and the
//    "Back to Testing" line in its re-verify step. Back to Testing returns a red-CI stop a limited
//    number of times, and Testing's "On to Merge" allows one more run than that, so every round
//    trip the board allows can come back to Merge.
// 5. Release: `/release` prints the "Finish" line in its report step. This is the one line printed
//    after production is already serving the change, so the skill gates it on the deploy having
//    actually landed. Every tag lookup in it matches `kangentic-v*`, since the fork may carry
//    upstream Umami's own `v*` tags. It also asks the owner nothing, anywhere, and is given no
//    tool to ask with: a question in an unattended column holds the card as surely as a drifted
//    line. The version and the board layout are rules it applies instead, and the layout apply is
//    fenced to the previous release's layout so it cannot erase an edit made in Umami's editor.
// 6. Row shape: every Text match row on the board is one this file pins, a Text match sits only on
//    a turn-end row, no agent-line row's line matches another agent-line row in the same column,
//    and every `move_to_column` target is a column that exists. Rows reading different sources
//    cannot collide, since they are matched against different text.
// 7. Fork safety: every `gh` call in a skill that names PRs, runs, releases, workflows or secrets
//    passes `--repo Kangentic/analytics`, because a fork's default repository can be the parent.
// 8. Text: no U+2014 in what this fork authors (`.claude/`, `CLAUDE.md`, `kangentic/`).
//
// A skill pin reads only the step that PRINTS the line, because each skill also quotes it in its
// "Outcome line" section, where a quote alone would pass with the printing step gone.
//
//   node --test kangentic/test/boardTurnEndContracts.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

const REPOSITORY_ROOT = path.join(import.meta.dirname, '..', '..');
const SCRIPT_PATH = path.join(REPOSITORY_ROOT, 'kangentic', 'tooling', 'review-verdict.mjs');
const SKILLS_DIRECTORY = path.join(REPOSITORY_ROOT, '.claude', 'skills');
const FORK_REPOSITORY_FLAG = '--repo Kangentic/analytics';

const temporaryDirectories = [];

after(() => {
  while (temporaryDirectories.length > 0) {
    const directory = temporaryDirectories.pop();
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
  }
});

function readRepositoryFile(relativePath) {
  return readFileSync(path.join(REPOSITORY_ROOT, relativePath), 'utf8');
}

const board = JSON.parse(readRepositoryFile('kangentic.json'));

function columnNamed(columnName) {
  const column = board.columns.find((candidate) => candidate.name === columnName);
  if (!column) throw new Error(`kangentic.json has no "${columnName}" column`);
  return column;
}

function turnEndRow(columnName, rowName) {
  const row = columnNamed(columnName).automations?.onTurnEnd?.find((candidate) => candidate.name === rowName);
  if (!row) throw new Error(`kangentic.json's ${columnName} column has no "${rowName}" turn-end row`);
  return row;
}

/** A row's Text match in its long form (`{ from, patterns }`), or undefined in the short one. */
function sourcedTextMatchOf(row) {
  const text = row.condition?.text;
  if (text === null || typeof text !== 'object' || Array.isArray(text) || !('from' in text)) return undefined;
  return text;
}

/** A row's Text match patterns, joined the way they are stored, or undefined when it has none. */
function textMatchOf(row) {
  const text = row.condition?.text;
  if (text === undefined) return undefined;
  const patterns = sourcedTextMatchOf(row)?.patterns ?? text;
  if (typeof patterns === 'string') return patterns;
  return Array.isArray(patterns) ? patterns.join('\n') : undefined;
}

/** Whose message a row's Text match reads: the long form's `from`, else the agent's line. */
function textMatchSourceOf(row) {
  return sourcedTextMatchOf(row)?.from ?? 'agent';
}

/** The one line a contract row's agent has to end on. */
function finalLineOf(columnName, rowName) {
  const finalLine = textMatchOf(turnEndRow(columnName, rowName));
  if (finalLine === undefined) throw new Error(`the ${columnName} "${rowName}" row has no Text match`);
  if (finalLine.includes('\n')) {
    throw new Error(`the ${columnName} "${rowName}" row has several patterns; a contract pins one line`);
  }
  return finalLine;
}

/** A boolean with a message, so a failure names the missing text instead of printing a whole skill. */
function expectTextIn(source, sourceName, expectedText) {
  assert.ok(source.includes(expectedText), `${sourceName} does not contain ${expectedText}`);
}

/**
 * The text from a `## ` heading up to the next one. The search for the end keeps the trailing
 * space, so a `### ` subheading inside the step does not end it.
 */
function sectionOf(source, sourceName, heading) {
  const start = source.indexOf(`\n${heading}`);
  if (start === -1) throw new Error(`${sourceName} has no "${heading}" heading`);
  const end = source.indexOf('\n## ', start + 1);
  return source.slice(start, end === -1 ? undefined : end);
}

/** Runs the verdict script over `report` the way the skill does, and returns its stdout. */
function runVerdict(report) {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'analytics-board-contracts-'));
  temporaryDirectories.push(directory);
  const findingsPath = path.join(directory, 'findings.json');
  writeFileSync(findingsPath, JSON.stringify(report), 'utf8');
  return execFileSync(process.execPath, [SCRIPT_PATH, findingsPath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function lastLineOf(text) {
  const lines = text.trimEnd().split('\n');
  return lines[lines.length - 1] ?? '';
}

/**
 * The board's Text match semantics, mirrored here because this repo does not ship the matcher and
 * must not import the desktop app's: case, punctuation (markdown marks included), invisible
 * characters and runs of spaces all read as one space, `*` stands for any text, a pattern has to
 * cover the whole line, and a pattern starting with `!` rules a line out. A `!` match wins inside
 * one text, so "not signed off" is ruled out by `!*not signed off*` even though it also matches
 * `*signed off*`.
 *
 * It is a reading of the documented rules, not the engine, so what it proves is that a pattern set
 * says what it looks like. It leaves out the emoji variation selectors the engine also drops, which
 * no phrase here carries.
 */
const MATCH_SEPARATORS = /[\s\p{P}\p{S}\p{C}\p{Me}]+/gu;

/** Lower case, with each run of what the comparison drops read as one space. Ends untouched. */
function spacedForMatch(text) {
  return text.toLowerCase().replace(MATCH_SEPARATORS, ' ');
}

function normalizeForMatch(text) {
  return spacedForMatch(text).trim();
}

/**
 * Whether one pattern covers a whole normalized line. A space beside a wildcard is kept, as a glob
 * keeps it, so only the first part's start and the last part's end are trimmed.
 */
function patternCoversLine(pattern, normalizedLine) {
  const parts = pattern.split('*').map(spacedForMatch);
  const head = (parts[0] ?? '').trimStart();
  if (parts.length === 1) return normalizedLine === head;
  const tail = (parts[parts.length - 1] ?? '').trimEnd();
  const lastPlaceAMiddleMayEnd = normalizedLine.length - tail.length;
  if (lastPlaceAMiddleMayEnd < head.length) return false;
  if (!normalizedLine.startsWith(head) || !normalizedLine.endsWith(tail)) return false;
  let cursor = head.length;
  for (const middle of parts.slice(1, -1)) {
    const foundAt = normalizedLine.indexOf(middle, cursor);
    if (foundAt === -1 || foundAt + middle.length > lastPlaceAMiddleMayEnd) return false;
    cursor = foundAt + middle.length;
  }
  return true;
}

/** Whether a Text match's stored patterns run their row for one line or one message. */
function textMatchMet(storedPatterns, text) {
  const patterns = storedPatterns
    .split('\n')
    .map((pattern) => pattern.trim())
    .filter((pattern) => pattern !== '');
  const negated = patterns.filter((pattern) => pattern.startsWith('!')).map((pattern) => pattern.slice(1).trim());
  const plain = patterns.filter((pattern) => !pattern.startsWith('!'));
  const normalizedText = normalizeForMatch(text);
  if (negated.some((pattern) => patternCoversLine(pattern, normalizedText))) return false;
  return plain.length > 0 ? plain.some((pattern) => patternCoversLine(pattern, normalizedText)) : negated.length > 0;
}

/**
 * Every code span a skill holds, flattened to one line each: each line of a fenced block, and each
 * inline span (which may wrap across lines in the markdown). What is left over is the prose.
 */
function codeSpansAndProseOf(source) {
  const spans = [];
  const withoutFences = source.replace(/```[^\n]*\n([\s\S]*?)```/g, (_whole, body) => {
    for (const line of body.split('\n')) if (line.trim() !== '') spans.push(line.trim());
    return '\n';
  });
  const prose = withoutFences.replace(/`([^`]+)`/g, (_whole, span) => {
    spans.push(span.replace(/\s+/g, ' ').trim());
    return ' ';
  });
  return { spans, prose };
}

/** Every SKILL.md under `.claude/skills/`, as a path relative to the repository root. */
function skillPaths() {
  return readdirSync(SKILLS_DIRECTORY)
    .map((skillName) => path.posix.join('.claude', 'skills', skillName, 'SKILL.md'))
    .filter((relativePath) => existsSync(path.join(REPOSITORY_ROOT, relativePath)));
}

const GH_REPOSITORY_SUBCOMMAND = /\bgh\s+(pr|run|release|workflow|secret)\b/;

/** Each `gh pr|run|release|workflow|secret` call in a skill that does not name the fork. */
function unpinnedGhCallsOf(source) {
  const { spans, prose } = codeSpansAndProseOf(source);
  const unpinned = spans.filter((span) => GH_REPOSITORY_SUBCOMMAND.test(span) && !span.includes(FORK_REPOSITORY_FLAG));
  // A bare mention in prose reads as an instruction too, and carries no flag at all.
  for (const line of prose.split('\n')) if (GH_REPOSITORY_SUBCOMMAND.test(line)) unpinned.push(line.trim());
  return unpinned;
}

/**
 * Every Text match row this file holds to a producer, as `<column>/<row>`. Each entry has its
 * producer test in a describe below, so add the two together.
 */
const PINNED_ROWS = new Set([
  'Design/Shelved',
  'Design/On to Planning',
  'Executing/On to Code Review',
  'Executing/Apply findings',
  'Code Review/Back for revisions',
  'Code Review/On to Testing',
  'Testing/On to Merge',
  'Merge/Hold for a batch release',
  'Merge/On to Release',
  'Merge/Back to Testing',
  'Release/Finish',
]);

const PASSING_CHECKS = Object.freeze({ staticChecks: 'pass', umamiLint: 'pass', scopedTests: 'pass' });
const READY_REPORT = { checks: PASSING_CHECKS, findings: [] };
// A failed check is a blocker on its own, so no finding is needed to reach Blocked.
const BLOCKED_REPORT = { checks: { ...PASSING_CHECKS, staticChecks: 'fail' }, findings: [] };

/**
 * Pattern readings taken from outside this repo: the first four are the examples the board's own
 * Patterns tip shows, which Kangentic holds to its real matcher, and the last is the one its
 * board-config reference spells out in prose. They are the only outside evidence this file has
 * that the mirror above reads a pattern the way Kangentic does, and they are what stops a later
 * "simplification" of it from quietly matching everything. A `*` that starts or ends a pattern
 * keeps the space beside it, which is why "Ready forever" is not a line that starts with
 * "Ready for".
 */
const DOCUMENTED_MATCHER_EXAMPLES = [
  { patterns: ['Ready for *'], matches: ['Ready for testing', 'Ready for review'], misses: ['Ready forever', 'Done'] },
  { patterns: ['!Ready for review'], matches: ['Still testing', 'Done'], misses: ['Ready for review'] },
  { patterns: ['Ready for *', 'Done'], matches: ['Ready for testing', 'Done'], misses: ['Still testing'] },
  { patterns: ['Ready for *', '!Ready for review'], matches: ['Ready for testing'], misses: ['Ready for review', 'Done'] },
  // Punctuation, markdown marks and runs of spaces are dropped before the comparison.
  { patterns: ['Verdict: Ready'], matches: ['**Verdict: Ready.**', '- verdict   ready'], misses: ['Verdict: Blocked'] },
];

describe('board turn-end contracts: the mirrored Text matcher', () => {
  for (const { patterns, matches, misses } of DOCUMENTED_MATCHER_EXAMPLES) {
    it(`reads ${JSON.stringify(patterns)} as the board documents`, () => {
      const stored = patterns.join('\n');
      for (const line of matches) assert.equal(textMatchMet(stored, line), true, `${line} should match`);
      for (const line of misses) assert.equal(textMatchMet(stored, line), false, `${line} should not match`);
    });
  }
});

describe('board turn-end contracts: Design', () => {
  /** The sign-off hint the contract has the agent print, which no row may read as an outcome. */
  const SIGN_OFF_HINT = 'To sign off, type signed off or move the card to Planning.';

  function designRow(trigger, rowName) {
    const row = columnNamed('Design').automations?.[trigger]?.find((candidate) => candidate.name === rowName);
    if (!row) throw new Error(`kangentic.json's Design column has no "${rowName}" ${trigger} row`);
    return row;
  }

  // The agent can only end on a line it was told about, and nothing else in the repo prints this one.
  it('has the Design contract ask for exactly the Shelved line', () => {
    const contract = designRow('onEnter', 'Design contract').message ?? '';
    expectTextIn(contract, 'the Design contract', `"${finalLineOf('Design', 'Shelved')}"`);
  });

  // Its only Move to column row on the agent's line sends the card back, which is what makes
  // Design a person's gate: nothing the agent writes moves a card forward out of it.
  it('sends a shelved design back to To Do, and moves a card forward on no agent line', () => {
    assert.equal(turnEndRow('Design', 'Shelved').targetColumn, 'To Do');
    const forwardRows = (columnNamed('Design').automations?.onTurnEnd ?? []).filter(
      (row) => row.type === 'move_to_column' && textMatchSourceOf(row) === 'agent',
    );
    assert.deepEqual(
      forwardRows.map((row) => row.name),
      ['Shelved'],
    );
  });

  // The owner's sign-off is the way on: their message, never the agent's, and at most once.
  it("moves the card to Planning on the owner's sign-off message, once", () => {
    const onToPlanning = turnEndRow('Design', 'On to Planning');
    assert.equal(onToPlanning.type, 'move_to_column');
    assert.equal(textMatchSourceOf(onToPlanning), 'user');
    assert.equal(onToPlanning.targetColumn, 'Planning');
    assert.equal(onToPlanning.maxRuns, 1);

    const patterns = textMatchOf(onToPlanning) ?? '';
    assert.equal(textMatchMet(patterns, 'Signed off, ship it'), true, 'a sign-off moves it');
    assert.equal(textMatchMet(patterns, 'The design is approved.'), true, 'an approval moves it');
    assert.equal(textMatchMet(patterns, 'This is not signed off yet'), false, 'a refusal must not move it');
    assert.equal(textMatchMet(patterns, 'The rest look good'), false, 'other feedback must not move it');
    // A sign-off with an exception still has a decision open, so it waits for a plain one.
    assert.equal(
      textMatchMet(patterns, 'all recommendations are signed off except everyone updates together'),
      false,
      'a partial sign-off must not move it',
    );
    // And the owner quoting the hint back is a question about signing off, not a sign-off.
    assert.equal(textMatchMet(patterns, SIGN_OFF_HINT), false, 'the hint quoted back must not move it');
    // So is any message that only mentions it: a sign-off is what the message starts with.
    assert.equal(
      textMatchMet(patterns, 'What happens to the canvas once it is signed off?'),
      false,
      'a question that mentions sign-off must not move it',
    );
  });

  // The contract tells the owner how to sign off and the agent what to do once they have.
  it('has the Design contract name the sign-off and leave the move to the board', () => {
    const contract = designRow('onEnter', 'Design contract').message ?? '';
    expectTextIn(contract, 'the Design contract', SIGN_OFF_HINT);
    expectTextIn(contract, 'the Design contract', 'signed off');
    expectTextIn(contract, 'the Design contract', 'The board moves the card.');
    expectTextIn(contract, 'the Design contract', 'Never move this card yourself.');
  });

  // The agent's own sign-off hint is a line it prints every turn, so it must not read as Shelved.
  it('keeps the sign-off hint line from reading as shelved', () => {
    assert.equal(textMatchMet(finalLineOf('Design', 'Shelved'), SIGN_OFF_HINT), false);
  });

  // The canvas is a file under the gitignored .kangentic/artifacts/, drawn by the task's Design agent
  // and reviewed in the Artifacts view. The task's own agent only briefs it: one that drew too would
  // leave the owner two canvases to review.
  it("has the task's Design agent draw the canvas, never the task's own agent", () => {
    const contract = designRow('onEnter', 'Design contract').message ?? '';
    expectTextIn(contract, 'the Design contract', 'kangentic_send_session_message with agent: "design"');
    expectTextIn(contract, 'the Design contract', 'Draw nothing yourself, save no canvas');
    expectTextIn(contract, 'the Design contract', "the task's Artifacts view");
    assert.ok(!contract.includes('Claude artifact'), 'the canvas is kept in the project, not published to claude.ai');
  });

  // The page a design starts from shows production's data, and a canvas can be published.
  it('keeps production figures off the canvas', () => {
    const contract = designRow('onEnter', 'Design contract').message ?? '';
    expectTextIn(contract, 'the Design contract', 'made-up numbers');
  });

  /**
   * Where this board's contract differs from the desktop board's it was ported from. That board
   * names a `serve` command in kangentic.json, so its Design agent opens on a running build. This
   * one names none: the only way to run this checkout with boards in it is `/preview`, which reads
   * production's backup over ssh and needs Docker, so an agent runs it on purpose and it never
   * starts by itself. The contract therefore has the real page opened before the brief goes out.
   */
  it("points the Design agent at this repo's own real page", () => {
    const contract = designRow('onEnter', 'Design contract').message ?? '';
    expectTextIn(contract, 'the Design contract', "the task's Browser pane");
    expectTextIn(contract, 'the Design contract', 'https://analytics.kangentic.com');
    expectTextIn(contract, 'the Design contract', '/preview');
    assert.equal(board.serve, undefined, 'a serve command would pull production data each time a Design agent starts');
    assert.ok(!contract.toLowerCase().includes('capture spec'), 'the desktop capture tier is not ported here');
    const preview = readRepositoryFile('.claude/skills/preview/SKILL.md');
    expectTextIn(preview, "this repo's /preview", 'kangentic/tooling/preview.mjs');
    assert.ok(!preview.includes('preview-history'), "the relay's /preview, which seeds its /admin history, was not ported");
  });

  // The exit row fires on every move out, and a straight drag to Executing must not enter plan mode.
  it('names the destination in the sign-off message', () => {
    assert.ok((designRow('onExit', 'Signed off').message ?? '').includes('{{toColumn}}'));
  });
});

describe('board turn-end contracts: Code Review', () => {
  const skillPath = '.claude/skills/code-review/SKILL.md';

  it('ends a Ready pass on exactly the On to Testing line', () => {
    assert.equal(lastLineOf(runVerdict(READY_REPORT)), finalLineOf('Code Review', 'On to Testing'));
  });

  it('ends a Blocked pass on exactly the Back for revisions line, below its numbered steps', () => {
    const output = runVerdict(BLOCKED_REPORT).trimEnd().split('\n');
    assert.equal(output[output.length - 1], finalLineOf('Code Review', 'Back for revisions'));
    // The step the verdict is about has to be above it, or the reviewer is told nothing.
    assert.match(output[output.length - 2] ?? '', /^\d+\. /, 'a numbered step directly above the verdict');
  });

  it('sends the review reply back to Executing, since the numbered steps live in it', () => {
    const backForRevisions = turnEndRow('Code Review', 'Back for revisions');
    assert.equal(backForRevisions.targetColumn, 'Executing');
    assert.ok((backForRevisions.message ?? '').includes('{{agentReply}}'));
  });

  it('names the ordering in the skill, since the agent pastes the output by hand', () => {
    expectTextIn(readRepositoryFile(skillPath), skillPath, 'The verdict is below its numbered steps');
  });

  /**
   * The parking case, which is the routing rule used in reverse. A step only a person can do adds
   * a `Needs owner:` line BELOW the verdict, so the final line matches neither row and the card
   * stays in Code Review wearing the report. Compared case-insensitively, the way the rows are,
   * so a step whose own text happened to read like a verdict could not route the card by accident.
   */
  it('ends a needs-owner pass on a line that matches neither Code Review row', () => {
    const output = runVerdict({
      checks: PASSING_CHECKS,
      findings: [
        {
          id: 1,
          severity: 'high',
          category: 'Correctness',
          location: '.github/workflows/kangentic-deploy.yml:1',
          file: '.github/workflows/kangentic-deploy.yml',
          mechanism: 'the backup secret is not set',
          status: 'blocked',
          needsOwner: true,
          reason: 'this machine cannot be given the production secret',
          step: 'add the STORAGE_BOX_SSH_KEY secret to the analytics environment',
        },
      ],
    })
      .trimEnd()
      .split('\n');

    const finalLine = output[output.length - 1] ?? '';
    assert.equal(finalLine, 'Needs owner: add the STORAGE_BOX_SSH_KEY secret to the analytics environment');
    // The verdict is still printed, directly above, so a person reads the same Blocked state.
    assert.equal(output[output.length - 2], finalLineOf('Code Review', 'Back for revisions'));
    for (const rowName of ['On to Testing', 'Back for revisions']) {
      assert.notEqual(
        finalLine.toLowerCase(),
        finalLineOf('Code Review', rowName).toLowerCase(),
        `a needs-owner pass must not match the "${rowName}" row`,
      );
    }
  });

  /**
   * A pass files no board task. The relay skill this was ported from still carried two leftovers
   * of the retired follow-up rule (a coverage hole "is a followUp", and a "Follow-up task" report
   * section), which would tell a driver to produce exactly what the verdict script refuses.
   */
  it('keeps every trace of the retired follow-up task out of the skill', () => {
    const skill = readRepositoryFile(skillPath);
    assert.ok(!skill.includes('### Follow-up task'), `${skillPath} still has a Follow-up task report section`);
    assert.doesNotMatch(skill, /is a `?followUp`?, not a skip/, `${skillPath} still files a coverage hole as a followUp`);
    assert.ok(!skill.includes('kangentic_create_task'), `${skillPath} must hold no board tool`);
    expectTextIn(skill, skillPath, 'A pass files no board task');
  });
});

describe('board turn-end contracts: Executing', () => {
  it('asks the agent for exactly the line On to Code Review matches', () => {
    const applyFindings = turnEndRow('Executing', 'Apply findings').message ?? '';
    expectTextIn(applyFindings, 'the Apply findings message', `"${finalLineOf('Executing', 'On to Code Review')}"`);
  });

  // An agent told only "not as follow-up tasks" once took on the tasks it had just filed and
  // then deleted them. An unfiled finding still ships inside the task.
  it('keeps the findings pass off work already filed as a task', () => {
    const applyFindings = turnEndRow('Executing', 'Apply findings').message ?? '';
    expectTextIn(applyFindings, 'the Apply findings message', 'not as follow-up tasks');
    expectTextIn(applyFindings, 'the Apply findings message', 'never delete or move one');
  });

  /**
   * The parking case for Executing, which Code Review has in its verdict and Design has in its
   * sign-off row. The app's own hold spares a nudge only while the row carries no Condition
   * (`heldForOwner`), so a row that has one has to keep itself off the line. Both halves are
   * load-bearing: the negated Text match is what leaves a `Needs owner:` turn alone, and the
   * message is the only place the agent is told the line exists. Without them the nudge answers
   * an open item itself, and the contract line it asks for then moves the card (task #9).
   */
  it('keeps the Apply findings nudge off a reply that ends on Needs owner, and names the line', () => {
    const nudge = finalLineOf('Executing', 'Apply findings');
    const heldLine = 'Needs owner: sign in to production analytics in the Browser pane';
    assert.equal(textMatchMet(nudge, heldLine), false, 'a Needs owner line must not be nudged');
    assert.equal(textMatchMet(nudge, 'Two findings are left to apply.'), true, 'any other line is nudged');
    // The card stays put only because no forward row reads that line either.
    assert.equal(
      textMatchMet(finalLineOf('Executing', 'On to Code Review'), heldLine),
      false,
      'a needs-owner turn must not move the card to Code Review',
    );
    expectTextIn(
      turnEndRow('Executing', 'Apply findings').message ?? '',
      'the Apply findings message',
      'a line that starts "Needs owner:"',
    );
  });

  /**
   * The nudge asks about "your last message" only, so a plan step the agent believes it finished
   * is never revisited. #9 ended a turn reporting a finished rebase, was nudged, found nothing
   * left in that message, and shipped its card to Code Review with the plan's post-rebase visual
   * check still open.
   */
  it('has the findings pass re-read the plan before it ends on the contract line', () => {
    const applyFindings = turnEndRow('Executing', 'Apply findings').message ?? '';
    expectTextIn(applyFindings, 'the Apply findings message', 're-read the plan');
  });
});

describe('board turn-end contracts: Testing', () => {
  const skillPath = '.claude/skills/pull-request/SKILL.md';

  it('has /pull-request print the On to Merge line in its report step and name the row', () => {
    const skill = readRepositoryFile(skillPath);
    const reportStep = sectionOf(skill, skillPath, '## Step 7 - Report');
    expectTextIn(reportStep, `${skillPath} Step 7`, `\`${finalLineOf('Testing', 'On to Merge')}\``);
    expectTextIn(sectionOf(skill, skillPath, '## Outcome line'), `${skillPath} Outcome line`, '"On to Merge"');
  });

  it('keeps the escalation line from reading as ready to merge', () => {
    const escalateStep = sectionOf(readRepositoryFile(skillPath), skillPath, '## Step 8b - Escalate');
    expectTextIn(escalateStep, `${skillPath} Step 8b`, '`PR: blocked`');
    assert.notEqual('PR: blocked', finalLineOf('Testing', 'On to Merge'));
  });

  // The relay skill still told the user to drag a green card to Merge after the row took that over.
  it('leaves the move to Merge to the board, not the user', () => {
    const skill = readRepositoryFile(skillPath);
    assert.doesNotMatch(skill, /manually moves the task/, `${skillPath} still has the user move the card`);
    expectTextIn(skill, skillPath, '"On to Merge" automation moves the task to Merge');
  });
});

describe('board turn-end contracts: Merge', () => {
  const skillPath = '.claude/skills/merge-pull-request/SKILL.md';

  it('has /merge-pull-request print the On to Release line in its report step and name the row', () => {
    const skill = readRepositoryFile(skillPath);
    const reportStep = sectionOf(skill, skillPath, '## Step 5 - Report');
    expectTextIn(reportStep, `${skillPath} Step 5`, `\`${finalLineOf('Merge', 'On to Release')}\``);
    const outcomeSection = sectionOf(skill, skillPath, '## Outcome line');
    expectTextIn(outcomeSection, `${skillPath} Outcome line`, '"On to Release"');
    // The relay skill named this row "Finish", which is the Release column's row, not Merge's.
    assert.ok(!outcomeSection.includes('"Finish"'), `${skillPath} Outcome line names Release's row, not its own`);
  });

  it('has /merge-pull-request print the Back to Testing line in its re-verify step', () => {
    const skill = readRepositoryFile(skillPath);
    const reverifyStep = sectionOf(skill, skillPath, '## Step 2 - Re-verify');
    expectTextIn(reverifyStep, `${skillPath} Step 2`, `\`${finalLineOf('Merge', 'Back to Testing')}\``);
    expectTextIn(sectionOf(skill, skillPath, '## Outcome line'), `${skillPath} Outcome line`, '"Back to Testing"');
  });

  // Merging now ships, so the skill has to say so where the line is printed.
  it('warns in the skill that the merge line reaches production', () => {
    const outcomeSection = sectionOf(readRepositoryFile(skillPath), skillPath, '## Outcome line');
    expectTextIn(outcomeSection, `${skillPath} Outcome line`, 'Releasing is now automatic');
    assert.equal(turnEndRow('Merge', 'On to Release').targetColumn, 'Release');
  });

  // The opt-out exists so a batch of tasks can land under one version. It reads the same line as
  // On to Release, so only its label filter and its position above that row keep them apart.
  it('holds a no-release task at Done instead of shipping it', () => {
    const hold = turnEndRow('Merge', 'Hold for a batch release');
    assert.equal(hold.targetColumn, 'Done');
    assert.deepEqual(hold.filter?.labels, ['no-release']);
    assert.equal(textMatchOf(hold), finalLineOf('Merge', 'On to Release'));
    expectTextIn(
      sectionOf(readRepositoryFile(skillPath), skillPath, '## Outcome line'),
      `${skillPath} Outcome line`,
      'no-release',
    );
  });

  // Testing's onEnter already sends /pull-request, so a message here would be a second prompt.
  it('sends a red-CI stop back to Testing with no message of its own, a limited number of times', () => {
    const backToTesting = turnEndRow('Merge', 'Back to Testing');
    assert.equal(backToTesting.targetColumn, 'Testing');
    assert.equal(backToTesting.message, undefined);
    assert.ok((backToTesting.maxRuns ?? 0) > 0, 'an unlimited back-route lets a red main bounce a task forever');
  });

  // Frequency counts across the board's own moves, so with On to Merge spent after the first
  // trip, a task would go green in Testing and then stay there.
  it('lets every round trip Back to Testing allows come back to Merge', () => {
    const backToTestingRuns = turnEndRow('Merge', 'Back to Testing').maxRuns ?? Number.POSITIVE_INFINITY;
    const onToMergeRuns = turnEndRow('Testing', 'On to Merge').maxRuns ?? Number.POSITIVE_INFINITY;
    assert.ok(onToMergeRuns > backToTestingRuns, 'On to Merge must allow one more run than Back to Testing');
  });
});

describe('board turn-end contracts: Release', () => {
  const skillPath = '.claude/skills/release/SKILL.md';

  it('has /release print the Finish line in its report step and name the row', () => {
    const skill = readRepositoryFile(skillPath);
    const reportStep = sectionOf(skill, skillPath, '## Step 6 - Report');
    expectTextIn(reportStep, `${skillPath} Step 6`, `\`${finalLineOf('Release', 'Finish')}\``);
    expectTextIn(sectionOf(skill, skillPath, '## Outcome line'), `${skillPath} Outcome line`, '"Finish"');
  });

  // Done removes the worktree, so a failed deploy must not be archived behind this line.
  it('gates the line on the deploy having actually landed', () => {
    const outcomeSection = sectionOf(readRepositoryFile(skillPath), skillPath, '## Outcome line');
    expectTextIn(outcomeSection, `${skillPath} Outcome line`, 'print no outcome line');
    expectTextIn(outcomeSection, `${skillPath} Outcome line`, 'heartbeat');
    expectTextIn(outcomeSection, `${skillPath} Outcome line`, '`verify-release.mjs` exited 0');
    assert.equal(turnEndRow('Release', 'Finish').targetColumn, 'Done');
  });

  /**
   * "Nothing to cut" is the one state where the commands cannot decide the outcome on their own:
   * an empty range means work already on `main` has shipped and work that never merged has not.
   * Step 1 has to send the agent to that decision, because a release that cut nothing otherwise
   * satisfies every gate below it and would archive a card whose work never landed.
   */
  it('makes the empty-range case decide the outcome line rather than assume it', () => {
    const skill = readRepositoryFile(skillPath);
    const step1 = sectionOf(skill, skillPath, '## Step 1 - Confirm there is something to release');
    expectTextIn(step1, `${skillPath} Step 1`, 'does not by itself mean this card is finished');
    expectTextIn(step1, `${skillPath} Step 1`, 'Print no outcome line');
    // And the gate list has to carry the same requirement, or the two could drift apart.
    const outcomeSection = sectionOf(skill, skillPath, '## Outcome line');
    expectTextIn(outcomeSection, `${skillPath} Outcome line`, 'actually inside that tag');
  });

  /**
   * The fork may carry upstream Umami's own `v*` tags, so a tag lookup without our pattern names an
   * upstream release as the last one and lists every upstream commit since as "what would ship".
   */
  it('matches only kangentic-v* tags in every tag lookup, Step 1 included', () => {
    const skill = readRepositoryFile(skillPath);
    const step1 = sectionOf(skill, skillPath, '## Step 1 - Confirm there is something to release');
    expectTextIn(step1, `${skillPath} Step 1`, "git -C <root> describe --tags --abbrev=0 --match 'kangentic-v*'");
    expectTextIn(step1, `${skillPath} Step 1`, "git -C <root> tag --list 'kangentic-v*'");
    let lookups = 0;
    for (const relativePath of skillPaths()) {
      for (const span of codeSpansAndProseOf(readRepositoryFile(relativePath)).spans) {
        if (/\bdescribe\b.*--tags/.test(span)) {
          lookups += 1;
          assert.ok(span.includes("--match 'kangentic-v*'"), `${relativePath}: ${span} does not match kangentic-v* only`);
        }
        if (/\btag\s+(--list|-l)\b/.test(span)) {
          lookups += 1;
          assert.ok(span.includes("'kangentic-v"), `${relativePath}: ${span} does not list kangentic-v* only`);
        }
      }
    }
    assert.ok(lookups >= 3, 'the scan found the tag lookups it exists to check');
  });

  it('tags and pushes kangentic-v<version>, never a bare v<version>', () => {
    const skill = readRepositoryFile(skillPath);
    const step4 = sectionOf(skill, skillPath, '## Step 4 - Tag and ship');
    expectTextIn(step4, `${skillPath} Step 4`, 'git -C <root> tag -a kangentic-v<version>');
    expectTextIn(step4, `${skillPath} Step 4`, 'git -C <root> push origin kangentic-v<version>');
    expectTextIn(step4, `${skillPath} Step 4`, '--workflow kangentic-deploy.yml');
    assert.doesNotMatch(skill, /(?<![\w-])v(<version>|X\.Y\.Z)/, `${skillPath} names a tag without the kangentic- prefix`);
  });

  /**
   * The relay skill wrote its message relative to the session's directory (a task worktree) and
   * committed with `git -C <root> commit -F .kangentic/...`, which git resolves inside <root>: two
   * different files. Every release commit here names the message by its absolute path in <root>.
   */
  it('writes and commits the release message at the same path', () => {
    const step3 = sectionOf(readRepositoryFile(skillPath), skillPath, '## Step 3 - Promote the changelog and sync the version');
    expectTextIn(step3, `${skillPath} Step 3`, '`<root>/.kangentic/COMMIT_MSG.tmp`');
    expectTextIn(step3, `${skillPath} Step 3`, 'git -C <root> commit -F <root>/.kangentic/COMMIT_MSG.tmp');
    for (const span of codeSpansAndProseOf(readRepositoryFile(skillPath)).spans) {
      if (/git -C <root> commit\b/.test(span) && span.includes(' -F ')) {
        assert.ok(span.includes('-F <root>/'), `${skillPath}: ${span} reads its message relative to <root>`);
      }
    }
  });

  it('verifies production with the heartbeat and the board check, which exists', () => {
    const step5 = sectionOf(readRepositoryFile(skillPath), skillPath, '## Step 5 - Verify it is actually live');
    expectTextIn(step5, `${skillPath} Step 5`, 'curl -fsS https://analytics.kangentic.com/api/heartbeat');
    expectTextIn(step5, `${skillPath} Step 5`, 'node <root>/kangentic/tooling/verify-release.mjs');
    assert.ok(existsSync(path.join(REPOSITORY_ROOT, 'kangentic', 'tooling', 'verify-release.mjs')));
  });

  /**
   * The column sends a bare `/release` and nobody is at the keyboard, so a question in the version
   * step parks the card in Release until someone answers: the same "waits in its column forever"
   * failure as a drifted line, from a prompt rather than a rename. The number names a deploy the
   * tag push performs either way, so asking never gated production. Step 2 therefore picks it, and
   * the report has to name the call back, since no one confirmed it.
   */
  it('picks the version without asking, and reports the call it made', () => {
    const skill = readRepositoryFile(skillPath);
    const step2 = sectionOf(skill, skillPath, '## Step 2 - Choose the version');
    expectTextIn(step2, `${skillPath} Step 2`, 'Do not ask');
    expectTextIn(step2, `${skillPath} Step 2`, 'largest bump any single one of them calls for');
    // A taken tag used to be absorbed by the prompt. Nothing asks now, so the step has to stop.
    expectTextIn(step2, `${skillPath} Step 2`, 'print no outcome line');
    expectTextIn(sectionOf(skill, skillPath, '## Step 6 - Report'), `${skillPath} Step 6`, "which of Step 2's rules picked it");
  });

  /**
   * The whole skill, not just the version step: this column runs unattended, so ANY question in it
   * parks the card in Release until someone answers. Both places it used to wait (the version, the
   * board layout) are rules now, and every remaining dead end reports and leaves the card put. The
   * frontmatter is the mechanical half, since a tool it cannot call is a question it cannot ask.
   */
  it('asks nothing anywhere, in its steps or its allowed tools', () => {
    const skill = readRepositoryFile(skillPath);
    assert.ok(!skill.includes('AskUserQuestion'), `${skillPath} can ask the owner a question again, which holds the card`);
    expectTextIn(skill, skillPath, '**This skill asks nothing**');
  });

  /**
   * Applying the layout is pre-approved; erasing an editor edit is not. The guard that replaced the
   * owner's question is a read of production against the PREVIOUS release's layout, so the only
   * difference it will overwrite is the one this release introduced. Without it an unattended agent
   * would run `--update-boards` over somebody's hand-made board and still print `Release: shipped`.
   */
  it('applies the board layout itself, but only over the previous release layout', () => {
    const skill = readRepositoryFile(skillPath);
    const step5a = sectionOf(skill, skillPath, '### Step 5a - Apply the board layout, when this release changed it');
    expectTextIn(step5a, `${skillPath} Step 5a`, 'without asking');
    expectTextIn(step5a, `${skillPath} Step 5a`, '--update-boards --url https://analytics.kangentic.com --admin-password-file');
    expectTextIn(step5a, `${skillPath} Step 5a`, 'Prove no editor edit would be lost');
    expectTextIn(step5a, `${skillPath} Step 5a`, '<previousTag>');
    expectTextIn(step5a, `${skillPath} Step 5a`, 'print no outcome line, and apply nothing');
    // The flags the step relies on have to exist, or every unattended apply fails on an unknown option.
    const setup = readRepositoryFile('kangentic/scripts/setup.mjs');
    expectTextIn(setup, 'kangentic/scripts/setup.mjs', "url: { type: 'string' }");
    expectTextIn(setup, 'kangentic/scripts/setup.mjs', "'admin-password-file': { type: 'string' }");
  });
});

describe('board turn-end contracts: row shape', () => {
  const columnNames = new Set(board.columns.map((column) => column.name));
  const everyRow = board.columns.flatMap((column) =>
    Object.entries(column.automations ?? {}).flatMap(([trigger, rows]) =>
      rows.map((row) => ({ columnName: column.name, trigger, row })),
    ),
  );
  const textMatchRows = everyRow.flatMap(({ columnName, trigger, row }) => {
    const finalLine = textMatchOf(row);
    return finalLine === undefined ? [] : [{ columnName, trigger, row, finalLine, source: textMatchSourceOf(row) }];
  });
  // Rows read against the agent's last line. A row on the owner's message is matched against other
  // text entirely, so it can neither collide with these nor be ordered against them.
  const agentLineRows = textMatchRows.filter(({ source }) => source === 'agent');

  it('pins every Text match row on the board, and finds every row it pins', () => {
    const onBoard = new Set(textMatchRows.map(({ columnName, row }) => `${columnName}/${row.name}`));
    assert.deepEqual(onBoard, PINNED_ROWS);
  });

  it('puts a Text match only on a turn-end row', () => {
    for (const { columnName, trigger, row } of textMatchRows) {
      assert.equal(trigger, 'onTurnEnd', `${columnName} "${row.name}"`);
    }
  });

  /**
   * Two rows may share a line only when a task filter tells them apart, and then the filtered
   * one has to come FIRST: a `move_to_column` ends the list, so an unfiltered row above a
   * filtered one would swallow every task and the filter would never be reached.
   */
  it("never lets one agent-line row's line match another in its column, unless a filter separates them", () => {
    for (const { columnName, row, finalLine } of agentLineRows) {
      for (const other of agentLineRows) {
        if (other.columnName !== columnName || other.row === row) continue;
        if (other.finalLine.toLowerCase() !== finalLine.toLowerCase()) continue;
        const oneIsFiltered = row.filter !== undefined || other.row.filter !== undefined;
        assert.ok(oneIsFiltered, `${columnName}: "${finalLine}" is on two rows with no filter between them`);
      }
    }
  });

  it('puts a filtered row above the unfiltered row that shares its line', () => {
    for (const column of board.columns) {
      const rows = column.automations?.onTurnEnd ?? [];
      rows.forEach((row, rowIndex) => {
        if (row.filter === undefined) return;
        const line = textMatchOf(row);
        if (line === undefined) return;
        const unfilteredIndex = rows.findIndex(
          (other) =>
            other.filter === undefined &&
            textMatchSourceOf(other) === textMatchSourceOf(row) &&
            textMatchOf(other)?.toLowerCase() === line.toLowerCase(),
        );
        if (unfilteredIndex === -1) return;
        assert.ok(
          rowIndex < unfilteredIndex,
          `${column.name}: filtered "${row.name}" must sit above unfiltered "${rows[unfilteredIndex]?.name}"`,
        );
      });
    }
  });

  it('moves only to a column the board has', () => {
    for (const { columnName, row } of everyRow) {
      if (row.type !== 'move_to_column' || row.targetColumn === undefined) continue;
      assert.ok(columnNames.has(row.targetColumn), `${columnName} "${row.name}" -> ${row.targetColumn}`);
    }
  });

  // A board file is shared by every checkout, so a per-machine marker must not ride along in it.
  it('carries no per-machine marker', () => {
    assert.equal(board._modifiedBy, undefined);
  });
});

describe('board skills: every gh call names the fork', () => {
  // The scan has to tell a pinned call from an unpinned one, in a span and in prose, or a broken
  // regex would pass every skill.
  it('reads a pinned call as pinned and an unpinned one, or a bare mention, as unpinned', () => {
    assert.deepEqual(unpinnedGhCallsOf('Run `gh pr create --repo Kangentic/analytics --base main`.'), []);
    assert.deepEqual(unpinnedGhCallsOf('Run `gh pr create --base main`.'), ['gh pr create --base main']);
    assert.deepEqual(unpinnedGhCallsOf('Run `gh run watch 1\n  --repo umami-software/umami`.'), [
      'gh run watch 1 --repo umami-software/umami',
    ]);
    assert.deepEqual(unpinnedGhCallsOf('```\ngh workflow run deploy.yml\n```'), ['gh workflow run deploy.yml']);
    assert.deepEqual(unpinnedGhCallsOf('then gh secret set it'), ['then gh secret set it']);
    assert.deepEqual(unpinnedGhCallsOf('`gh auth status` and `git push origin main`'), []);
  });

  /**
   * A fork's default repository in the GitHub CLI can be its parent, so an unpinned
   * `gh pr create` opens the PR on umami-software/umami and an unpinned `gh run list` watches
   * upstream's runs. An upstream PR is a separate, deliberate step, never a board skill's.
   */
  it('passes --repo Kangentic/analytics on every PR, run, release, workflow and secret call', () => {
    let pinnedCalls = 0;
    for (const relativePath of skillPaths()) {
      const source = readRepositoryFile(relativePath);
      assert.deepEqual(unpinnedGhCallsOf(source), [], `${relativePath} has a gh call without ${FORK_REPOSITORY_FLAG}`);
      pinnedCalls += codeSpansAndProseOf(source).spans.filter((span) => GH_REPOSITORY_SUBCOMMAND.test(span)).length;
    }
    assert.ok(pinnedCalls >= 10, `the scan found only ${pinnedCalls} gh calls; is it reading the skills?`);
  });
});

describe('authored text: no em-dashes', () => {
  // `kangentic/umami/` holds the label file generated from Umami's own English messages: recorded
  // content, which the rule exempts. `.claude/settings.local.json` is per machine and gitignored.
  const EXEMPT = new Set([path.join('kangentic', 'umami'), path.join('.claude', 'settings.local.json')]);
  // Built from its code point, so this file never holds the character it looks for.
  const EM_DASH = String.fromCodePoint(0x2014);

  function filesUnder(relativePath) {
    if (EXEMPT.has(relativePath)) return [];
    const absolutePath = path.join(REPOSITORY_ROOT, relativePath);
    if (!existsSync(absolutePath)) return [];
    if (!statSync(absolutePath).isDirectory()) return [relativePath];
    return readdirSync(absolutePath)
      .filter((entry) => entry !== 'node_modules')
      .flatMap((entry) => filesUnder(path.join(relativePath, entry)));
  }

  it('finds no U+2014 in .claude/, CLAUDE.md or kangentic/', () => {
    const scanned = ['.claude', 'CLAUDE.md', 'kangentic'].flatMap(filesUnder);
    assert.ok(scanned.length > 20, `the scan found only ${scanned.length} files`);
    const offenders = scanned.filter((relativePath) => readRepositoryFile(relativePath).includes(EM_DASH));
    assert.deepEqual(offenders, [], 'replace each em-dash with a single dash or a period (.claude/rules/text-formatting.md)');
  });
});
