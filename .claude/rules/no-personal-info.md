# Rule: no personal or machine-specific info in committed code

This is a public repository, a public fork of a public project. Hardcoded usernames, emails, or
machine-specific absolute paths leak personal data and break on other machines. Analytics adds
one more kind: the data itself. Nothing an install, a visitor or a phone sent may reach a
commit.

## The rule

Never hardcode personal or machine-specific values in committed code, tests, scripts, or docs:

- No personal usernames, emails, or home-directory paths (e.g. `C:\Users\<name>`,
  `/Users/<name>`). Use generic placeholders like `C:\Users\dev` or `/home/dev` in tests and
  examples.
- No machine-specific absolute paths. Derive paths at runtime (env vars, `path.join`, config)
  instead of hardcoding them.
- No secret, password, API key, tunnel token or server address. They live in the GitHub
  environment `analytics` and in the gitignored `.secrets-local/`, never in a file git tracks.
- No infrastructure identifier in a GitHub **variable**: a user, host, address or port that
  names the box or the Storage Box is a secret. A workflow prints each step's `env:` block in its
  run log, and this repository's logs are public; only secrets are masked. A variable may hold
  only a value this repository already publishes (`kangentic/README.md`, "Secrets and
  variables").
- No analytics data: no real install id, session id, visitor address, User-Agent string or
  event payload copied out of production. A test or fixture uses an obviously synthetic id
  (`ffffffffffffffffffffffffffffffff`) or one it generates.
- Keep all committed code environment-agnostic. The stack's own config is environment-variable
  driven (`kangentic/compose.yml`) for exactly this reason.

## Enforcement (self-maintaining)

- **Test:** `kangentic/test/workflowExposure.test.mjs` (in `npm --prefix kangentic run check`)
  fails on a `kangentic-*` workflow that reads a variable outside its allowlist of public-by-design
  values, on command tracing in a workflow or deploy script, and on `deploy.sh` printing a
  service's own log into the public deploy log.
- **Review:** `/code-review` flags hardcoded personal paths, secrets and copied analytics data.
- No dedicated mechanical test yet. A scan for home-directory path patterns (a
  `C:\Users\<name>` other than `dev`, `/Users/<name>`, `/home/<name>` other than `dev`) and
  email literals is a strong candidate future test.

## Scope

All committed files. Does not apply to local-only, gitignored files (`.env`, `.secrets-local/`,
`CLAUDE.local.md`, `.kangentic/`, `kangentic.local.json`, `.claude/settings.local.json`) or to a
developer's own machine config outside the repo.
