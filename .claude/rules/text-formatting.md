# Rule: no em-dashes or double-dashes as punctuation

Em-dashes (U+2014) render as garbled characters on Windows console code pages, and this
project's maintainer develops on Windows. Double-dashes (`--`) used as separators look awkward
in UI text and terminal output. Authored punctuation must use a single dash or be restructured.

## The rule

Never use an em-dash (U+2014, the long dash), `&mdash;`, or `--` as a sentence or list
separator in anything you author: source code, comments, tests, docs, scripts, commit
messages, and user-facing chat.

- Use a single dash for inline separators, e.g. `**Bold** - description`.
- Or restructure the sentence with a period.

This forbids em-dashes you write. It does not forbid em-dashes that appear inside recorded
data (captured terminal output, replay fixtures, assertions that mirror real external output),
where the character is content, not punctuation you chose. Upstream Umami's own files are not
ours to restyle: the rule covers what this fork authors (`kangentic/`, `.claude/`, `CLAUDE.md`,
`kangentic.json`, the `kangentic-*` workflows) and our own patches to Umami source.

## Enforcement (self-maintaining)

- **Test:** `kangentic/test/boardTurnEndContracts.test.mjs` scans `.claude/`, `CLAUDE.md` and
  `kangentic/` for a literal U+2014 and fails on one. It runs in `npm --prefix kangentic run
  check`, locally and in CI. `kangentic/umami/` is exempt: its label file is generated from
  Umami's own English messages, which are recorded content.
- **Review:** `/code-review` flags em-dashes anywhere we author, and `--` used as punctuation,
  which no scan can tell apart from a command-line flag.

## Scope

Punctuation you author, in any file type. Recorded or captured content is exempt.
