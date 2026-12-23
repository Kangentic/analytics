---
description: Cut a versioned release and ship it - promote the changelog, tag kangentic-vX.Y.Z, drive the deploy workflow to green, and verify the heartbeat and the boards in production. This is the Release column skill, run after /merge-pull-request has landed the work on main. Not for landing a change (use /pull-request then /merge-pull-request) and not for a rollback (see "Not this skill" below).
allowed-tools: Read, Glob, Grep, Edit, Write, Bash(git:*), Bash(node:*), Bash(gh:*), Bash(curl:*), mcp__kangentic__kangentic_get_current_task
---

# Release

Cut a versioned release of the Kangentic analytics stack (`kangentic/`) and ship it to
`https://analytics.kangentic.com`. This is the **Release column** skill. It assumes the **Merge
column** (`/merge-pull-request`) already landed the work on `main`.

**Merging does not deploy.** A merge to `main` runs the checks and stops. Only a
`kangentic-vX.Y.Z` tag deploys (`.github/workflows/kangentic-deploy.yml`, environment
`analytics`), so this skill is the one place a change reaches production. Treat it accordingly.

**Our tags are `kangentic-v*`, and every tag lookup here matches that pattern.** This repo is a
fork, and it may carry upstream Umami's own `v*` tags. A tag lookup without the pattern would
name an upstream release as "the last release" and list every upstream commit since as "what
would ship". So every lookup reads `git describe --tags --match 'kangentic-v*'` or
`git tag --list 'kangentic-v*'`, and `kangentic/test/boardTurnEndContracts.test.mjs` fails on
one that does not.

**Every `gh` call here passes `--repo Kangentic/analytics`**, because the GitHub CLI's default
repository in a fork can resolve to umami-software/umami.

**Usage:** `/release [version]`

- `/release` - **picks the next version itself** from what `[Unreleased]` carries, by the rule in
  Step 2, and ships it without asking. This is the default, so the Release column runs end to end
  with nobody at the keyboard. **This skill asks nothing**: it is given no question-asking tool, by
  design. Every point where it used to wait is now either a rule it applies (the version, Step 2;
  the board layout, Step 5a) or a stop that reports and leaves the card in Release.
- `/release 1.1.0` - uses that version instead (still validated against the changelog and
  `kangentic/package.json`)

**User-provided version (if any):** $ARGUMENTS

## Pre-flight Checks

All git commands run from the **current working directory** - never `cd <path> && git ...`. Use
`git -C <path>` to target another directory.

1. **Work from the main checkout, not a worktree.** A release tags `main`; a task worktree is on
   a feature branch. If CWD contains `.kangentic/worktrees/`, derive the project root `<root>`
   (two directories above `.kangentic/worktrees/<slug>/`) and run every git command below with
   `git -C <root>`. Report which path you are operating on.
2. Confirm the checkout is on the source branch: `git -C <root> rev-parse --abbrev-ref HEAD`
   (expect `main`, or `git config kangentic.baseBranch`). If it is not, stop and report - do not
   check out branches on the user's main clone.
3. `git -C <root> status --porcelain` must be empty apart from files this skill is about to
   change. Uncommitted work in the main checkout is a signal something is wrong; report and stop
   rather than sweeping it into a release commit.
4. `gh auth status`. If it fails, stop - this skill drives workflow runs over `gh`.
5. `git -C <root> remote get-url origin` must name `Kangentic/analytics`. If it names
   `umami-software/umami`, stop: the tag would go to the wrong repository.
6. `git -C <root> fetch origin <sourceBranch> --tags` then confirm the checkout is not behind:
   `git -C <root> rev-list --count HEAD..origin/<sourceBranch>` must be `0`. If it is behind,
   `git -C <root> pull --ff-only` first, so the tag includes everything that has landed.

## Step 1 - Confirm there is something to release

1. Compare against the last release:
   `git -C <root> describe --tags --abbrev=0 --match 'kangentic-v*'` for the previous tag, then
   `git -C <root> log --oneline <previousTag>..HEAD` to list what would ship. Cross-check the tag
   list with `git -C <root> tag --list 'kangentic-v*' --sort=-version:refname`. On a first
   release no tag matches: everything of ours on `main` ships, and
   `git -C <root> log --oneline HEAD -- kangentic .claude .mcp.json CLAUDE.md kangentic.json .github/workflows`
   lists it.
2. If that range is empty, cut nothing: `main` is already released. **Then decide the outcome
   line, because an empty range does not by itself mean this card is finished.** An empty range
   says every commit on `main` is inside the latest tag, so work that *is* on `main` has already
   shipped, and work that never landed has not. Tell those apart before printing anything:
   - **The work this card is meant to ship is in the released tag** (confirm it, with
     `git -C <root> log --oneline <tag> --` over the paths or the commits the card is about, or
     its merged PR). Then it shipped, and "Outcome line" below governs as usual against that tag.
     Say plainly that this session cut nothing and name the version the work went out under, so
     "nothing to release" is not read as a failed release.
   - **It is not** (the card's work never merged, or a sibling release swept a partial set).
     Print no outcome line and report, so the card stays in Release. There is nothing to roll
     back, but something upstream did not land and moving the card to Done would bury it.

   This is the one state in the skill where the right answer depends on how the card got here
   rather than on what the commands return. On the relay board this skill was ported from, a
   second `/release` in one session correctly reported "Nothing new to release" and still,
   correctly, printed `Release: shipped`, because its own work had gone out minutes earlier. The
   same output with the work still unmerged would have meant the opposite.
3. Read `<root>/kangentic/CHANGELOG.md`. The `## [Unreleased]` section is what becomes the
   release notes. If it is missing or empty while commits exist, the changelog is behind - write
   the missing entries from the commit range before continuing, in the existing Keep a Changelog
   style (`### Added`, `### Changed`, `### Fixed`), describing operator-visible impact rather
   than restating commit subjects.

## Step 2 - Choose the version

**Pick it yourself and go. Do not ask, with any tool, for the number or to confirm it.** The
number names a deploy the tag push performs either way, so a question here bought no safety over
production: it only parked the card in Release until someone answered. The owner's say over the
number is the `/release <version>` argument, and their say over the release itself is everything
the "Outcome line" section gates. Nothing here is silent: Step 3's commit body and Step 6's
report both name the version and the rule that picked it.

1. Read the current version from `<root>/kangentic/package.json` (the `version` field) with the
   `Read` tool.
2. If `$ARGUMENTS` named a version, that is the version. Validate it in Step 2.4 and skip the
   rule below.
3. Otherwise take the next one from what is actually in `[Unreleased]`. **Read every entry, and
   take the largest bump any single one of them calls for**, highest rule first:
   - a change an operator must act on (a new or renamed secret or variable, a manual step after
     the deploy, a migration that cannot be rolled back) - major bump
   - new boards, panels, jobs or patches with no operator step - minor bump
   - fixes and docs only - patch bump
   - a first release - the version already in `kangentic/package.json`

   The rules are ordered, not weighed: one operator action among twenty fixes is still a major.
   An entry you cannot place is the bump above the one you were going to pick, since under-calling
   a release hides an operator action and over-calling one costs a version number.
4. Confirm the tag for the version you chose is free:
   `git -C <root> tag --list 'kangentic-v<version>'` prints nothing. The tag for the version
   `kangentic/package.json` already holds is expected to exist, since the last release cut it;
   the one you are about to cut is not. **If it is taken, stop**: report the clash, leave the
   card in Release, and print no outcome line. A taken tag for the next version means `main` and
   the tags disagree (the tagged commit is not on `main`, or `package.json` lags the tags), which
   is a state to look at rather than bump past. The same goes for a `$ARGUMENTS` version whose
   tag exists: do not quietly ship a different number than the one you were handed.

## Step 3 - Promote the changelog and sync the version

1. In `<root>/kangentic/CHANGELOG.md`, rename `## [Unreleased]` to
   `## [<version>] - <YYYY-MM-DD>` (today's date).
2. **Insert a fresh empty `## [Unreleased]` heading above it**, so the next change has somewhere
   to land. Forgetting this is the most common miss in this flow.
3. Set `version` in `<root>/kangentic/package.json` to `<version>`. The tag and the package
   version must agree: the runbook and the next release both read the version from there.
4. **Check the notes before tagging:** read the promoted section back and confirm it is
   non-empty and sits directly under the new, empty `## [Unreleased]`.
5. Commit. Write the message with the **Write** tool to the absolute path
   `<root>/.kangentic/COMMIT_MSG.tmp` (`.kangentic/` is gitignored in the main checkout too, and
   Write creates it), stage the two files with
   `git -C <root> add kangentic/CHANGELOG.md kangentic/package.json`, then commit with
   `git -C <root> commit -F <root>/.kangentic/COMMIT_MSG.tmp`. **The message file and the commit
   name the same absolute path, on purpose.** `git -C <root>` changes directory before it reads
   a relative `-F`, while the Write tool resolves a relative path against this session's working
   directory, usually a task worktree: the two would name different files, and the commit would
   fail or pick up a stale message left in the main checkout. Message:
   `chore(release): promote the changelog to <version>`, with a body naming what operators must
   act on and, on its own line, which of Step 2's rules picked the bump and the `[Unreleased]`
   entry that triggered it (or that `$ARGUMENTS` named the version). Nothing else records why a
   release took the number it did. **Never use `$(...)` or backtick substitution** - it triggers a
   safety prompt.
6. Push: `git -C <root> push origin <sourceBranch>`.

This push runs the checks but does **not** deploy. The tag below is what ships.

## Step 4 - Tag and ship

1. `git -C <root> tag -a kangentic-v<version> -m "kangentic-v<version>"`.
2. `git -C <root> push origin kangentic-v<version>`.
3. Find the run:
   `gh run list --repo Kangentic/analytics --workflow kangentic-deploy.yml --branch kangentic-v<version> --limit 1 --json databaseId,headSha,status,conclusion,url`.
   A run takes a few seconds to appear after the push; when the list is empty, run it again.
   Confirm its `headSha` is the tag's commit (`git -C <root> rev-list -n 1 kangentic-v<version>`),
   so you never watch an older run. Then watch it:
   `gh run watch <runId> --repo Kangentic/analytics --exit-status --compact` with the Bash
   `timeout` at `600000` ms. If the timeout fires with the run still going, watch it again.
4. The run delivers the secrets to the box and runs `kangentic/deploy/deploy.sh` there: the volume
   gate, the timers, the image pull, the start, and a health gate that waits for every started
   service. On success, go to Step 5.

**If the run fails, do not retag over it.** Diagnose with
`gh run view <runId> --repo Kangentic/analytics --log-failed`:

- **It failed before the box was touched** (a check, a missing secret, the SSH step): the tag
  points at code or configuration that cannot deploy. Land the fix through the normal board flow
  (`/pull-request`, `/merge-pull-request`), then cut the *next* patch version. Delete the bad tag
  locally and on the remote (`git -C <root> tag -d kangentic-v<version>`,
  `git -C <root> push origin :kangentic-v<version>`) and say so plainly - a tag that never
  shipped is better deleted than left pointing at a failed release.
- **The deploy failed on the box** (the volume gate, the pull, the health gate): **there is no
  automatic rollback.** `deploy.sh` fails with the unhealthy services' logs and leaves the stack
  as it stopped, so production may be down or half updated. Quote the log, report which services
  are up, and stop. Do not retry blindly and do not roll back on your own: the rollback command
  is under "Not this skill", for the person who reads your report.

## Step 5 - Verify it is actually live

A green deploy run is necessary, not sufficient. Confirm the product works:

1. Read the deploy job log and quote the commit it checked out on the box. `compose up`
   recreates only a service whose image or configuration changed, so a release with no change
   under `kangentic/compose.yml` or the files it mounts leaves the running containers as they
   were; that is correct, but say which case happened rather than implying a fresh rollout.
2. `curl -fsS https://analytics.kangentic.com/api/heartbeat` - it must answer 200 (`-f` makes
   curl exit non-zero on an error status). This proves Umami answers through the tunnel. It
   carries no version of ours, so the commit from step 1 is the proof of what runs.
3. `node <root>/kangentic/tooling/verify-release.mjs` - run the main checkout's copy (a task
   worktree has no `.secrets-local/`). It reads the admin password from
   `<root>/.secrets-local/analytics/umami-admin-password.txt` into `UMAMI_ADMIN_PASSWORD` for its
   own process and the view-only key from `<root>/.secrets-local/analytics/mcp-api-key`, never
   prints either, and checks three things:
   - the team's boards, read the way `node kangentic/scripts/setup.mjs --print-boards` reads
     them, deep-equal `BOARD_LAYOUTS`;
   - the view-only `mcp` key can `GET /api/teams/<team>/boards` and sees every board;
   - that key reads every route the dashboard's pages open with, and the agents' SQL has its views
     when it is set up. It prints how long each took and nothing it said: quote the times in the
     report, and add no figure from production to them.

   Exit 0 is a pass. Exit 2 means a secret file is missing: say so, print no outcome line. Exit 1
   names what is wrong, one line each. **Go to Step 5a only when every line is about a board**
   (`board <name>:`, `boards:`, and the hint below them). A line that starts `dashboard:` or
   `mcp key:`, or any other error, is nothing a layout can fix: report it, print no outcome line,
   and apply nothing.

### Step 5a - Apply the board layout, when this release changed it

The deploy never runs `setup.mjs`, so a release that changed `BOARD_LAYOUTS` or `GOALS` in
`kangentic/scripts/setup.mjs` leaves production on the old layout and Step 5.3 exits 1. **Applying
it is pre-approved and this skill does it, without asking** (the owner's standing approval, task
#9). What is *not* approved is overwriting a layout somebody edited in Umami's editor, so the
guard below is what stands in for the question this step used to ask. Run it in order and stop on
the first thing that does not hold.

1. **Only when the commit range touched `BOARD_LAYOUTS` or `GOALS`.** If it did not, the mismatch
   is editor drift on its own: report it, print no outcome line, and apply nothing.
2. Confirm the scripts about to run are the released ones:
   `git -C <root> diff kangentic-v<version> --stat -- kangentic/scripts kangentic/tooling` prints
   nothing. `main` can move after a tag (another session's merge-back), and applying a newer
   layout than the one this tag deployed would put production ahead of its own image. If it
   prints anything, report and stop.
3. **Prove no editor edit would be lost**, by checking production against the *previous* release's
   layout. Use Step 1's `<previousTag>`: a fresh `describe` now returns the tag you just cut.
   - Clear a leftover first, since an interrupted earlier run makes `worktree add` fail and you
     have no `rm`: `git -C <root> worktree remove --force <root>/.kangentic/previous-release` if
     the directory is there, and `git -C <root> worktree prune` if it is not. Both are fine to run
     when there is nothing to clear.
   - `git -C <root> worktree add --detach <root>/.kangentic/previous-release <previousTag>`
     (`.kangentic/` is gitignored).
   - `node <root>/.kangentic/previous-release/kangentic/tooling/verify-release.mjs --admin-password-file <root>/.secrets-local/analytics/umami-admin-password.txt --mcp-key-file <root>/.secrets-local/analytics/mcp-api-key`
   - `git -C <root> worktree remove <root>/.kangentic/previous-release` either way.
   - **Exit 0 means production is exactly the previous release's layout**, so the only difference
     is the one this release introduces and nothing hand-made is at risk. Go on.
   - **Any other exit stops here.** Report what it printed, print no outcome line, and apply
     nothing. A `board` line means somebody changed a board in the editor, which is the case the
     owner did not pre-approve:
     `--update-boards` would erase their work, and `--print-boards` is how it gets kept (the
     README's "Boards").
4. Apply it:
   `node <root>/kangentic/scripts/setup.mjs --update-boards --url https://analytics.kangentic.com --admin-password-file <root>/.secrets-local/analytics/umami-admin-password.txt`
   The two flags exist so this runs with no environment of its own and no secret in the argument
   list. **Never put the password on the command line, and never `export` it**; never pass
   `--mcp-key-out` here, which would mint a second API key.
5. Run Step 5.3 again. It must now exit 0. If it still does not, report and print no outcome line.
6. Say in the report that this release rewrote the boards, and name them from the command's output.

## Step 6 - Report

- The tag, the deploy run's URL, and the commit production now runs.
- **The version, and which of Step 2's rules picked it**, naming the `[Unreleased]` entry that
  triggered that bump, or that `$ARGUMENTS` named the number. Since nobody confirmed it, the
  report is where the owner reads the call back and can disagree with it after the fact.
- What shipped: the commit range since the previous `kangentic-v*` tag, and any operator action
  from the changelog, called out explicitly.
- Which services the deploy recreated, or that it correctly left them running.
- The heartbeat result and the `verify-release.mjs` result. **When Step 5a ran, say so**: that this
  release rewrote production's boards, which ones, and that the previous release's layout was
  confirmed first so no editor edit was lost.
- Only for a run outside the Release column, a reminder to move the task to Done, which triggers
  `cleanup_worktree`. In the Release column the line below moves the card.
- Then, only when "Outcome line" below allows it, the last line of the message, alone:
  `Release: shipped`.

## Outcome line

The Release column's "Finish" turn-end automation (`kangentic.json`) is a Text match on the last
line of your final message, and moves the task to Done when it reads `Release: shipped`. Done
removes the worktree, so the line is a contract: `kangentic/test/boardTurnEndContracts.test.mjs`
fails when this section and that row drift.

This is the only outcome line in the chain that is printed **after** production is already
serving the change, so it reports what happened rather than authorizing it. It says the card's
work is in production under a verified release, which is not the same as "this session cut a
tag": Step 1's empty-range case prints it for a release an earlier turn cut. Print it only when
all of these hold, read against whichever tag carries the work:

- The `kangentic-v<version>` tag exists on `origin` and its `kangentic-deploy.yml` run is green.
- Step 5's heartbeat answered 200 after that run finished.
- Step 5's `verify-release.mjs` exited 0: the boards deep-equal `BOARD_LAYOUTS`, and the `mcp` key
  reads them and the dashboard.
- The work this card is meant to ship is actually inside that tag. Cutting a version is the usual
  proof; when this session cut nothing, Step 1 says how to establish it instead.

If the deploy failed, the heartbeat did not answer, or the verification failed,
print no outcome line. Report what happened and leave the card in Release: production is in a
state a person needs to see, and moving the card to Done would bury it. Rolling back is not this
skill (see below).

## Not this skill

- **Rolling back:** there is no automatic rollback. A person redeploys the previous good tag by
  hand: `gh workflow run kangentic-deploy.yml --repo Kangentic/analytics --ref <previous kangentic-v tag>`.
  A schema migration is one-way, so rolling back across one means restoring the dump taken before
  it (the README's "Backup and restore"). Do not cut a new release to undo one.
- **Redeploying the same version:** the same dispatch with `--ref kangentic-v<version>`. Do not
  retag.
- **Applying a board layout this release did not change:** Step 5a applies the layout only when
  the commit range touched `BOARD_LAYOUTS` or `GOALS`, and only onto the previous release's
  layout. Reconciling an edit somebody made in Umami's editor is a person's job: `--print-boards`
  copies it back into `setup.mjs` (the README's "Boards"). Never `--update-boards` over it.
- **Shipping something not on `main`:** land it first. This skill tags `main` and nothing else.

## Rules

**CRITICAL: No chained commands.** Every Bash call must contain exactly ONE command. Never use
`&&`, `||`, `|`, or `;`. For git commands in another directory, use `git -C <path>` - never
`cd <path> && git ...`. Conventional commit messages. No em-dashes or `--` as punctuation.

**Never fork this skill or spawn a side-check while it is running** (see
`.claude/rules/skill-authoring.md`): it is a gated, mutating workflow that pushes tags and ships
to production, and it needs main-loop visibility and user confirmation.
