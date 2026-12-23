---
description: Review git changes for quality and conventions via parallel reviewer subagents synthesized in the main agent (fixes everything it verifies, records the decisions it made, fills red-green test-coverage holes, commits that pass locally, and ends Ready or Blocked from a script)
allowed-tools: Read, Glob, Grep, Edit, Write, Bash(git:*), Bash(npm:*), Bash(pnpm:*), Bash(node:*), Bash(docker:*), Agent
argument-hint: [base-ref] [review-only]
---

# Code Review

Review the changes that make up this branch's work - commits on the branch **plus** staged,
unstaged, and new untracked files in the working tree - for quality, correctness, and project
conventions, then fix every verified finding and end Ready or Blocked.

## Modes

- **Default** (`/code-review`) - review, then fix every verified finding (Lows included), apply
  the recommended option on every decision and record it, re-run the checks, commit this pass's
  own work locally (never pushed), and end with the verdict block
  `kangentic/tooling/review-verdict.mjs` prints: **Ready** (for Testing) or **Blocked**. There is
  no third verdict and no "skipped" status. Only Blocked sends the card back to Executing.
- **Review-only** (`/code-review review-only`) - findings table + Verdict footer only. Writes
  nothing at all: no edits, no findings file, no commit, and no verdict script.

The skill reads `$ARGUMENTS`, which may carry up to two independent tokens in any order:
`review-only`, and a **base ref** (e.g. `origin/main`) overriding the auto-detected base branch.
A base ref is diff-*scoping* metadata, not author intent: it never tells the reviewer what the
change was supposed to do.

**User-provided arguments (if any):** $ARGUMENTS

**One uniform path.** This skill runs as a thin **driver** in the main loop: mechanical
pre-flight, gather the diff once to files, **fan out independent reviewer subagents in parallel**
(via the `Agent` tool), then **synthesize and verify their findings in the main agent**, and (in
default mode) fix every verified finding and commit the pass.

### Reviewer independence

`/code-review` runs in a fresh, isolated session with no prior conversation history (the board
spawns the Code Review column `isolated` + `always_spawn_new`), so the reviewing agent did not
write the code under review and has no memory of intending anything by it. Judge the diff
strictly on its own merits; that a change exists is not evidence it is right. The main agent
**verifies each finding against the actual code**: reads the cited lines, confirms the issue is
real, treats "the author clearly meant X" as inadmissible, and when uncertain refutes (drops) the
finding rather than waving it through on assumed intent.

### Not the same as `/code-review ultra`

`ultra` is a Claude Code **built-in** that launches a multi-agent review in the **cloud** -
user-initiated, billed, and not self-launchable by this skill. This project skill is an
**in-session, local** reviewer: it fans out parallel read-only subagents via the `Agent` tool
and synthesizes their findings in the main loop.

### What counts as Umami source

This repo is a fork. **Ours** is `kangentic/`, plus `.claude/`, `CLAUDE.md`, `kangentic.json`,
`.mcp.json` and `.github/workflows/kangentic-*.yml`. **Umami source** is every other path: the code
we forked, ours to rewrite, with our dashboard in it. Several steps below run only when `changedFiles` holds Umami source.

## Instructions (driver)

All commands below run from the **current working directory** - never `cd <path> && git ...`;
use `git -C <path>` if you must target another directory, and `npm --prefix kangentic run
<script>` for our own scripts.

**Where this pass keeps its files.** Everything goes in `.kangentic/`, which is gitignored, so
no temp file ever stages itself or needs cleanup: `REVIEW_DIFF_COMMITTED.tmp`,
`REVIEW_DIFF_WORKING.tmp`, `REVIEW_PREEXISTING_DIRTY.tmp`, `findings.json`, and
`COMMIT_MSG.tmp`. Unlike the sibling desktop repo, nothing here moves `.kangentic/` to a trash
folder, so it needs no scratchpad detour. Write the dirty list (Step 3) with the `Write` tool
**before** the first `git diff --output=`, because `Write` creates `.kangentic/` if a fresh
worktree has none and `git diff --output=` will not.

1. **Pre-flight static checks.** Run `npm --prefix kangentic run check` (the setup
   script's tests, the board contracts, the verdict script's tests, the image tool's tests, the
   preview's, the dashboard's agreement test and the public-log exposure test; no Docker, no
   dependencies to install). Any
   failure is a highest-priority finding, including in files this diff did not touch.
2. **Resolve the base branch.** In this order, each its own Bash call, first hit wins:
   1. An explicit ref in `$ARGUMENTS` (the token that is not `review-only`).
   2. `git config kangentic.baseBranch`, used as `origin/<that branch>` when
      `git rev-parse --verify --quiet refs/remotes/origin/<that branch>` resolves, else as the
      local branch.
   3. `git rev-parse --verify --quiet refs/remotes/origin/main`.
   4. Fallback local: `git rev-parse --verify --quiet refs/heads/main`.
   Do **not** use `refs/remotes/origin/HEAD`: in this fork it can name upstream's `master`,
   which would put every upstream commit since the fork in the diff. If none resolve, set base
   to empty and review the working tree only, and say so in the Summary.

   **Then rebase onto the remote base before reviewing, rather than blocking on it afterwards.**
   A branch that forked before a release reviews the wrong diff, and `/pull-request` Step 3 rebases
   onto `origin/<sourceBranch>` one column later regardless, so a `Verdict: Blocked` whose only
   cause is a stale base costs a full round trip and buys nothing. Nothing is pushed before
   Testing, so the rewrite is local and `--force-with-lease` still holds there.

   **Rebase onto `origin/<base>`, never onto a bare local branch.** The column enters this skill
   as `/code-review {{baseBranch}}`, which arrives as the bare name `main` and is used verbatim as
   the diff base above. Local `main` can carry commits that were never pushed, and rebasing onto
   it would ride them into this task's PR. So resolve the rebase target separately: use
   `origin/<base>` when `git rev-parse --verify --quiet refs/remotes/origin/<base>` resolves, and
   otherwise do not rebase at all and say so in the Summary. Each command its own Bash call:

   1. `git rev-list --count HEAD..<rebase target>` - zero means the branch is current, so skip the
      rest.
   2. If `git status --porcelain` prints anything, **do not rebase**: a rebase refuses a dirty
      tree, and the task agent's unfinished work is not yours to stash. Review against the base
      as it stands and say in the Summary that the branch is N commits behind it.
   3. `git rebase <rebase target>`. When it completes, review the rebased branch and name the
      rebase in the Summary. Re-run Step 1's static checks afterwards: the rebase pulled in code
      they have not seen.
   4. **On any conflict, run `git rebase --abort`** and make it a `blocked` finding whose step is
      the rebase, so the author resolves it with their own context. Do not resolve one here, even
      a conflict that looks mechanical: this pass's commit rules cover the `review`-scope commit of
      files it dirtied itself, and nothing in them covers staging someone else's file and rewriting
      history with `git rebase --continue`. A clean rebase is this step's whole scope.
3. **Gather the diff once, to files (each command its own Bash call).** The finders have no Bash
   and no git (see "## Finders"), so the driver gathers and they read. Gathering once is the
   point: a fan-out where every finder re-runs the same `git diff` pays for it N times.

   - **Record `preexistingDirty` first.** Run `git diff HEAD --name-only` and `git ls-files
     --others --exclude-standard`; their union is everything already dirty before this pass
     touched anything. **Persist it immediately** to `.kangentic/REVIEW_PREEXISTING_DIRTY.tmp`
     with the `Write` tool, one path per line. Do not merely remember it: Step 8 is a whole
     fan-out and Apply Phase later, and if this value does not survive a context compaction the
     set difference under-counts and Step 8 commits the task agent's unfinished work, which is
     the exact outcome the set math exists to prevent.
   - **Use `--name-only`, never `--stat` paths, for that set.** `--stat` abbreviates a long path
     to fit its column budget, and an abbreviated entry fails to string-match its own full path
     in Step 8, drops out of the subtraction, and gets committed.
   - **Committed-vs-base:** `git diff <base>...HEAD --output=.kangentic/REVIEW_DIFF_COMMITTED.tmp`
     (three-dot: changes since the branch diverged from base). Skip when base is empty. Then
     `git diff <base>...HEAD --stat` for the human-readable summary.

     **When you skip it, the file an earlier pass left behind is still sitting there.**
     `.kangentic/` is not cleaned between passes, so a stale `REVIEW_DIFF_COMMITTED.tmp` would be
     handed to the finders as though it were this pass's diff. Track which diff files **this
     pass actually wrote** and name only those in Step 5; never infer the set from which files
     exist on disk.
   - **Uncommitted (staged + unstaged):** `git diff HEAD
     --output=.kangentic/REVIEW_DIFF_WORKING.tmp`, then `git diff HEAD --stat`.
   - **Untracked new files:** the `git ls-files --others --exclude-standard` list from above. No
     diff shows these; the finders `Read` them directly.

   `--output=` is how the diff reaches a file without a shell redirect
   (`.claude/rules/bash-single-command.md` forbids `>`) and without the `Write` tool, which would
   re-bill the whole diff as driver output tokens.

   If the committed diff, the uncommitted diff, **and** the untracked list are all empty, emit
   "No changes to review." and stop. Otherwise `changedFiles` = the deduped union of
   `git diff <base>...HEAD --name-only`, `git diff HEAD --name-only`, and the untracked list.
   Compute the compact **signature delta** from the diffs for the integration finder (see
   "## Finders").

   **Read the review ledger.** Earlier passes on this branch recorded what they refuted and what
   they decided in the bodies of their `*(review)` commits. When the base is non-empty, run
   `git log --grep="(review)" --format=%B <base>..HEAD` (one Bash call; keep the quotes, since
   unquoted parentheses are a shell syntax error) and keep every line starting `Refuted:` or
   `Decisions:`. Each is keyed `<file> <symbol>: <mechanism>`, never by line number, because line
   numbers drift between passes. Empty output means this is the first pass. Step 6 uses these
   lines; without them a pass re-raises what earlier passes already settled.
4. **Pre-flight Umami lint.** Only when `changedFiles` holds Umami source: if `node_modules` is
   missing at the repository root, run `pnpm install --frozen-lockfile` first, then `pnpm lint`.
   A lint error in a file this branch changed is a highest-priority finding. `pnpm lint` reads the
   whole tree, so an error in a file the branch did not touch is upstream's: name it in the
   Summary and leave it. When the branch changed no Umami source, skip this step; `umamiLint` is
   then `n/a`.
5. **Fan out reviewer subagents (the `Agent` tool, ALL in ONE message).** Every finder is a
   **read-only** `review-finder` subagent in its own fresh context; only the driver mutates the
   working tree, in the Apply Phase. Give each finder its dimension's criteria, the
   `changedFiles` list, the absolute paths of the diff files **this pass wrote** (never a stale
   one left in `.kangentic/` by an earlier pass), the
   untracked-file paths, and a 3 to 6 line **neutral** summary of what the change does (mechanism
   only, phrased as context rather than a licence to assume the author was right). See
   "## Finders" for the set, the gates, and the required return shape.
6. **Synthesize + verify (main agent).** For each finding, read the cited `file:line` and confirm
   the issue is real; refute anything the code does not substantiate or that cannot be stated
   falsifiably. Dedup findings the same issue surfaced from several dimensions, keeping the
   highest severity and clearest recommendation. Then check each survivor against the Step 3
   ledger: a finding with the same file, symbol and mechanism as a `Refuted:` or `Decisions:` line
   is refuted with the reason `ledger: <the earlier reason>`, **unless** it cites evidence the
   earlier reason did not cover (an input it never considered, code that changed since, a test
   that now fails). A finding that does cite such evidence is verified like any other and recorded
   with `reRaise: { of: <the ledger line>, newEvidence }`. Never overturn an earlier decision
   without that evidence: two passes flipping the same call is the loop this rule exists to stop.
   Fold in the pre-flight signals as Critical rows (Step 1 static-check failures and Step 4 lint
   errors in changed files, each with its message verbatim). Sort by severity. If a finder errored
   or came back empty, note the dropped dimension in the Summary. Tally the finders' `Reads beyond
   the diff:` lines for the Pass record.
7. **Apply Phase + checks** (skip both in `review-only` mode). Resolve every verified finding as
   "## Apply Phase" describes, then re-run `npm --prefix kangentic run check`, `pnpm lint` when
   `changedFiles` holds Umami source, the scoped run of every test this pass added, and the scoped
   run of each existing test file that covers a file a fix touched: `node --test
   kangentic/test/<file>.test.mjs` for ours (`Grep` `kangentic/test/` for the touched script's
   name to find them), and `pnpm exec vitest run <path>` for the `*.test.ts` beside a touched
   Umami source file. `compose.test.mjs` and `jobs.test.mjs` need Docker: run them through
   `npm --prefix kangentic run test:compose` / `test:jobs` when `docker info` answers, and
   otherwise leave them to CI, which runs them behind this pass. A fix can break a test it never
   mentions. When an existing file fails, revert that fix's edit and run the file again: a file
   that still fails was broken before this pass and does not fail `scopedTests`, so restore the
   fix, then fix that file here when you can and record it as a non-quick `blocked` finding whose
   `step` is to fix it in this task when you cannot; a file that passes without the fix means the
   fix is wrong, so try once more and then mark the finding `blocked`. Finally write
   `.kangentic/findings.json` with the `Write` tool, in the shape the header of
   `kangentic/tooling/review-verdict.mjs` documents: every finding with its final `status`
   (`fixed`, `refuted` or `blocked`) and the three check results (`staticChecks`, `umamiLint`,
   `scopedTests`). There is no `skipped` status and no `followUps` or `followUpTask` key, and the
   script refuses all three.
8. **Commit the pass** (skip in `review-only` mode). See "## Committing the pass".
9. **Report.** In `review-only` mode, emit the Review-only-mode footer and run no script. In
   default mode, run `node kangentic/tooling/review-verdict.mjs .kangentic/findings.json` and
   emit the **Output Format** below, ending with that command's output pasted verbatim. Its
   closing block (`Verdict: Ready`, or the numbered steps followed by `Verdict: Blocked`, and a
   `Needs owner:` line below the verdict when a step needs a person) is the LAST thing in your
   final message: no closing prose after it, no `Next:` line, and no offer of another pass. The
   board routes the card on that block's final line, which is the verdict unless a `Needs owner:`
   line deliberately parks the card. A person reading the board and an agent reading the
   transcript both act on those lines, so never relabel the verdict or soften it in your own
   words.

## Finders

Spawned as **read-only** `review-finder` `Agent` subagents (`subagent_type: "review-finder"`),
all in one message. Each MUST return a structured list, one block per finding with `severity`,
`category`, `location` (`file:line`), `finding`, and `recommendation`, plus the falsifiable
triple (`triggeringInput`, `codePath`, `testGap`) for every Correctness/Critical finding.

| Finder | Run | Prompt seed |
|---|---|---|
| Correctness / Security | ALWAYS | Review Criteria > Correctness, plus the data guarantees of the SQL jobs (the 13-month id swap, deleting one install, the identity guard) when the diff touches `kangentic/sql/` or `kangentic/scripts/` |
| Performance / The fence | ALWAYS | Review Criteria > Performance and the fence |
| Maintainability / Conventions | ALWAYS | Review Criteria > Maintainability + Best Practices + Project Conventions |
| Cross-file integration (signatures only) | when `changedFiles > 1` | See below |
| Test coverage (red-green) | when the diff changes behavior under `kangentic/` (scripts, SQL, deploy, compose, tooling) or in Umami source | See below |

**Cross-file integration pass - signatures only.** This is the one finder that gets no diff
files: hand it the compact "diff interface delta" computed in Step 3 instead (added, changed or
removed exports of `kangentic/scripts/*.mjs` and `kangentic/tooling/*.mjs`; a `${VARIABLE}` in
`kangentic/compose.yml` or a `secrets.*` / `vars.*` in a `kangentic-*` workflow not reflected in
the README's secrets table or the compose header's `.env` list; a change to what `setup.mjs` creates
or restores not reflected in the README's "First stand-up" section; a renamed workflow or a changed tag format not reflected in the README's "Deploy" section and
`/release`; a new environment flag in Umami source not documented beside its default).

**Test coverage - the red-green pass.** Ask, per behaviorally-significant change: is there a test
that would fail if this change were reverted? If not, report a coverage hole (location, behavior
left unverified, suggested test file per `/test`'s "Writing new tests").

**Removed/renamed surface.** When the diff deletes or renames an exported symbol, an environment
variable, a secret, a workflow or a page address, the maintainability finder `Grep`s the whole
of what is ours (`kangentic/`, `.claude/`, `CLAUDE.md`, `kangentic.json`, `.mcp.json`,
`.github/workflows/kangentic-*`) for surviving references outside the diff.

## Review Criteria

### Correctness
- Logic errors, off-by-one mistakes, null/undefined risks.
- Missing error handling or unhandled promise rejections; a shell step whose failure is ignored
  in a script that otherwise stops on the first error.
- **The 13-month id swap stays correct.** `kangentic/sql/rekey-aged-installs.sql` and
  `kangentic/scripts/rekey.sh` keep every guarantee the README's "The 13-month id swap" section
  states: one new random session per old session and one new visit per old visit, the per-day
  recount that refuses to commit when a number moved, random (version 4) ids left alone so a
  second run is a no-op, a session that straddles the cutoff split at it, and nothing recording
  which old id became which new one.
- **The identity guard still guards.** `kangentic/sql/identity-guard.sql` must keep failing the
  id swap and the deletion when a table or column carrying a session, visit or distinct id is not
  handled. Deleting one install still deletes every row carrying the id.
- Anything that could run a job against the wrong database, the wrong compose project, or an
  unmounted volume.

### Performance and the fence
- **The fence holds.** Every analytics service keeps a hard `mem_limit` with `memswap_limit`
  equal to it (no swap), `oom_score_adj` 1000, a low `cpu_shares`, and no `ports:`. The caps'
  total stays within what `kangentic/test/compose.test.mjs` holds. An added `ports:` or a removed
  or raised `memswap_limit` is Critical; a changed cap without a re-measure (the README's "The
  fence") is High.
- Work added to Umami's ingest path (`/api/send`) per event, or a query in a job or the dashboard that
  scans without a bound.
- Inefficient loops over the full event history where a set-based SQL statement would do.

### Maintainability
- Readability: unclear naming, overly complex expressions.
- Duplication that should be extracted.
- Premature abstractions or over-engineering for a project this size.

### Best Practices
- **`APP_SECRET` and `SALT_ROTATION` never change.** `UMAMI_APP_SECRET` (compose's `APP_SECRET`)
  seeds every session id, and `SALT_ROTATION` is a fixed salt. A new value of either splits every
  user once and breaks the continuity the id swap and "Users" rely on. A diff that changes,
  defaults, derives, or rotates either is Critical.
- **No personal data in a commit.** This is a public repository: no secret, token, password, key
  or server address, and no real install id, session id, visitor address, User-Agent or event
  payload copied out of production. Fixtures use synthetic ids.
- **`kangentic/` and Umami source never import each other.** Nothing under `kangentic/` imports
  from `src/`, `packages/` or any other Umami path, and no Umami source file imports from
  `kangentic/`. The two meet only over HTTP and the database, which keeps our tooling free of
  Umami's build and the image's name a hash of Umami source alone.
- **Umami source is ours to change** (`CLAUDE.md`, "Upstream"). Changing a default, rewriting a file
  or adding no flag is not a finding. A change with no vitest test beside it is one, and so is a
  commit that mixes it with a change under `kangentic/`.
- **Strangers can reach every route** (`kangentic/README.md`, "What an outsider can reach"). A route
  that does not check who is asking, a body read other than through `parseRequest`, or event text
  used as markup, SQL or instructions is Critical.
- Security: SQL or shell built from unvalidated input (an install id must be checked for its
  32-hex shape before it reaches `psql`), a secret on a command line or in a log line.
- Umami source keeps the style it came with: `biome` lint, TypeScript, Umami's naming.
  Our own code under `kangentic/` uses full, descriptive names, never shorthand.

### Project Conventions (source of truth: `.claude/rules/`)

The finders are custom agents, so `CLAUDE.md` may not be in their context. The conventions finder
`Read`s the rule files rather than working from memory.

- Single-command bash calls only - see `.claude/rules/bash-single-command.md`.
- No em-dashes or `--` as punctuation - see `.claude/rules/text-formatting.md`.
- No personal info, machine paths or analytics data in committed files - see
  `.claude/rules/no-personal-info.md`.
- Every variable, secret, workflow, tag or `setup.mjs` change stays reflected in
  `kangentic/README.md` - see `.claude/rules/docs-stay-in-sync.md`.
- Every `gh` call in a skill that names PRs, runs, releases, workflows or secrets passes
  `--repo Kangentic/analytics` - see `.claude/rules/skill-authoring.md`.

## Model selection

- **Finders:** **Sonnet at medium effort, pinned in `.claude/agents/review-finder.md`
  frontmatter**, never passed per spawn. The restricted tool roster (`Read, Glob, Grep`) drops the
  tool/MCP manifest from every finder's fixed floor, and because the driver gathers the diff the
  finders need no Bash or git at all. Pinning the effort matters because the Code Review column
  runs at `xhigh`: an unpinned fan-out would inherit it across every finder at once. Sonnet at
  medium is enough because the review's depth and safety come from the **structure** - several
  independent finders plus main-agent verification and dedup - not from each finder being a
  frontier reasoner.
- **Synthesis + verification + Apply Phase:** the session model at its configured effort, the
  most capable agent in the system. The strong model is spent on the one bounded synthesis
  context rather than across the fan-out.

The Kangentic desktop repo measured Haiku as sufficient for its purely mechanical auditors (an
IPC parity check, a docs anchor enumeration) at about a tenth of the cost, while its judgment
finders stayed on Sonnet because Haiku missed known findings and raised 1.4 to 1.7 times as many.
The closest analogue here is the signatures-only integration finder. That has **not** been
measured in this repo, so every finder stays on Sonnet until it is.

## Apply Phase

Default mode fixes findings immediately after the findings table, then commits them (Step 8). The
commit is **local only, never pushed** - landing the branch stays `/pull-request`'s job, or
`/merge-back`'s for a direct quick-push.

**This edits and commits in the worktree it is reviewing, and the task agent's own unfinished
work is usually already sitting there.** The board spawns this skill `isolated` +
`always_spawn_new`, but that isolates the **conversation, not the filesystem**: the session's
working directory is the task's own worktree. The two do not run concurrently, but what the
suspended task agent leaves behind is its uncommitted working tree, and by Step 8 those files are
indistinguishable from the pass's own edits. That is why Step 8 commits by set math and never
`git add -A`.

### How each finding resolves

Every verified finding is fixed in this pass, Lows included. Severity sets the order you work in
and how careful a fix must be; it never decides whether a finding gets fixed. There is no
"skipped" status: a skip that waits for a person costs a full Executing round, and the answer is
reliably "fix the findings". Each finding ends in exactly one of these:

- **`fixed`.** The default. Typical fixes, for orientation rather than as a limit: shorthand
  names expanded; em-dashes and `--` separators replaced; chained Bash split into single
  commands; `cd <path> && git` to `git -C <path>`; a `gh` call given its
  `--repo Kangentic/analytics`; a missing README secrets-table row for a variable the diff added;
  a hardcoded home-directory path replaced with a generic placeholder. A rename across many call
  sites is still a fix, because the static checks and the scoped tests verify it.
- **`fixed` with a `decision`.** When a finding has more than one valid answer (two designs, a
  layout choice, deleting code the author just added, two findings that conflict), apply
  the option you recommend and record `decision: { chosen, alternative }`. The pass never stops
  to ask. The report's "Decisions made" list and the commit's `Decisions:` lines carry the
  alternative, so the call is visible and easy to reverse.
- **Out of the diff.** An item outside the diff resolves the same way as one inside it. When you
  understand the problem, fix it here (`fixed`), with a `decision` when it has more than one valid
  design. That includes a static-check failure in a file the diff did not touch. A fix whose only
  unrun check is a full test tier that CI owns counts as fixed, because `/pull-request` runs that
  tier behind this pass; that includes the Docker tiers (`test:compose`, `test:jobs`) when Docker
  is not running here, and never excuses the scoped run of a test this pass wrote. Whatever you
  cannot finish here becomes a `blocked` finding with a `step`.
  **A pass files no board task, and the script refuses `followUps` and `followUpTask`.** The relay
  board this tooling was ported from carried both keys for a while, and a pass used them: a
  repo-wide item sat on a To Do card nobody was working, while the card it came from moved on. A
  blocked finding's step reaches the task agent in the same task; a To Do card reaches no one.
- **`refuted`.** The code does not bear it out, it cannot be stated falsifiably, or it matches the
  ledger with no new evidence. Give the reason; it becomes a `Refuted:` ledger line.
- **`blocked`.** For work this pass did not finish, and only **after** you tried what you can run
  yourself. Try first: a scoped `node --test` or `pnpm exec vitest run`, the Docker tier when
  Docker answers, a fixture you can generate. What is left is `blocked`: a fix that broke the
  static checks twice, an out-of-diff item too large to finish here, a measurement needing a
  deploy (a re-measure of the fence). Give a `reason` and a `step` saying exactly what the task
  agent must do in this task. Any non-quick blocked finding makes the verdict Blocked, the one
  outcome that sends the card back to Executing. It is also the only route to the task agent: the
  board's "Back for revisions" row sends it the whole report but tells it to do the numbered steps
  above `Verdict: Blocked`, so an item that is not a step gets no work.
- **`blocked` with `needsOwner: true`.** The step is one only a person can do: a secret this
  machine cannot be given, a decision only the owner can make (a fence cap, a salt), access that
  does not exist here. The task agent could not do it either, so the card must not go round the
  loop. The script prints `Needs owner: <step>` BELOW `Verdict: Blocked`, which matches neither
  Code Review row, so the card stops in Code Review on this report instead of taking an Executing
  turn that can do nothing. One such step parks the card even with agent steps beside it: the
  person's answer may change them, and this session can finish them once they answer.

A finding is **`quick: true`** when its fix is mechanical, at one site, in a file the change
touched, and needs no new test: a stale comment or doc line, a renamed local, a wrong path in a
message. It resolves like any other finding, is counted on the Summary's "Quick fixes" line with
the fix itself as a row in Changes Applied, and never decides the verdict, even if it ends
`blocked`. It never carries a `decision`, because a choice between valid answers is not
mechanical; the script refuses the pair.

**An architectural refactor spanning several modules is not automatically out of scope.** Judge
it on whether this pass can do it and verify it. If yes, fix it. If it is too large to finish here,
it is a `blocked` finding whose step names the work, so the task agent picks it up in this task.
Nothing leaves this pass as a board card.

### Auto-adding missing tests (coverage holes)

A coverage hole is a finding like any other (category `Coverage`): `fixed` once its test is
written and green, `blocked` only under the rule above. This repo has no dedicated test-writing
agent, so the driver writes the test inline, following `/test`'s "Writing new tests" guidance:
`node:test` with `node:assert/strict` under `kangentic/test/` for our own code, and a vitest file
beside the changed file for Umami source. Run only the new file scoped
(`node --test kangentic/test/<file>.test.mjs`, or `pnpm exec vitest run <path>`) to confirm
green. Never run a full suite; that is `/pull-request`'s job on CI.

The test must assert the post-fix behavior such that reverting the change fails it. Where the
change is localized, briefly toggle the fix to confirm the test goes red, then restore it. If a
hole cannot be pinned without a large new fixture, it is a `blocked` finding whose `step` names
the test to write, not a skip. Never leave a red or skipped test behind.

Tests are committed with the rest of the pass (Step 8); they are new untracked files, so they
always fall on the committable side of the set rule.

## Committing the pass

Step 8, default mode only. The goal is that a finished pass leaves the worktree **clean**, with
its work in one commit whose message says who wrote it, and whose body carries the ledger so the
next pass knows what this one refuted and decided.

### What may be committed

This skill deliberately reviews uncommitted work, so the tree is often already dirty with the task
agent's own unfinished work when the pass starts. A blind `git add -A` would commit that work under
a `refactor(review):` message, which is worse than leaving the tree dirty. So:

> Commit **only** what became dirty during this pass. Never `git add -A`.

Do not try to track "the files the Apply Phase edited"; there is no such value. Use set math over
git state instead, which is provable. Each command is its own Bash call:

1. `git diff HEAD --name-only` - tracked files dirty now.
2. `git ls-files --others --exclude-standard` - untracked files now.
3. `currentDirty` = the union of those two. **Committable = `currentDirty` minus
   `preexistingDirty`**, reading `preexistingDirty` back from
   `.kangentic/REVIEW_PREEXISTING_DIRTY.tmp` rather than from memory. If that file is missing or
   unreadable, do NOT guess and do NOT fall back to `git add -A`: skip the commit and report that
   the pass could not establish what it may safely commit, so the user can stage it themselves.

Anything dirty now that was not dirty at Step 3 is provably this pass's work. The edge cases need
no special handling: a new test file is untracked now and was not before, so it commits; a fix on a
path the task agent had already left dirty is in both sets, so it is excluded; a fix auto-reverted
by the re-check step returns that file to clean and is never committed.

If Committable is empty, there are no files to commit, but the ledger still has to land: see "The
ledger-only commit". If the ledger is empty too, skip the commit and go to the Output Format.

### How to commit

1. Stage each committable path explicitly: `git add <path>`, **one path per Bash tool call**
   (`.claude/rules/bash-single-command.md` forbids chaining).
2. Run `node kangentic/tooling/review-verdict.mjs .kangentic/findings.json --ledger`. It prints
   the `Refuted:` and `Decisions:` lines for the body; if it exits 2, fix the findings file it
   names and run it again. Then write the message to `.kangentic/COMMIT_MSG.tmp` with the
   **Write** tool. Never write to `.git/`; in a worktree `.git` is a file, not a directory.
3. `git commit <path1> <path2> ... -F .kangentic/COMMIT_MSG.tmp` - **pass every committable path
   as a pathspec.** One command with several positional args, so it still satisfies
   `.claude/rules/bash-single-command.md`. Never use `$(...)` or backtick substitution.

   **A bare `git commit -F` here is a real bug, not a shortcut.** With no pathspec, `git commit`
   commits the ENTIRE INDEX. A task agent routinely pauses with work already staged; Step 3
   correctly puts that file in `preexistingDirty` and the set math correctly excludes it, and then
   a bare commit sweeps it in anyway because it was sitting in the index the whole time. As a cheap
   assertion, `git diff --cached --name-only` should equal Committable immediately before you
   commit; if it does not, stop rather than commit.

The message is conventional and the scope is literally `review`: `fix(review):`,
`refactor(review):`, or `test(review):`, picked by primary change type. The body lists what was
fixed, one line per finding, then a blank line, then the `--ledger` output verbatim. The ledger is
how a later pass knows what this one settled (Step 3 reads it back), so it is never trimmed or
wrapped. Never write a bare `#N` in the body: GitHub turns it into a link to an unrelated issue,
and in a fork it can resolve against upstream's tracker.

**Use `review` as the scope even though scope usually names a code area.** A review pass is
routinely spread across every area it reviewed, so no single area scope is honest, and the useful
grouping is which pass produced the commit. It also makes the commit greppable, which both Step 3's
ledger read and `/pull-request` rely on.

### The ledger-only commit

When every fix landed on an already-dirty path and no test was added, Committable is empty, yet the
ledger still has to reach the branch or the next pass re-raises everything this one refuted. Make
an empty commit carrying only the ledger:

`git commit --allow-empty --only -F .kangentic/COMMIT_MSG.tmp`

with the subject `chore(review): record refuted findings and decisions` and the `--ledger` output
as the body. `--only` with no paths commits nothing from the index, so a file the task agent left
staged stays staged. A bare `git commit --allow-empty -F` would sweep the whole index in.

### After the report

If the session continues after the report (the user types "fix this too"), commit everything that
follow-up writes as another `*(review)` commit, using the same set math against the same Step 3
dirty list, and update `findings.json` and the ledger. Fixes a review session wrote and left under
another scope feed the next pass code nobody has reviewed.

**Never push. Never amend an existing commit.** Amending would rewrite the task agent's commit and
claim this pass as part of it, which is the misattribution this design exists to prevent.

### The mixed-authorship case

When a fix lands on a path that was already dirty, that fix stays uncommitted, mixed into the task
agent's work in the same file. The hunks cannot be separated safely, so do not try. Instead the
report must **list those paths by name**: "some fixes left uncommitted" is not enough, because the
next agent inherits a dirty tree and needs to know exactly which files hold two authors' work
before it stages anything.

**The same split can strand a test.** A coverage-hole test is a new untracked file, so it always
falls on the committable side; if the behavior it pins lives in a file that stays uncommitted, the
commit lands a test with no corresponding fix in its own history. The working tree is fine, but
that commit read in isolation is not. When it happens, commit it and say so explicitly: "test
committed without its target fix (see the mixed-authorship list)."

## Output Format

### Findings Table

Every verified finding in one table, sorted by severity, with the status it ended in:

| # | Severity | Category | Location | Finding | Fix | Status |
|---|----------|----------|----------|---------|-----|--------|
| 1 | High | Correctness | `kangentic/sql/rekey-aged-installs.sql:42` | Brief description | What changed and why | fixed |
| 2 | Medium | Performance | `kangentic/compose.yml:138` | Brief description | The option chosen | fixed (decision) |
| 3 | Low | Maintainability | `kangentic/scripts/setup.mjs:10` | Brief description | - | refuted |

#### Severity levels

| Severity | Meaning |
|----------|---------|
| **Critical** | A failing static check, a fence break (swap, a port), a changed `APP_SECRET` or `SALT_ROTATION`, a secret or personal data in a commit, a broken id swap or deletion, security holes |
| **High** | Logic bugs, missing error handling, a change to who counts as a user, an import across the `kangentic/` and Umami boundary |
| **Medium** | Performance issues, convention violations, unclear code |
| **Low** | Style nits, minor duplication, small improvements |

Severity sets how much risk a finding carries and the order you fix things in. It does not decide
whether a finding is fixed: every verified finding is.

### Default-mode report

```
### Changes Applied (N)

| # | File:Line | What changed |
|---|-----------|--------------|

### Tests Added (K)

| # | Test file | Behavior pinned (red-green) |
|---|-----------|------------------------------|

### Refuted (R)

- kangentic/scripts/setup.mjs: a renamed app is created twice - it is found by its pinned id, never by name, pinned by jobs.test.mjs

### Blocked (B)   <- only when B > 0

| # | Location | What this pass tried | Step for a person or the task agent |
|---|----------|----------------------|--------------------------------------|

### Committed

`refactor(review): <subject>` as `<sha>` - P files.

Then the tree status, which is COMPUTED, not boilerplate: print `No uncommitted files.` only when
nothing was left behind. If anything was, print `N file(s) left uncommitted (mixed authorship).`
instead - never print "No uncommitted files" directly above a non-empty list.

Left uncommitted (already dirty before this pass, so they hold two authors' work):
- kangentic/scripts/backup.sh

### Pass record
- Files reviewed: N
- Finders: F (<dimensions>); reads beyond the diff: R (<path: finder, criterion>, or none)

<the output of `node kangentic/tooling/review-verdict.mjs .kangentic/findings.json`, verbatim:
its Summary, its Decisions made list, and its closing block. Nothing follows the closing block.>
```

The closing block reads, for example:

```
1. kangentic/compose.yml:138: re-measure the umami cap against a replay of the busiest day and record the peak
Verdict: Blocked
```

The verdict is below its numbered steps, not above them. That is not cosmetic: the Code Review
column's turn-end automations are Text matches read against the final line of your message, so a
verdict printed above its steps would match nothing and strand the card. The script emits this
order on its own; never reorder it when pasting.

When a step needs a person (`needsOwner`), the block puts that line last instead, which is the same
mechanism used the other way round:

```
1. .github/workflows/kangentic-deploy.yml:0: add the STORAGE_BOX_SSH_KEY secret to the analytics environment
Verdict: Blocked
Needs owner: add the STORAGE_BOX_SSH_KEY secret to the analytics environment
```

Now the final line matches neither Code Review row, so the card stays in Code Review wearing this
report rather than taking an Executing turn that cannot clear it.

Edge cases the report must handle cleanly:
- No diff at all -> short-circuit at Step 3 with "No changes to review."
- Diff exists, zero quality findings -> skip the fix step, but STILL run the coverage pass. With
  no findings at all, `findings.json` has an empty `findings` array and the script prints
  `Verdict: Ready`.
- A fix breaks the static checks -> revert it and try once more with a different fix. If the
  second attempt also fails, the finding is `blocked` and the report shows the error. The
  `staticChecks` check records the final tree, so it is `fail` only when the tree as left fails
  `npm --prefix kangentic run check`.
- Step 4 lint FAILS on a changed file -> include the error verbatim as a Critical finding, fix it
  in the Apply Phase, and re-run `pnpm lint` in Step 7. If it still fails on a changed file,
  `umamiLint` is `fail` and the verdict is Blocked.
- Committable empty at Step 8 -> make the ledger-only commit when the ledger is non-empty, and
  STILL list the mixed-authorship paths and say the worktree was left dirty.
- Committable non-empty while some fixes also landed on already-dirty paths -> emit `### Committed`
  for what did land, and print `N file(s) left uncommitted (mixed authorship)` with the list.
- A Docker test cannot start because Docker is not running -> that is not a finding and not a
  failed check. CI runs it behind this pass; say so in the Summary.

### Review-only-mode footer

When `review-only` is in `$ARGUMENTS`, skip the Apply Phase, the Step 8 commit, and the verdict
script, write no `findings.json`, and emit the legacy footer:

- **Files reviewed:** N
- **Findings:** N critical, N high, N medium, N low
- **Verdict:** **Ship it** / **Minor issues** / **Needs revision**

That mode writes no findings file on purpose: a file an earlier pass left in `.kangentic/` would
otherwise give a verdict for findings this review never raised.

## Allowed Tools

`Bash` (git/npm/pnpm/node/docker only) for pre-flight, diff gathering, the scoped test runs, the
commit, and the verdict script; the `Agent` tool to fan out the read-only `review-finder`
subagents; and `Read`, `Edit`, `Write`, `Glob`, `Grep` for verification and the Apply Phase. No
chained commands. Never `cd <path> && git ...` - use `git -C <path>`.

**No board tools.** A pass files no task, so it holds no `kangentic_*` tool: an out-of-diff item is
fixed here or becomes a `blocked` finding whose step reaches the task agent. Dropping the tool is
what makes that structural rather than a rule to remember.

**No headless `claude`, no `Workflow`.** All orchestration is in-session via the `Agent` tool.

**Commit this pass, and nothing else.** Step 8 commits only what became dirty during this pass.
Never `git add -A`, never touch work that was already uncommitted when the pass started, never
amend, and **never push**.
