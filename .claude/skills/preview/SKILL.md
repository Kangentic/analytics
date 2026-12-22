---
description: Run this checkout's Umami locally on a copy of production's data (the newest nightly dump), with production's own labels, and look at it in the task's Browser pane, signed in on the desktop dashboard. Use to see a change to the dashboard, to Umami source or to a board layout on real data before it ships, or to debug what production shows. Never writes to production.
allowed-tools: Read, Glob, Grep, Bash(node:*), Bash(docker:*), Bash(corepack:*), mcp__kangentic__kangentic_mark_background_service, mcp__kangentic__kangentic_browser_open_pane, mcp__kangentic__kangentic_browser_list_panes, mcp__kangentic__kangentic_browser_navigate, mcp__kangentic__kangentic_browser_type, mcp__kangentic__kangentic_browser_click, mcp__kangentic__kangentic_browser_eval, mcp__kangentic__kangentic_browser_console, mcp__kangentic__kangentic_browser_screenshot_element, mcp__kangentic__kangentic_browser_set_viewport, mcp__kangentic__kangentic_browser_dock, mcp__kangentic__kangentic_browser_close_pane
argument-hint: [--port 7350] [--db-port 7349] [stop]
---

# Preview - this checkout on production's data

Tests prove a board layout is stored as written and a patch renders its markup. They do not show
how a board reads with real numbers in it: a title that wraps at 1280, a section that runs past
the viewport, a table whose labels are longer than any fixture's. This skill runs this checkout's
Umami source in dev mode against a copy of production's database, so a change can be seen on
the data it will meet, and edits reload in the page as you make them.

Everything runs through `kangentic/tooling/preview.mjs`, which holds the rules below in code
(`kangentic/test/preview.test.mjs` pins them). Do not run its steps by hand.

**Usage:** `/preview [--port 7350] [--db-port 7349]`, and `/preview stop` when done.

**Ports:** $ARGUMENTS

## Steps

1. **Dependencies.** `node_modules` is per worktree. If it is missing at the checkout root, run
   `corepack pnpm@<version> install --frozen-lockfile`, with the version `engines.pnpm` in
   `package.json` names.
2. **Ports.** The defaults are 7350 for the page and 7349 for the database. Pass the same pair to
   every command below. **Never 3310**: it is the README's port forward to production's Umami,
   and the script refuses it. **One preview per checkout**: Next 16 runs one dev server per
   directory, and `up` refuses to start beside one. Another task's preview, in its own worktree,
   needs its own pair of ports.
3. **Launch it**, with `run_in_background: true`:
   ```
   node kangentic/tooling/preview.mjs up
   ```
   Then mark that shell as a service (`kangentic_mark_background_service`) at once, so the task
   does not wait on it. `up` does everything in one run that stays up:
   - It clears `.next/dev`, where a stale Turbopack cache once made every page reload itself in a
     loop, then starts the dev server and compiles the first pages while the copy loads.
   - It reads the box over `ssh relay-prod` (or `$ANALYTICS_SSH_TARGET`) with three read-only
     commands as `analytics`: `ls`, `sha256sum` and `cat` on `/mnt/analytics/backups`. Auto mode
     may ask before it runs, since the target's name says `prod`. It takes the newest nightly
     dump, streams it straight into a fresh Postgres container (compose.yml's pinned image and
     settings, bound to 127.0.0.1), checks its SHA-256 against the box's, restores it and deletes
     it. No copy of the dump is written to this machine's disk. It applies any migration this
     branch adds and the agents' SQL views, to the copy only, and gives the copy's admin the
     password `preview-local-admin`.
   - A copy of the newest dump that this checkout left running is used again instead, so a
     relaunch skips the pull. If the box does not answer, that copy is used anyway, with a line
     saying it may not be the newest.
   - It applies this checkout's `BOARD_LAYOUTS` to the copy (setup.mjs `--update-boards`, on
     loopback only), so the boards are the branch's. On `main` after a release they match
     production's.
4. **Wait for it**, in the foreground with a 600000 ms timeout:
   ```
   node kangentic/tooling/preview.mjs wait
   ```
   It prints `up`'s lines as they come, each with the seconds since launch, and exits 0 on
   `preview: ready at http://localhost:<port>/_preview`, or 1 with the reason. A first launch takes
   about 18 seconds and a relaunch on a running copy about 11 (task #9). Next's own `Local:`
   address in `up`'s output is the dev server's internal port behind the preview's proxy: ignore
   it. The line before `ready` gives the dump's timestamp: **the copy is production as of that
   moment, and holds nothing after it.**
5. **Look at it** in the task's Browser pane: open the `ready` address
   (`kangentic_browser_open_pane` if none is open, else `kangentic_browser_navigate`). It signs
   the browser in as the copy's admin, sets English (UK), and opens `/insights/desktop`. Umami's
   own boards, where a layout from `setup.mjs` shows, are one click away in the page's menu. Opening the address again signs in again, which is how to recover after `up` was run
   anew.
6. **After editing a board layout** in `kangentic/scripts/setup.mjs`, apply it to the copy and
   reload the page:
   ```
   node kangentic/tooling/preview.mjs boards
   ```
   Never run `setup.mjs` yourself for this: with `UMAMI_URL` unset it targets port 3310,
   production's port forward.
7. **Stop** when done (see "Stopping" below).

## Reading the page

- **Pick a date range that ends at the dump.** Production's data stops at the dump's timestamp,
  so "Last 24 hours" shows less the further you are from it, and "Today" can be empty. The
  nightly dump runs at about 03:17 UTC; the box keeps the newest two.
- **`kangentic_browser_screenshot` can report a false "dev-server-error"** on this page. Use
  `kangentic_browser_screenshot_element` with a selector (`section`, `main`, a panel) instead.
  It clips to the element's content box, padding and border left out, so capture the parent to
  see a container's padding. An element taller than the pane comes back scaled to fit (its
  `note` says so); for 1:1 detail, capture a smaller element.
- **Widths.** `kangentic_browser_set_viewport` sets the page width to check (1280, 1440, 1920).
  On a popped-out pane it resizes the real window, so set it back to where it was when done.
- **Dark theme** is `data-theme` on `<html>`: `document.documentElement.dataset.theme = 'dark'`
  through `kangentic_browser_eval`, or Umami's own theme button.
- **Live reload.** Editing Umami source updates the open page in place, in about a fifth of a
  second (measured, task #9). A change to a board layout needs `boards`, then a reload.
- **A page that reloads itself over and over** means the dev server's cache went stale under it:
  `stop`, then `up` again, which starts from an empty cache.
- **The data is production's.** No screenshot, count, install id, session id, address,
  User-Agent or event payload from this page goes into a commit, a test, a PR body or a board
  task. Element captures land in the gitignored `.kangentic/captures/`; leave them there.

## What differs from production

- Dev mode: React's development warnings show in the console. Look past them to errors. A page or
  API route `up` did not compile ahead compiles on its first load, so it is slow once.
- No Cloudflare in front, so `CLIENT_IP_HEADER` finds no address on a new event. Nothing sends
  events to the copy anyway.
- The copy's own `APP_SECRET`, database password and admin password, all local and named so.
  Every other setting of the umami service comes from `kangentic/compose.yml`, `FAVICON_URL`
  included, so app icons are production's.
- The proxy answers only `localhost`, `127.0.0.1` and `[::1]` on its port, so an address under
  any other name, this machine's network name included, gets a 421. A request carrying another
  site's `Origin` gets a 403.
- Up to a day old: the newest nightly dump, not this minute. A fresher copy needs a dump taken
  on the box first, which is the owner's call (`kangentic/README.md`, "Backup and restore").

## Stopping

1. `TaskStop` the `up` shell.
2. ```
   node kangentic/tooling/preview.mjs stop
   ```
   It ends any dev server that outlived its shell (Windows can leave one behind), removes this
   checkout's container and the copy with it, and checks the ports it freed are free. Pass the
   same ports as `up`. A container on that port that another checkout made is left running, port
   and all: stop it from that checkout.
   A failed `up` removes any container it created itself. Skip this step only to relaunch at once
   on the same copy; a session that ends still runs it, so no copy of production outlives the
   work.
3. Dock or close the Browser pane (`kangentic_browser_dock`, `kangentic_browser_close_pane`), and
   put its viewport back if you changed it.

## Scope

This is the analytics fork's own `/preview`, not the relay's (which seeds the relay's `/admin`
dashboard and was never ported). It reads production and never writes to it: the box sees three
reads, and nothing in the script can reach production's Umami. It does not deploy, does not
commit, and does not replace the Design column's check on the real page.
