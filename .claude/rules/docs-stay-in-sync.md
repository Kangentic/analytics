---
paths:
  - "kangentic/compose.yml"
  - "kangentic/scripts/setup.mjs"
  - ".github/workflows/kangentic-*.yml"
---
# Rule: documentation tracks source (anchor parity)

`kangentic/README.md` is the operator runbook, and three of its sections are anchored to source:
every variable the stack reads, every board and goal `setup.mjs` declares, and every workflow and
tag the deploy depends on must not drift from what the runbook says. This rule is the in-context
reminder that fires when you touch an anchor source file.

## The rule

- **Variables and secrets.** When you add, remove, or rename a `${VARIABLE}` that
  `kangentic/compose.yml` interpolates, or a `secrets.*` / `vars.*` a
  `.github/workflows/kangentic-*.yml` workflow reads, update BOTH the README's secrets and
  variables table and the description of the box's `.env` (the header comment of
  `kangentic/compose.yml`, which lists what is resolved from `/opt/analytics/.env`).
- **Boards and goals.** When you change `BOARD_LAYOUTS` or `GOALS` in
  `kangentic/scripts/setup.mjs` (a board, a panel's meaning, a goal's name or event), update the
  README's "Boards" section to match.
- **Workflows and tags.** When you rename a `kangentic-*` workflow, change what triggers it, or
  change the release tag format (`kangentic-vX.Y.Z`), update the README's "Deploy" section, and
  the `/release` skill if it names the workflow.

- The canonical anchor list and workflow live in `.claude/skills/sync-docs/SKILL.md`. Do not
  duplicate that list here; update it there.
- `/pull-request`, `/merge-pull-request` and `/merge-back` run a targeted check of these anchors
  automatically when the diff touches one of the paths above.

## Enforcement (self-maintaining)

- **Workflow:** `/sync-docs` (run standalone) performs the full update pass; its targeted
  anchor check also runs automatically inside `/pull-request`, `/merge-pull-request` and
  `/merge-back`.
- **Test, partly:** `kangentic/test/boards.test.mjs` pins `BOARD_LAYOUTS` panel for panel, so a
  board change cannot land without a deliberate test edit beside it. Nothing mechanical checks
  the README prose against it yet.
- **Test, for the workflows:** `kangentic/test/workflowExposure.test.mjs` fails when a
  `secrets.*` or `vars.*` a `kangentic-*` workflow reads is missing from the README's table, or
  listed there as the other kind. Nothing yet checks `kangentic/compose.yml`'s `${VARIABLE}`s
  against the table, or the compose header's `.env` list.

## Scope

Source-to-doc anchor parity for `kangentic/README.md` and the header of `kangentic/compose.yml`
only. Prose accuracy elsewhere is handled by `/sync-docs`'s prose-audit pass, not this rule.
