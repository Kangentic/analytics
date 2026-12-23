---
description: Run tests or audit coverage for the analytics stack and Umami source
allowed-tools: Read, Glob, Grep, Edit, Write, Bash(npm:*), Bash(pnpm:*), Bash(node:*), Bash(docker:*), Bash(git:*)
argument-hint: [check|docker|umami|audit]
---

# Test - Local Test Gate

A fast, predictable local gate for this fork's test tiers:

- **Static** (`npm --prefix kangentic run check`): `node:test` files under `kangentic/test/` that
  need no Docker and no dependencies: the command line of `setup.mjs` (`setup.test.mjs`), the board
  contracts (`boardTurnEndContracts.test.mjs`), the review verdict script (`reviewVerdict.test.mjs`),
  the image-name tool (`umamiImage.test.mjs`), what a public run log can show
  (`workflowExposure.test.mjs`), the `/preview` script's rules (`preview.test.mjs`) and what the
  dashboard and `kangentic/` must agree on (`insights.test.mjs`).
- **Docker** (`npm --prefix kangentic run test:compose`, `test:jobs`): the compose fence, and
  the jobs and `setup.mjs` against a throwaway stack. They need a running Docker engine. Docker Desktop is optional on a workstation; CI always runs them.
- **Umami** (`pnpm lint`, `pnpm test`): biome lint and the vitest suite, which a change to Umami
  source must keep green.

There is no browser E2E tier here.

**Usage:** `/test [mode]`

| Argument | Mode | Description |
|----------|------|-------------|
| *(none)* | **Full gate** | static -> Docker (when Docker answers) -> Umami (when the branch changed Umami source) |
| `check` | **Static only** | static |
| `docker` | **Docker only** | static -> Docker |
| `umami` | **Umami only** | lint -> vitest |
| `audit` | **Coverage audit** | Report gaps without running or writing tests |

**Selected mode:** $ARGUMENTS

"Umami source" is every path outside `kangentic/`, `.claude/`, `CLAUDE.md`, `kangentic.json`,
`.mcp.json` and `.github/workflows/kangentic-*`. Read the branch's paths from `git diff --name-only main...HEAD`
and `git status --porcelain`.

---

## Mode: Full gate (`/test`)

1. **Static (gate).** Run `npm --prefix kangentic run check`. If it fails, report and **stop**.
2. Run `docker info --format "{{.ServerVersion}}"`. When it answers, run
   `npm --prefix kangentic run test:compose`, then `npm --prefix kangentic run test:jobs` (see
   the README's "Testing" section for the data directory `test:jobs` needs on Docker Desktop).
   When it does not, mark both `skipped` and say CI runs them.
3. When the branch changed Umami source: if `node_modules` is missing at the repository root,
   run `pnpm install --frozen-lockfile`, then `pnpm lint`, then `pnpm test`.
4. Present results in the Reporting Format below.

## Mode: Static only (`/test check`)

1. `npm --prefix kangentic run check`.

## Mode: Docker only (`/test docker`)

1. `npm --prefix kangentic run check`. Stop on failure.
2. `docker info --format "{{.ServerVersion}}"`. If it does not answer, report that Docker is not
   running and stop.
3. `npm --prefix kangentic run test:compose`, then `npm --prefix kangentic run test:jobs`.

## Mode: Umami only (`/test umami`)

1. If `node_modules` is missing at the repository root, `pnpm install --frozen-lockfile`.
2. `pnpm lint`. A lint error in a file the branch did not change is upstream's; report it
   separately from the branch's own.
3. `pnpm test`.

## Mode: Coverage audit (`/test audit`)

There is no dedicated coverage agent in this repo; the audit runs inline:

1. Gather context (each in its own Bash call): `git diff --staged`, `git diff`, `git status`.
2. For each behaviorally-significant change in the diff, ask: is there a test that would fail
   if this change were reverted? If not, report a coverage gap: the location, the specific
   behavior left unverified, and which test file it most naturally belongs in
   (`kangentic/test/setup.test.mjs` for a `setup.mjs` command-line rule,
   `kangentic/test/compose.test.mjs` for the fence or the network,
   `kangentic/test/jobs.test.mjs` for backup, restore, the id swap, deleting one install, or
   `setup.mjs` against a real server, `kangentic/test/boardTurnEndContracts.test.mjs` for a
   skill or board row, `kangentic/test/reviewVerdict.test.mjs` for the verdict script,
   `kangentic/test/umamiImage.test.mjs` for the image's source hash, pin and label checks,
   `kangentic/test/preview.test.mjs` for `kangentic/tooling/preview.mjs`,
   `kangentic/test/insights.test.mjs` for `verify-release.mjs` or an app id, and a
   vitest file beside the changed file for Umami source).
3. Report gaps found, or "No coverage gaps - all changes are tested or trivial."
4. Do not write tests in this mode.

---

## Writing new tests (any mode)

This repo has no `test-builder` delegate; write tests directly, following the patterns already
there:
- **Ours** (`kangentic/test/*.test.mjs`): `node:test` with `node:assert/strict`, no
  dependencies. A test that needs a real database or Umami goes in `jobs.test.mjs`, which starts
  a throwaway compose project; everything else stays Docker-free so `check` stays fast.
- **Umami source**: a vitest `*.test.ts` beside the changed file, in the style of its neighbours.
- Prefer waiting on a condition (a health check, a row count) over a fixed delay.
- Red-green verify: confirm the test fails without your fix, then passes with it.
- Run only the file you touched while iterating: `node --test kangentic/test/<file>.test.mjs`,
  or `pnpm exec vitest run <path>`.

## Reporting Format (run modes only)

```
## Test Results

| Tier           | Status  | Passed | Failed | Duration |
|----------------|---------|--------|--------|----------|
| Static         | PASS    | 60     | 0      | 1.2s     |
| Docker compose | skipped | -      | -      | -        |
| Docker jobs    | skipped | -      | -      | -        |
| Umami lint     | PASS    | -      | 0      | 8.0s     |
| Umami vitest   | PASS    | 140    | 0      | 20.1s    |

All green. No regressions. Docker tiers skipped: Docker is not running here; CI runs them.
```

- Only include tiers that ran or were skipped on purpose. Use `PASS`, `FAIL`, or `skipped` -
  never emojis.
- Passed counts come from each runner's own summary line.

On failures, add after the table:

```
### Failures

1. kangentic/test/compose.test.mjs:42 - "no service publishes a port"
   Error: expected undefined but got ['3000:3000']

### Recommendations
- Investigate <file> - <what the error indicates>
```

## Rules

- **No chained commands.** No `&&`, `||`, `|`, `;`, or stderr redirection. Each command runs in
  its own Bash tool call.
- **No `cd && git`, no `cd && npm`.** Git commands run from the current working directory; use
  `git -C <path>` to target another, and `npm --prefix kangentic run <script>` for ours.
- **Static is a gate.** Always run it first; stop immediately on failure.
- **Use dedicated tools.** Use `Read`, `Glob`, `Grep` for file operations. Reserve `Bash` for
  `npm`, `pnpm`, `node`, `docker`, and `git` only.
