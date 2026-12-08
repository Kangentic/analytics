---
description: Create a PR and drive its CI checks to all-green (auto-fixing code and de-flaking/rewriting tests), then stop. Never merges. This is the Testing column skill. Use /merge-pull-request to merge a green PR.
allowed-tools: Read, Glob, Grep, Edit, Write, Bash(git:*), Bash(npm:*), Bash(pnpm:*), Bash(node:*), Bash(gh:*), Agent
argument-hint: [commit message]
---

# Pull Request

Commit, rebase, create a pull request on `Kangentic/analytics`, and drive its CI checks to
all-green. This is the **Testing column** skill: it offloads the test tiers (our static checks,
the Docker stack tests, and Umami's own lint and tests) to GitHub Actions PR checks
(`.github/workflows/kangentic-checks.yml`) instead of running them on the local machine, then
auto-fixes any failures until the PR is green.

It **never merges**. When the PR is green, it ends its turn on `PR: ready to merge`, and the
Testing column's "On to Merge" automation moves the task to Merge, where `/merge-pull-request`
merges it and pulls the result back into the local `main` checkout.

**Every `gh` call here passes `--repo Kangentic/analytics`.** This repo is a fork of
umami-software/umami, and the GitHub CLI's default repository in a fork can resolve to the
parent: an unpinned PR create would open this branch as a pull request on upstream. An upstream
PR is a separate, deliberate step (`CLAUDE.md`, "Upstream"), never part of this skill.

**Usage:** `/pull-request [commit message]`

- `/pull-request` - auto-generates a commit message from the diff
- `/pull-request tighten the backup retention` - uses the provided text as the commit message

**User-provided commit message (if any):** $ARGUMENTS

## Pre-flight Checks

All git commands below run from the **current working directory** - never use `cd <path> &&
git ...` (triggers an unbypassable security prompt). Use `git -C <path>` to target another
directory.

1. **Detect mode:**
   - If CWD contains `.kangentic/worktrees/` - **worktree mode** (the PR workflow below).
   - Otherwise - **main repo mode** (fall back to `/merge-back` behavior, see the note at the
     end).
2. Get the current branch name: `git rev-parse --abbrev-ref HEAD`
   - If `HEAD` (detached) - warn the user and stop.
3. **Worktree mode only:** Derive the project root by walking up from the worktree path - the
   project root is two directories above `.kangentic/worktrees/<slug>/` (strip
   `.kangentic/worktrees/<slug>` from the worktree path).
4. Determine the source branch:
   - **Worktree mode:** `git config kangentic.baseBranch` (fallback: `main`).
   - **Main repo mode:** the current branch.
5. Run `git status --porcelain` to check for uncommitted changes.
6. Verify the GitHub CLI is authenticated: `gh auth status`. If it fails, report it and stop -
   this skill drives PR checks over `gh` and a long monitor loop must not start unauthenticated.
7. Confirm the push target: `git remote get-url origin` must name `Kangentic/analytics`. If it
   names `umami-software/umami`, stop.

Report the mode, branch name, source branch, and working tree status before proceeding.

**Expect a `*(review)` commit, and leave it alone.** `/code-review` commits its own pass under
the `review` scope (`fix(review):`, `refactor(review):`, `test(review):`, or an empty
`chore(review):` that carries only the ledger). Its body holds the `Refuted:` and `Decisions:`
lines a later review pass reads back with `git log --grep="(review)"`, so do not squash, reword,
or drop it: that would delete the record and let the next pass re-raise everything the last one
settled. Git keeps a commit that started empty through a rebase.

**A dirty tree here has two readings, not one.** Either a review pass is still in flight, or it
finished and deliberately left paths it could not separate: a `/code-review` fix that landed on a
path the task agent had already left dirty stays uncommitted by design, and that pass's report
lists those paths by name. Check its report before assuming the tree is unfinished work.

**Main repo mode:** If detected, fall back to `/merge-back` behavior (Steps 0-4 of
`.claude/skills/merge-back/SKILL.md`) and stop. The PR workflow below applies to worktree mode
only.

## Step 0 - Local gate (fast checks only)

The point of this skill is to OFFLOAD the test tiers to CI. Run only the fast, reliable local
gates so a trivially broken push does not waste a full CI round:

1. Run `npm --prefix kangentic run check`. It needs no install: `kangentic/package.json` has no
   dependencies. If it fails, report the failures and stop.
2. **Only when the branch touches Umami source** (any path outside `kangentic/`, `.claude/`,
   `CLAUDE.md`, `kangentic.json` and `.github/workflows/kangentic-*`, read from the union of
   `git diff --name-only origin/<sourceBranch>...HEAD` and `git status --porcelain`):
   1. If `node_modules` is missing at the repository root (a fresh worktree - worktrees do not
      share `node_modules` with the main repo), run `pnpm install --frozen-lockfile` first. If
      it fails with EBUSY, a file is locked by a running process; report it and stop.
   2. Run `pnpm lint`. If it reports errors in a file the branch touched, report them and stop.
   3. Run the vitest file beside each touched source file, scoped:
      `pnpm exec vitest run <path to its .test.ts>`. If one fails, report it and stop.

Do NOT run `npm --prefix kangentic run test:compose` or `test:jobs` locally - they need Docker,
and CI owns them. (`/test` is still available for a manual local run when you want it.)

## Step 1 - Commit Changes

If there are uncommitted changes (non-empty `git status --porcelain` output):

1. Show the user `git status` and `git diff --stat` for a summary of changes.
2. **Determine the commit message:** same rules as `/commit` Step 2.
3. **Update documentation before staging** - targeted anchor check
   (`.claude/rules/docs-stay-in-sync.md`):
   a. Identify changed anchor files: `kangentic/compose.yml`, `kangentic/scripts/setup.mjs`
      (`BOARD_LAYOUTS`, `GOALS`), `.github/workflows/kangentic-*.yml`.
   b. If none changed, skip to step 4.
   c. Read `kangentic/README.md` and the header of `kangentic/compose.yml`; verify every
      variable, secret, board, goal, workflow or tag the diff added, removed, or changed is
      reflected in the README's secrets and variables table, its "Boards" and "Deploy"
      sections, and the compose header's `.env` list. Fix any gap inline with `Edit`. This is a
      small, fast check done directly (no dedicated doc-auditor agent in this repo).
4. Stage changes: `git add -A`
5. Write the commit message using the **Write tool** to the relative path
   `.kangentic/COMMIT_MSG.tmp` (resolved from CWD - do NOT resolve an absolute path, do NOT use
   the system temp directory). `.kangentic/` is gitignored, so `git add -A` won't stage it and
   no cleanup is needed. Then commit: `git commit -F .kangentic/COMMIT_MSG.tmp`
   **Never write to `.git/`** - in worktrees `.git` is a file, not a directory.
   **Never use `$(...)` or backtick command substitution** - triggers a safety prompt.

If the working tree is clean, skip to Step 1.5.

## Step 1.5 - Compute the clean PUBLIC branch name (never rename the local branch)

The local branch and the worktree folder together encode Kangentic's session identity, so we
NEVER rename the local branch. Push the unchanged local branch to a clean remote name and open
the PR from that.

1. `<type>` = the conventional prefix of the Step 1 commit message (`feat`, `fix`, `chore`, ...).
2. `<desc>` = a clean kebab slug of the work. Resolve the task with
   `kangentic_get_current_task` (pass the worktree cwd + the local branch) and slugify its
   TITLE: lowercase, words joined by single hyphens, drop filler, cap to ~4-5 meaningful words.
   If `$ARGUMENTS` supplied a name, prefer it (strip a leading `<type>/`).
3. `<branch>` = `<type>/<desc>` (e.g. `fix/goal-rename-lookup`).
4. RESUMING: if the task already has a PR (`task.pr_number` set, or you previously pushed a
   remote branch for it), reuse that existing remote name as `<branch>`.

## Step 2 - Fetch Latest Source Branch

Run: `git fetch origin <sourceBranch>`

## Step 3 - Rebase onto Source Branch

Run: `git rebase origin/<sourceBranch>`

**If conflicts occur:** show conflicting files (`git diff --name-only --diff-filter=U`), ask
the user to resolve or abort, and follow their choice.

## Step 4 - Push the Branch

Run: `git push origin HEAD:<branch> --force-with-lease`

`--force-with-lease` is safe here (a personal worktree branch) and required after a rebase. If
it fails because someone else pushed to the branch, report it and stop - never bare `--force`.

## Step 5 - Create the Pull Request

1. **Determine PR title:** the first line of the most recent commit.
2. **Determine PR body:** save a rich, reviewer-facing body to `.kangentic/PR_BODY.tmp` with
   the Write tool (avoids shell escaping).

   **First read what the earlier columns left you, and carry it in rather than over it.** An
   Executing agent that surveyed more than it fixed records the rest, and two places hold it: the
   task description's `## Recorded, not fixed` section (read it with
   `kangentic_get_current_task`), and a draft an earlier turn may already have written to
   `.kangentic/PR_BODY.tmp` itself. Reproduce either under a `## Recorded, not fixed` heading of
   its own, below `## Tests`. Dropping it loses the half of the task that was a survey, and
   nothing else in the repository keeps that list. It carries no production figure, install id or
   User-Agent; if it does, leave those out.

   Sections:
   - `## What` - what changed.
   - `## Why` - the motivation. Link any related issue with a closing keyword, written as
     `Kangentic/analytics#N`: a bare `#N` in a fork can resolve against upstream's tracker.
   - `## How` - the approach and trade-offs.
   - `## Breaking changes` - any behavioral/config change requiring operator action (a new
     secret, a manual step after deploy); otherwise `None`.
   - `## Tests` - how it is verified.
   - `## Recorded, not fixed` - the carried-over list above, when there is one. Leave the heading
     out entirely when there is not.
   - Footer: `Generated with [Claude Code](https://claude.com/claude-code)`
3. Run: `gh pr create --repo Kangentic/analytics --base <sourceBranch> --head <branch> --title "<title>" --body-file .kangentic/PR_BODY.tmp`
4. Confirm the URL it prints starts with `https://github.com/Kangentic/analytics/pull/`. If it
   names any other repository, stop and report it: the PR landed in the wrong place.

**If PR creation fails because one already exists:** run
`gh pr view <branch> --repo Kangentic/analytics` and proceed to Step 5b with the existing PR.

## Step 5b - Link the PR to the task

1. Extract the PR URL, parse the PR number.
2. Find the task with `kangentic_get_current_task` (pass the worktree cwd + the local branch).
3. Call `kangentic_update_task` with the task ID, `prUrl`, and `prNumber`. Required, not
   best-effort - retry if it fails.

**If the kangentic MCP is unavailable:** keep going (the PR is created and pushed); retry the
link once the MCP is back, or report the PR number prominently so the user can link it in-app.

## Step 6 - Monitor checks until green

1. Watch the PR head:
   `gh pr checks <branch> --repo Kangentic/analytics --watch --fail-fast --interval 30` with the
   Bash tool `timeout` set to `600000` ms (its max).
2. Expect a non-zero exit while checks are unfinished (the checks command returns exit code
   `8`). Read the printed rows to decide, don't treat this as a tooling failure.
3. Interpret the result:
   - **All checks passed:** go to Step 7 (report success).
   - **A check failed:** go to Step 7b (auto-fix).
   - **The 10-minute timeout fired with checks still only pending:** re-run the same `--watch`
     command. Only when there is no forward progress across two consecutive full watches, go to
     Step 8b (escalate).

## Step 7 - Report (success)

The PR is green. Report:
- PR URL (with link) and branch name.
- Number of commits, and any test written or rewritten in Step 7b.
- "All checks green."
- The last line of the message, alone: `PR: ready to merge`. On the board that moves the task to
  Merge, where `/merge-pull-request` merges it. Outside the Testing column nothing reads the line,
  so the user moves the task.

**Do NOT merge.** Merging is `/merge-pull-request`'s job.

## Step 7b - Auto-fix loop (max 3 rounds, fully automatic)

Do NOT pause to ask. Each round, diagnose every failing check and fix it, then push and
re-monitor. Hard cap: 3 rounds. After the 3rd unsuccessful round, go to Step 8b.

For each round:

1. Pull the failure detail: `gh run view <run-id> --repo Kangentic/analytics --log-failed`.
2. Classify each problem by the job that failed ("Umami image", "Check analytics stack",
   "Board contracts", "Umami source") and act automatically:
   - **"Umami image" failed on its last step, "compose.yml pins this image"** (the branch
     changed Umami source, so `kangentic/compose.yml` still pins the image built from the old
     source): expected, not a regression. The job already built and pushed the image for this
     source, and its failed log ends on the line to pin,
     `image: ghcr.io/kangentic/analytics:<version>-<hash>@sha256:<digest>`. Copy that line over
     the `image:` of the umami service in `kangentic/compose.yml` with `Edit`, touching nothing
     else, and commit it alone as `chore(image): pin our image for this Umami source`. A commit
     that changes only `kangentic/` keeps the source hash, so the pin it carries stays right.
     This costs one round, and "Check analytics stack" (skipped while the pin was stale) then
     runs against the new image. Any other "Umami image" failure (the build, the GeoLite2
     database, the source label) is a real problem: diagnose it like any other.
   - **"Umami image" failed with `could not tell whether <image> exists`**: the registry lookup
     failed (a timeout, a 5xx, a rate limit), and the build step stopped rather than build over
     an image it could not see. Change no code: rerun the failed jobs with
     `gh run rerun <run-id> --repo Kangentic/analytics --failed`, and count it as this round.
   - **Real regression** (the code is wrong): fix the code with `Edit`.
   - **Broken or wrong test** (the code is right, the assertion is stale): fix the test
     directly. Our tests are `node:test` files under `kangentic/test/`; Umami's are vitest files
     beside the source they cover.
   - **Flaky test** (fails intermittently): a Docker stack test that raced a service should wait
     on a condition (a health check, a row count) rather than a fixed delay. Rewrite it that way
     rather than accepting the flake. If genuinely unsalvageable, remove it with an explicit
     justification in the commit body.
   - **Upstream failure** (an "Umami source" failure in a file this branch did not touch, which
     also fails on `main`): not this branch's to fix. Note it for Step 8b rather than patching
     upstream code inside an unrelated PR.
3. If the coverage of a genuinely new behavior is missing (not just a broken existing test),
   write the missing test inline yourself, scoped to the affected file(s), and run it locally
   (`node --test kangentic/test/<file>.test.mjs`, or `pnpm exec vitest run <path>`) before
   pushing. A Docker stack test cannot run without Docker; push it and let CI run it.
4. Commit the fixes (conventional message via `.kangentic/COMMIT_MSG.tmp`), then push:
   `git push origin HEAD:<branch> --force-with-lease`.
5. Return to Step 6 to re-monitor.

## Step 8b - Escalate (after 3 rounds, or stuck checks)

Stop. Do not start a 4th round and do not `--admin` bypass. Leave the PR open, pushed, and with
no half-finished rebase. Report concrete, learned recommendations so a human can finish
quickly: for each still-failing check, the classification, what each round tried, and the root
cause as far as determined. Then the last line of the message, alone: `PR: blocked`. The task
stays in Testing for a human.

## Outcome line

The Testing column's "On to Merge" automation (`kangentic.json`) judges the last line of your
final message each time a turn ends, and moves the task to Merge when it reads
`PR: ready to merge`. The line is a contract, so this section and that row change together:
`kangentic/test/boardTurnEndContracts.test.mjs` fails when they drift.

- `PR: ready to merge` comes only from Step 7, with every check green.
- `PR: blocked` comes only from Step 8b.
- Every other stop prints no outcome line, which leaves the card in Testing for a person. Each
  one still ends a turn, so the automation still reads the last line: the Step 0 check or lint
  failure, a failed `gh auth status`, a detached HEAD, an `origin` that is not
  `Kangentic/analytics`, a Step 3 rebase conflict, and a push the lease rejects.

The `PR:` prefix marks a pull-request outcome, shared with Merge's `PR: merged` and
`PR: checks red`. Code Review ends on `Verdict: Ready` and Release on `Release: shipped`: a
separate token per column keeps each Text match readable on its own.

## Rules

**CRITICAL: No chained commands.** Every Bash call must contain exactly ONE command. Never use
`&&`, `||`, `|`, or `;`. For git commands in another directory, use `git -C <path>` - never `cd
<path> && git ...`. Conventional commit messages. No em-dashes or `--` as punctuation.

**Never fork a side-check while this skill is active.** A `subagent_type: "fork"` agent
inherits the full conversation context, including these very instructions. To check on a
background agent, wait for its natural completion notification instead of spawning another
agent.
