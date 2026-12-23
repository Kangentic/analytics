---
description: Review and update documentation to match current source code
allowed-tools: Read, Edit, Write, Glob, Grep, Bash(git:*)
---

# Sync Docs

Review and update this fork's own documentation to match the current source. The surface is
small: `kangentic/README.md` (the operator runbook), `kangentic/CHANGELOG.md`, the header comment
of `kangentic/compose.yml` (the description of the box's `.env`), and the root `CLAUDE.md`.
Upstream Umami's own docs (`README.md`, `CONTRIBUTING.md`, the docs under `packages/`) are not
ours: never edit them here.

## Source-to-Doc Mapping

| Doc | Primary Source Files |
|-----|---------------------|
| `kangentic/README.md` secrets and variables table | `kangentic/compose.yml` (every `${VARIABLE}`), `.github/workflows/kangentic-*.yml` (every `secrets.*` and `vars.*`) |
| `kangentic/compose.yml` header (the `.env` list) | `kangentic/compose.yml` interpolations, the `.env` the deploy workflow writes |
| `kangentic/README.md` "First stand-up" | `kangentic/scripts/setup.mjs` (the team, `APPS`, the `mcp` user, its flags), `kangentic/deploy/install-box.sh` |
| `kangentic/README.md` "The dashboard" | `src/app/(insights)/`, `src/app/api/insights/`, `src/lib/insights/`, `next.config.ts` (redirects) |
| `kangentic/README.md` "Deploy" | `.github/workflows/kangentic-deploy.yml`, `kangentic/deploy/*.sh`, the `kangentic-vX.Y.Z` tag format |
| `kangentic/README.md` "The fence" | `kangentic/compose.yml` caps, `kangentic/test/compose.test.mjs` |
| `kangentic/README.md` "Backup and restore", "The 13-month id swap", "Deleting one install" | `kangentic/scripts/*.sh`, `kangentic/sql/*.sql`, `kangentic/systemd/*` |
| `kangentic/README.md` "Testing" | `kangentic/package.json` scripts, `kangentic/test/*` |
| `kangentic/CHANGELOG.md` | `git log`, `kangentic/package.json` version |
| `CLAUDE.md` | `.claude/`, `kangentic.json`, `kangentic/package.json` scripts, `.github/workflows/kangentic-*.yml` |

## Anchor Points

Three enumerable anchors are worth a mechanical check (`.claude/rules/docs-stay-in-sync.md`):

- `kangentic/compose.yml`
  WHY: every `${VARIABLE}` it interpolates is something the deploy must deliver. A new one that
  never reaches the README's secrets and variables table or the compose header's `.env` list is
  silent config drift: the next stand-up or rebuild has no way to discover it, and the stack
  refuses to start on a required one.

- `.github/workflows/kangentic-*.yml`
  WHY: every `secrets.*` and `vars.*` a workflow reads must be in the README's table, and every
  workflow name, trigger and the tag format must match the README's "Deploy" section and the
  `/release` skill. `kangentic/test/workflowExposure.test.mjs` already fails on a table entry that
  is missing or of the wrong kind, and on a variable outside its public-by-design allowlist. The
  names, triggers and tag format are still this pass's to check.

- `kangentic/scripts/setup.mjs`
  WHY: the deploy never runs it, so the README's "First stand-up" is the only place that says what
  it creates, what a later run puts back and how to run it.

## Workflow

### Step 1 - Scope Detection

1. Check for unpushed commits: `git log origin/main..HEAD --name-only --pretty=format:""`. Name
   `origin/main` explicitly: in this fork `origin/HEAD` can point at upstream's `master`.
2. If none, diff against the latest release: `git describe --tags --abbrev=0 --match 'kangentic-v*'`
   then `git diff --name-only <tag>..HEAD`. The pattern matters: the fork may carry upstream's
   own `v*` tags.
3. Filter to source files that anchor a doc (the mapping above), excluding `.claude/` and
   `kangentic/test/`.
4. If no source files changed, report "No source changes detected - skipping doc review" and
   stop.

### Step 2 - Anchor check

If an anchor file changed:

1. `kangentic/compose.yml`: extract every `${VARIABLE}` (the name before any `:-`, `:?` or `}`).
   Every one set by the deploy must be in the README's secrets and variables table, or named in
   the compose header's `.env` list with its default.
2. `.github/workflows/kangentic-*.yml`: extract every `secrets.NAME` and `vars.NAME`. Each must
   be in the README's table with its kind (secret or variable). Read each workflow's `name:` and
   `on:` and compare them with the README's "Deploy" section and `/release`.
3. `kangentic/scripts/setup.mjs`: compare what it creates and restores, and its flags, with the
   README's "First stand-up" section.
4. Report every gap, then fix it directly with `Edit`.

### Step 3 - Prose Audit

For `kangentic/README.md` and `CLAUDE.md`:

1. Read the doc and the source files it references.
2. Check for prose staleness: changed behavior descriptions, stale defaults or caps, renamed
   scripts, workflows or paths (the stack moved from the relay repo's `analytics/` to this
   fork's `kangentic/`, so an `analytics/...` path in a command is stale), a stale repo URL.

### Step 4 - Update Pass

1. Fix anchor gaps from Step 2.
2. Fix prose staleness from Step 3.
3. Update cross-references if any doc's structure changed.

**Constraints:** only edit `kangentic/README.md`, `kangentic/CHANGELOG.md`, the header comment
of `kangentic/compose.yml`, and `CLAUDE.md`. Never modify source code, tests, other config, or
upstream Umami's docs. Respect the single-command Bash rule.

### Step 5 - Report

Summarize: anchor gaps found and fixed, prose updates made, and "No changes needed" if
everything is current.
