# Kangentic analytics (a fork of Umami)

`Kangentic/analytics` is a **public fork of [umami-software/umami](https://github.com/umami-software/umami)**,
forked at v3.5.1, that runs Kangentic's own usage analytics (the desktop app, kangentic.com and
the mobile app) at `https://analytics.kangentic.com`. It is MIT licensed, like the project it
forks.

**What is ours, and what is upstream's:**

- **Ours:** `kangentic/` (the analytics stack, its runbook, changelog, tests and tooling), plus
  this `CLAUDE.md`, `.claude/`, `kangentic.json` (the board), and the
  `.github/workflows/kangentic-*.yml` workflows.
- **Upstream's ("Umami source"):** every other path. Next.js, TypeScript, pnpm, biome lint,
  vitest. Our own patches may change it, under the rules in "Upstream" below.
- **The dashboard is ours too, inside Umami source** (see "The dashboard" below). It is a product
  of this fork, not a patch: it is not opt-in, not meant for upstream, and not one of the patches
  "Upstream" lists.

It is registered as its own Kangentic project, with its own board, worktrees and skills, ported
from the sibling `kangentic-relay` repo. Full operator runbook: [kangentic/README.md](kangentic/README.md).

## Next to the relay

The stack runs on the relay's Hetzner box, and **the server is the only thing the two share.**
Analytics is its own compose project (`analytics`), its own box user (`analytics`), its own
directories under `/opt/analytics`, its own Hetzner Volume, its own CI key forced to its own
wrapper, and its own GitHub environment (`analytics`). Nothing here reaches the relay, and
nothing the relay does reaches here: a relay deploy never names an analytics container, an
analytics deploy never names a relay one, and every analytics container sits inside a hard
memory fence so the kernel kills analytics before it ever touches the relay. The README's "Next
to the relay" section lists what holds each direction.

## Project Structure

```
kangentic/
  compose.yml         # the stack: db, umami, tunnel, and the one-shot jobs service; the fence
  umami/en-GB.json    # label file ("app" for "website", "Users" for "Visitors"), generated
  deploy/             # the CI key's forced-command wrapper, and the on-box deploy.sh
  systemd/            # nightly backup and monthly 13-month id swap timers
  scripts/            # backup, restore, rekey, delete-install, strip-version-prefix (bash); setup, replay, rename (node)
  sql/                # read-only role, the agents' SQL login and views, id swap, delete one install, their identity guard; version title strip
  test/               # node:test: boards, board contracts and the dashboard's ids (no Docker); compose and jobs (Docker)
  tooling/            # bash-guard hook, review-verdict, verify-release, umami-image and preview scripts, shared lib
  package.json        # version source; scripts check, test:compose, test:jobs; no dependencies
  README.md           # the operator runbook
  CHANGELOG.md        # Keep a Changelog; /release promotes [Unreleased]
.claude/              # skills, rules, the review-finder agent, the Bash hook
kangentic.json        # the board: columns, automations, Text-match outcome lines
.github/workflows/
  kangentic-checks.yml   # jobs "Umami image", "Check analytics stack", "Board contracts", "Umami source"
  kangentic-deploy.yml   # on a kangentic-v* tag, or by hand (workflow_dispatch); environment analytics
  kangentic-monitor.yml  # the public heartbeat check
```

`setup.mjs` defines `BOARD_LAYOUTS` and `GOALS`, the source of truth for the four team boards.

## The dashboard

`/insights/website`, `/insights/desktop` and `/insights/mobile`, which `/` opens. The README's "The
dashboard" and "MCP" sections define every number, the API, layouts and the agents' SQL.

```
src/app/(insights)/           # the pages: own root layout, plain React, CSS modules, SVG charts
src/app/api/insights/         # the routes; schemas.ts is the one source of the page's types and the API
src/lib/insights/             # apps, dimensions, panels (the registry and default layout), ranges, cache, SQL limits
src/queries/sql/insights/     # one query per view
packages/mcp/src/tools/dashboard.ts   # the agent tools, over the same routes
```

- **The pages stay light.** Nothing under `(insights)` imports Zen, chart.js, next-intl, zod or
  `src/components`. The target is 200 KB of gzipped JavaScript, and it stood at 170 on 2026-12-22.
- **A panel is one entry in `src/lib/insights/panels.ts`.** Saved layouts are lists of its ids, so
  keep an id once it has shipped: renaming one drops it from every saved layout.
- **Check access before the cache.** `cached` knows nothing of who asks. Someone without access
  gets 403, never 401, which the page takes as signed out.
- **A new event property needs three lists:** `src/lib/insights/dimensions.ts`, the partial index
  (a new migration; `scope.test.ts` fails without it), and `kangentic/sql/agent-role.sql` if agents
  may read it in SQL. Error text, paths and anything a person typed stay off the last one.
- **A changed route or schema** needs `scripts/generate-openapi.ts`, then
  `scripts/generate-api-client.ts` (through `pnpm exec tsx`), then the `packages` rebuilt. CI checks
  the first two.

## Commands

- `npm --prefix kangentic run check` - the static checks: board layouts, board contracts, the
  verdict script, the image-name tool, what a public run log can show (workflow variables
  against their allowlist and the README's table), the preview script's rules, and that the
  dashboard and `setup.mjs` name the same apps. No Docker, no
  install (`kangentic/package.json` has no dependencies).
- `npm --prefix kangentic run test:compose` - the fence and label-file invariants (Docker).
- `npm --prefix kangentic run test:jobs` - backup, restore, id swap, deletion and `setup.mjs`
  against a throwaway stack (Docker; see the README's "Testing" for Docker Desktop).
- `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm test` - upstream's own install, biome
  lint and vitest suite, for a change to Umami source. Worktrees do not share `node_modules`.
  - **pnpm runs at the version `engines.pnpm` in `package.json` names**, which an Umami upgrade
    can raise. An older global pnpm refuses every command with `ERR_PNPM_UNSUPPORTED_ENGINE`, so
    run it as `corepack pnpm@<that version> <command>` (`npx pnpm@<version>` can fail on
    Windows).
  - `pnpm test`'s `pretest` calls the global pnpm again. Run its steps directly instead:
    `prisma generate` with any `DATABASE_URL` set (CI uses a dummy), then `pnpm exec vitest run`.
    `src/app/mcp/route.test.ts` also needs the workspace packages built:
    `pnpm --filter "./packages/**" -r build`.
- `node kangentic/tooling/review-verdict.mjs <findings.json>` - the `/code-review` verdict.
- `node kangentic/tooling/verify-release.mjs` - the production board, key and dashboard check `/release`
  runs; reads `.secrets-local/analytics/` and never prints it.
- `node kangentic/tooling/umami-image.mjs expected` - the name of our image for this checkout's
  Umami source (`pinned`, `check-tag`, `verify` and `label` are the checks CI runs on it).
- `node kangentic/tooling/preview.mjs up|wait|boards|stop` - this checkout's Umami in dev mode
  on a copy of production's newest nightly dump, with this checkout's boards;
  `http://localhost:7350/_preview` opens the desktop dashboard, signed in. The `/preview` skill drives it
  (Docker, and `ssh relay-prod` for three read-only commands). Never run `setup.mjs` against the
  copy by hand: with `UMAMI_URL` unset it targets port 3310, production's port forward.

The Docker tiers are CI's job; Docker Desktop is optional on a workstation.

## Upstream

- **Upstream's own workflows are disabled in this fork.** Only the `kangentic-*` workflows run.
- **An Umami upgrade** merges the next upstream release tag from the `upstream` remote
  (umami-software/umami) into `main`, then follows the README's "Upgrade" checklist (backup,
  migrations, pin our image, label file, identity guard, boards, re-measure the fence).
- **Our patches to Umami source** stay upstreamable: small, opt-in behind an environment flag
  whose default is upstream's behavior, with a vitest test beside the changed file. Never mix a
  patch and a change under `kangentic/` in one commit. Today there are thirteen:
  `SESSION_FROM_DISTINCT_ID` (`src/lib/collection-session.ts`, umami-software/umami#4860); the
  board metrics bars' `metrics` field (`boardComponentRegistry.tsx`, umami-software/umami#4856),
  which is opt-in per panel rather than by flag; the board app badge's link to its app's page
  (`BoardEntityBadge.tsx`, umami-software/umami#4862, an issue with no PR yet), always on, with no
  flag by the owner's call; a board's `entityBoards` parameter (`BoardViewColumn.tsx`,
  `src/lib/boards.ts`), which sends that badge to another board instead, opt-in per board, with
  no upstream issue yet. It edits lines the badge link added, so it cherry-picks only after it.
  The fifth is a list table's `showUniqueBadge` (`src/components/metrics/ListTable.tsx`), a grey
  Unique pill beside the count header, opt-in per panel. It is fork-only by the owner's call: no
  upstream issue, card or PR. The sixth is a Goal card's `showName` (`Goal.tsx`, `BoardGoal.tsx`
  under `src/app/(main)/websites/[websiteId]/(reports)/goals/`), which hides the card's own name
  under a board panel titled with it, opt-in per panel like the metrics bars' `metrics`, with no
  upstream issue yet. The seventh is the event metrics bar's `showLabels`
  (`src/app/(main)/websites/[websiteId]/events/EventsMetricsBar.tsx`), which hides its tile labels
  under a board panel titled with the one metric it shows, opt-in per panel the same way, with no
  upstream issue yet. It edits lines the metrics bars' `metrics` field added, so it cherry-picks
  only after that one. The eighth is the same bar's `framed`, with `padded` on
  `src/components/metrics/MetricCard.tsx`, which drops the bar's own box and its card's padding
  inside a board panel, opt-in per panel the same way, with no upstream issue yet. It edits lines
  both `metrics` and `showLabels` touched, so it cherry-picks only after those two. The ninth is
  board sections, a board's `sections` and each row's `sectionId` (`src/lib/types.ts`,
  `src/lib/boardSections.ts`, `getBoardEntityIds` in `src/lib/boards.ts`, and `BoardViewBody.tsx`,
  `BoardViewRow.tsx` and `BoardViewSection.tsx` under `src/app/(main)/boards/[boardId]/`), which
  set a run of rows apart in one container headed by its title or entity, opt-in per board, with no
  upstream issue yet. It stacks on no other patch and applies to upstream as it stands, its tests
  in a follow-up commit that finds a badge by name rather than as a link, which a port takes with
  it. The editor has no control for sections yet: an upstream PR would need one, since a row moved
  out of a run there splits its section. The tenth, fork-only like the badge link it extends,
  links a section's heading where its entity's badge would (`BoardViewSection.tsx`,
  `useBoardEntityHref` in `BoardEntityBadge.tsx`), and cherry-picks only after the badge link,
  `entityBoards`, the badge-shrink fix (whose `Link` line it rewrites) and sections.
  The eleventh is `SESSION_FILL_REGION` (`src/queries/sql/sessions/createSession.ts`, its vitest
  beside it), which lets a session recorded without a region take the first one a later event
  brings from its own country, opt-in by flag, with no upstream issue yet (task #10; see "Ask
  before filing more"). Unset, the statement is upstream's byte for byte. It stacks on no other
  patch, though it matters most beside `SESSION_FROM_DISTINCT_ID`, whose sessions last as long as
  the install.
  Two layout fixes are always on, with no flag, since a flag whose default keeps the defect helps
  no one, and neither has an upstream issue yet: a panel's badge never shrinks beside a wrapping
  title (`BoardViewColumn.tsx`, `BoardEntityBadge.tsx`), which edits lines both the badge link and
  `entityBoards` touched, so it cherry-picks only after those two; and a metrics table row's label
  track has a zero minimum, so a long label truncates inside a narrow panel (`ListTable.tsx`). That
  one edits the header line the fork-only `showUniqueBadge` patch rewrote, so an upstream port
  applies it to stock's `'1fr 100px'` instead.
- **Production runs our own image**, `ghcr.io/kangentic/analytics:<version>-<source hash>`,
  named after a hash of the Umami source with our own paths left out
  (`kangentic/tooling/umami-image.mjs`). A change to Umami source turns the PR's "Umami image" job
  red once: the job builds and pushes the new image, then prints the line to pin in
  `kangentic/compose.yml`, and a commit that changes only `kangentic/` pins it (`/pull-request`
  does this). The deploy refuses a stale pin. Runbook: `kangentic/README.md`, "Our image".
- **An upstream PR is a separate, deliberate step, never part of the board's flow.** Cut a branch
  from upstream's `dev` (`git fetch upstream dev`, then a branch from `upstream/dev`), cherry-pick
  only the patch, and open it with `gh pr create --repo umami-software/umami --base dev`: their
  CONTRIBUTING sends every PR to `dev`. **Never push `kangentic/`, `.claude/`, `CLAUDE.md`,
  `kangentic.json` or a `kangentic-*` workflow in an upstream PR.**
- **Upstream PRs run from the `umami` Kangentic project, not this board.** That project is a
  second clone of this repository, kept on `dev` tracking `upstream/dev`, so its working tree is
  pure Umami and none of the fork's own paths are tracked in it. It is a separate project for two
  reasons: a task owns exactly one PR (`prUrl`), so each upstream PR needs its own card, and
  `kangentic/test/boardTurnEndContracts.test.mjs` fails on any `gh pr` call under
  `.claude/skills/**` that does not name `Kangentic/analytics`, so no column on this board could
  open one. Its columns are **To Do, Prepare, Open PR, Review, Done**, with no Merge and no
  Release: upstream merges, and nothing there deploys.
- **File an upstream card with `kangentic_create_task` and `project: "umami"`**, from a session on
  this board. The card is a port of a patch that already shipped here, not an implementation, so
  that board has no Planning or Executing column. When a patch turns out not to be upstreamable as
  it stands, the reshaping lands **here** first, so the fork keeps carrying the upstreamable
  version; fixing it only on the PR branch is how a patch and its tests drift apart.
  Prepare's only input is the card's description (`{{task_xml}}`), so a description missing any of
  these produces a wrong branch: the patch commits on `main` **oldest first, by SHA** (Prepare
  cherry-picks in that order); the Umami source files it touches; the upstream issue or PR if one
  exists; whether it is opt-in or changes a default; and any patch it stacks on, since a dependent
  patch cherry-picks only after the one it builds on.
- **Ask before filing more.** umami-software/umami#4866 asks the maintainers whether app support
  (desktop, mobile) is a direction they want at all. Until that has an answer, prefer adding to
  that thread over opening new upstream PRs: the fork is a fine home for a patch upstream does not
  want.
- **Every board skill pins `gh` to `--repo Kangentic/analytics`.** The GitHub CLI's default
  repository in a fork can resolve to the parent, so an unpinned `gh pr create` would open the
  PR upstream. `kangentic/test/boardTurnEndContracts.test.mjs` fails on an unpinned call.
- **Our tags are `kangentic-vX.Y.Z`.** The fork may carry upstream's `v*` tags, so every tag
  lookup matches `kangentic-v*` (`git describe --tags --match 'kangentic-v*'`).

## Invariants (load-bearing)

- **The fence.** Every analytics service keeps a hard `mem_limit` with `memswap_limit` equal to
  it (no swap), `oom_score_adj` 1000, a low `cpu_shares`, and no `ports:`. Caps change only with
  a re-measure and the owner (the README's "The fence").
- **`APP_SECRET` and `SALT_ROTATION` never change.** `UMAMI_APP_SECRET` seeds every session id
  and `SALT_ROTATION` is a fixed salt; a new value of either splits every user once.
- **The 13-month id swap stays correct**, and the identity guard keeps failing on any table or
  column carrying a session, visit or distinct id that the jobs do not handle.
- **No personal data in a commit.** This is a public repo: no secret, key, server address, or
  real install id, address, User-Agent or event payload. Its run logs are public too: anything
  that names the box or the Storage Box is a GitHub secret, never a variable, because only
  secrets are masked (`kangentic/test/workflowExposure.test.mjs`).
- **`kangentic/` and Umami source never import each other.** They meet over HTTP and the
  database only. What both must know, such as the app ids, is written twice, and
  `kangentic/test/insights.test.mjs` fails when the copies differ.
- **An agent's SQL sees named columns only.** `kangentic/sql/agent-role.sql` lists each column and
  property an agent may read. Never select `*` there, and never grant the role anything outside the
  schema `agent`. `jobs.test.mjs` fails when an id or a hidden property gets out.

## Conventions

**Always-on rules** (loaded every session, `.claude/rules/`):
- `bash-single-command.md` - one command per Bash tool call; no `&&` `||` `|` `;` or redirects;
  `git -C <path>`, `npm --prefix kangentic run <script>`.
- `text-formatting.md` - no em-dashes (U+2014) or `--` as punctuation in authored text.
- `no-personal-info.md` - no usernames, emails, machine paths, secrets or analytics data in
  committed files (the repo is public).
- `skill-authoring.md` - when to fork a skill (never, today), why a fan-out gets a dedicated
  read-only agent with its model and effort pinned, and why every `gh` call names the fork.

**Path-scoped rules:**
- `docs-stay-in-sync.md` - variables and secrets, boards and goals, workflows and the tag format
  stay reflected in `kangentic/README.md` (`kangentic/compose.yml`,
  `kangentic/scripts/setup.mjs`, `.github/workflows/kangentic-*.yml`).

Umami source follows upstream's own style (biome, TypeScript as upstream writes it). Our own code
under `kangentic/` uses full, descriptive names, never shorthand.

### Workflow

- **Landing changes goes through a PR by default.** The board drives it: the **Testing** column
  runs `/pull-request` (commit, branch, push, create the PR on `Kangentic/analytics`, drive CI to
  green), the **Merge** column runs `/merge-pull-request` (merge, pull back to local `main`), and
  the **Release** column runs `/release` (pick the version, promote the changelog, tag
  `kangentic-vX.Y.Z`, drive the deploy workflow to green, verify the heartbeat and the boards).
  For a deliberate direct quick-push, use `/merge-back`.
- **Design is a person's gate, and most analytics work skips it.** The **Design** column sits
  between To Do and Planning for the task whose result someone looks at: an Umami board layout,
  or a change to Umami's UI. The task's agent draws nothing there: it opens the real page in the
  task's Browser pane (`/preview`, or production `https://analytics.kangentic.com`), sends the
  task's **Design agent** one brief, and writes no feature code and no commits. The Design agent
  draws the canvas, which is kept in the project under the gitignored `.kangentic/artifacts/`, and
  the owner reviews it and leaves notes in the task's Artifacts view. The canvas carries made-up
  numbers, never production's. `kangentic.json` names no `serve` command on purpose: Kangentic
  would run it each time a Design agent starts, and `/preview` pulls production's backup. Design is
  the one column no agent line moves a card forward out of: the only way on is the owner dragging
  the card or sending a message that **starts** with the sign-off (`signed off`,
  `the design is approved`), read by the "On to Planning" row's Text match on the **owner's
  message** rather than the agent's last line
  (`"condition": { "text": { "from": "user", "patterns": [...] } }`).
  The agent's one outcome line, `Design: shelved`, sends the card back to To Do.
  **A task labelled `ui` goes To Do -> Design, not To Do -> Planning.** Nothing enforces it: To Do
  runs only a notify or a webhook on enter and no turn-end rows, so no automation can route a card
  out of it. Design is where the owner's sign-in, screens and layout calls belong, because it is
  the one column built to wait on a person. Task #9 skipped it and spent 44 of its 83 idle minutes
  waiting on the owner from Planning instead: 30 on an `AskUserQuestion` about a row layout, 14 on
  a sign-in to production.
- **The board advances itself, on the last line of each turn.** Every column's
  "On agent turn end" rows in `kangentic.json` are Text matches read against the final line of
  the agent's message, so a card walks Executing -> Code Review -> Testing -> Merge -> Release ->
  Done without anyone dragging it. The lines are a contract, not prose:
  `Design: shelved`, `Findings: applied`, `Needs owner: <what you need>`, `Verdict: Ready` /
  `Verdict: Blocked`, `PR: ready to merge`, `PR: merged`, `PR: checks red`, and
  `Release: shipped`.
  `kangentic/test/boardTurnEndContracts.test.mjs` fails when a skill and the row that reads it
  drift apart, because nothing else would: a drifted card simply waits in its column forever.
  **Only the last line decides**, which is why `kangentic/tooling/review-verdict.mjs` prints the
  blockers above the verdict. Printing no outcome line, or deliberately ending on a line no row
  matches, is how a skill leaves a card where it is for a person: `/code-review` does the latter
  with its `Needs owner:` line.
- **`Needs owner:` is how Executing holds its own card.** Ending an Executing turn on a line that
  starts `Needs owner:` and says what is needed keeps the card in Executing and stops the "Apply
  findings" nudge, whose Text match is the single negated pattern `!Needs owner*`. Use it when the
  task cannot go on until the owner acts (a release, a sign-in, access) or when a step is left that
  only they can settle. A question that can be settled by taking the recommended option is not a
  wait, and neither is a decision the owner already made. **Without it, Executing cannot hold a
  card**: the nudge fires on every other final line and asks for `Findings: applied`, so the next
  turn advances the card whether or not the work is done. That is how task #9 reached Code Review
  twice with its plan's last step still open. The nudge carries a Condition, so Kangentic's own
  hold on `Needs owner:` (which spares only a row with no Condition) no longer covers it: the row's
  own pattern is what keeps it off the line.
- **Planning approves its own plans.** The Planning column carries
  `"planApproval": "automatic"`, so a card that finishes planning moves itself to Executing
  (`planExitTarget`) instead of waiting on someone in the agent's terminal. Only the plan prompt
  is answered: a question the planning agent asks still waits for a person.
- **Merging ships, by way of the board.** A merge to `main` only runs the checks, and only a
  `kangentic-vX.Y.Z` tag deploys, but the Merge column advances a merged card (`PR: merged`)
  straight to Release, so in practice landing work releases it and deploys analytics. `/release`
  is the only skill here that reaches production. There is **no automatic rollback**: a failed
  deploy leaves the stack as it stopped, and a person redeploys the previous tag by hand
  (`/release`, "Not this skill"). Keep every `Release: shipped` precondition in that skill honest,
  since they are what stands between a bad deploy and an archived card.
- **`/release` picks its own version**, by the ordered rule in its Step 2: the largest bump any
  single `[Unreleased]` entry calls for, operator action before feature before fix. It asks
  nobody, so the Release column runs end to end unattended, and it names the number and the rule
  that chose it in the release commit's body and in its report. The owner's say over the number
  is `/release <version>`; their say over the release is the `Release: shipped` preconditions,
  which is where a release was ever actually gated. A question in the version step is not a gate
  on production, since the tag push deploys either way: it only parks the card in Release until
  someone answers, which `kangentic/test/boardTurnEndContracts.test.mjs` now fails on.
- **`/release` asks nothing at all, and carries no tool to ask with.** Its other wait was the
  board layout: a release that changed `BOARD_LAYOUTS` or `GOALS` leaves production on the old
  layout, since the deploy never runs `setup.mjs`. Step 5a now applies it (the owner's standing
  approval, task #9), fenced so the thing they did *not* approve cannot happen: it runs only when
  the commit range touched those, only when the released scripts still match the tag, and only
  after reading production against the **previous** release's layout from a throwaway worktree of
  `<previousTag>`. That read passing is what proves the sole difference is this release's own, so
  `--update-boards` cannot erase a board somebody edited in Umami's editor. Anything else reports,
  prints no outcome line, and leaves the card in Release. Reconciling an editor edit stays a
  person's job, with `--print-boards`. `setup.mjs` takes `--url` and `--admin-password-file` so
  that apply needs no environment and puts no secret in an argument list.
- **To land a task without releasing it**, label it `no-release`. The Merge column's "Hold for a
  batch release" row reads the same `PR: merged` line but sends the card to Done instead, so a
  set of related tasks can land under one version rather than cutting one each. `/release` tags
  whatever `main` HEAD is at the time, so several tasks releasing in parallel produce one tag that
  sweeps in its siblings. Only the row's label filter and its position above "On to Release" keep
  the two apart, since a `move_to_column` ends the list.
- **To keep one task off the chain entirely**, set `automationsDisabled` on it
  (`kangentic_update_task`): an investigation or spike that should not end in a production deploy
  wants that. A workflow task's `routeLast` will NOT hold a card back: an automation naming an
  explicit `targetColumn` never consults the task's route.
- **What a task records but does not fix goes on the task, not in `.kangentic/`.** A survey task
  ends with a list it deliberately left alone. Append it to the task description under a
  `## Recorded, not fixed` heading with `kangentic_update_task`, and `/pull-request` reproduces
  that section in the PR body (its Step 5). Do **not** park it in `.kangentic/PR_BODY.tmp`: that
  is the path `/pull-request` authors, a later column owns it, and `.kangentic/` is gitignored and
  survives nothing. The task description is also the only copy that survives a context
  compaction, which a long survey hits (#9 compacted twice). The list carries no production
  figure, install id, address or User-Agent.
- A plain **local commit** goes through `/commit`: stages and commits on the current branch
  only, no push, no rebase. A bare "commit" / "commit changes" means `/commit`.
- `/commit`, `/pull-request`, `/merge-pull-request`, `/merge-back`, and `/release` all write
  conventional-commit messages.
- **`/code-review` converges in one pass and commits that pass.** It fixes every finding it
  verifies (Lows included), applies its recommended option on a decision and records the
  alternative, and ends with the **Ready** or **Blocked** verdict `review-verdict.mjs` computes
  from its `findings.json` (checks `staticChecks`, `umamiLint`, `scopedTests`). There is no
  "skipped" status: only work this session genuinely cannot do is `blocked`, and only Blocked
  sends a card back to Executing. **It rebases onto `origin/<base>` before it reviews** (Step 2),
  since a branch that forked before a release otherwise reviews the wrong diff, and
  `/pull-request` Step 3 rebases onto `origin/<sourceBranch>` one column later anyway: a Blocked
  verdict whose only cause is a stale base costs a round trip and buys nothing. The remote ref is
  the target on purpose. The column enters the skill as `/code-review {{baseBranch}}`, a bare
  `main`, and local `main` can hold commits nobody pushed, which a rebase would ride into the PR.
  Any conflict aborts the rebase and becomes a `blocked` finding for the author, since resolving
  one would mean staging another agent's file and rewriting history, which this pass's commit
  rules do not cover. **A pass files no board task.** An item outside the diff is
  fixed in the pass or becomes a `blocked` finding whose step reaches the task agent in the same
  task, and the verdict script refuses `followUps` and `followUpTask` outright. A step only a
  person can do is that same finding plus `needsOwner`, which prints `Needs owner:` below the
  verdict and parks the card in Code Review rather than sending it to an agent that cannot clear
  it either. It commits its own pass locally under the `review` scope, never pushes, and never
  `git add -A` (it commits only what became dirty during the pass). Each review commit body
  carries a `Refuted:`/`Decisions:` ledger that the next pass reads back, so two passes cannot
  flip the same call without new evidence.
- `/test` runs the local gate; `/sync-docs` keeps `kangentic/README.md`, the compose header and
  this file in sync with source.
- `/preview` runs this checkout on a copy of production's data, for seeing a change to Umami
  source or a board layout on real numbers before it ships. It reads the box and never writes to
  it, and nothing it shows (counts, ids, screenshots) goes into a commit.
- **Branch protection on `main`** is not assumed. `/merge-pull-request` merges without
  `--admin`; if protection is added and a merge reports an unmet requirement, that skill reports
  it rather than silently adding a bypass.

**Ported from the relay, and what was not.** The skills, rules, hook, review-finder agent,
verdict script and contract test come from `kangentic-relay`, adapted to this stack. Not ported:
the relay's `/preview` skill, which seeds the relay's `/admin` dashboard (this repo's `/preview`
is its own, a local copy of production's data, and the Design column still checks the real page
in the Browser pane), its TypeScript style rule (Umami source keeps upstream's style), and every
relay-specific review criterion (blindness, the forwarding hot path, close codes, admission).
`/code-review`'s review-pack machinery is not ported either: the driver writes the diff straight
to `.kangentic/REVIEW_DIFF_*.tmp` with `git diff --output=` and the finders read that.
