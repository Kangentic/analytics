# Changelog

All notable changes to the Kangentic analytics stack (`kangentic/` in this fork of Umami) are
documented in this file. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and each release is a `kangentic-vX.Y.Z`
tag (see `kangentic/README.md`, "Deploy").

## [Unreleased]

## [9.0.1] - 2026-12-23

### Changed

- **The browser tab reads "Kangentic Analytics"**, with a capital A like Kangentic Mobile and Kangentic
  Relay.

### Fixed

- **The browser tab shows Kangentic's mark**, not Umami's bowl, and so does the icon a phone's home
  screen keeps. A browser that has the old icon may show it for a while longer.
- **An authenticator app lists a new account under "Kangentic Analytics"**, not "Umami". One set up
  earlier keeps its old name and still works.

## [9.0.0] - 2026-12-23

### Added

- **Settings of our own**, at `/settings` in the page's menu: password, two-factor sign-in, API keys,
  and preferences for the theme, the default range, the time zone and the time format. An admin adds,
  edits and removes people there, picks who sees the apps, sets the two-factor rules, and finds each
  app's id. It works on a phone. README, "Settings".
- **`/release` opens the pages.** `verify-release.mjs` checks that every page answers and that an old
  address still leads to its page with its query.
- **The release check tries the sign-in**, once, with a made-up name that has to be refused as a wrong
  password.

### Changed

- **The dashboard is at the root address.** `https://analytics.kangentic.com` shows the app opened
  last, and the three are at `/website`, `/desktop` and `/mobile`. An `/insights/...` bookmark still
  works and keeps its range and filters. The API stays at `/api/insights/...`.
- **Dark mode is a button of its own** in the top bar, beside a larger menu.
- **Sign-in, the two-factor steps and sign-out look like the dashboard**, and someone asked to set up
  two-factor is taken to that page.
- **An admin cannot lock everyone out by accident.** Nobody can change their own role, the team's
  owner cannot be changed or removed, and the owner of a team that has apps cannot be deleted, which
  used to delete the team as well. An account that may not do something now gets a 403, not a 401
  that reads as signed out.
- **Deleting an install also deletes the error issues left with no error**, and the text they kept. An
  issue another install shares stays, with the text of the first error left.

### Removed

- **Umami's own pages**: boards, websites, links, pixels, share links, its settings and its admin, with
  the API routes, packages and translations only they used. Their addresses lead to the dashboard.
- **A share link opened earlier reads nothing any more.** The token it gave out never expired, and the
  API still took it.
- **The four boards and nine goals leave our scripts.** `setup.mjs` no longer has `--update-boards` or
  `--print-boards`, `/release` no longer applies a layout, and `verify-release.mjs` no longer reads the
  admin password. What production holds of them stays in its database, unused.
- **The label file** (`umami/en-GB.json`) and `FAVICON_URL`, which only Umami's pages read.
- **The build no longer reports to Umami's servers.**

## [8.1.0] - 2026-12-23

### Changed

- **Postgres leaves reading ahead to the kernel** (`effective_io_concurrency=0`). At its default every
  page of a long range was its own trip to the volume. No cap changes.
- **A small new index of launches**, `29_add_launch_index`. Umami builds it on the first start after
  the deploy.
- **The release check times the desktop dashboard over 90 days too**, beside the 30 it already did.

### Fixed

- **The desktop dashboard is much quicker over 30 and 90 days.** Its session count read everything
  the app ever sent rather than the two periods it compares, a page at a time, and so did a filter on
  an agent, a model or a feature. The breakdowns of agents, models and features no longer slow down
  under a filter most people match. Every number it shows is the same as before.

## [8.0.0] - 2026-12-23

### Added

- **A dashboard of our own.** `https://analytics.kangentic.com` now opens on it, with a view each
  for the website, the desktop app and the mobile app: headline numbers against the period before,
  versions over time, growth and retention, app sessions step by step, and every breakdown, with a
  click on any row filtering the whole page. It is part of our Umami image and reads the same
  tables, so nothing about collection changed and no container was added. A page loads 171 KB of
  JavaScript where Umami's boards load 959 KB, and asks for its numbers in one round of requests.
  Umami's own pages and the four boards stay, in its menu. README, "The dashboard", has what every
  number means and where two of them differ from the boards'.
- **Each account arranges its own dashboard.** "Edit layout" reorders, resizes and hides panels by
  mouse, touch or keyboard, and the API does the same with a key from that account. A release never
  overwrites a layout: new panels take their default place in it.
- **Agents read the dashboard.** Seven new tools on the MCP endpoint (`get_dashboard_summary` and
  its siblings) answer from the routes the page reads, so the two agree. The existing key works.
- **Agents can ask in SQL.** The MCP tools `describe_sql_views` and `run_sql` run one `select` at a
  time under a new database login, `umami_agent`, that sees four views with no install id, session
  id, city, query string or error text in them, for at most 10 seconds and 500 rows. README, "SQL
  for agents", has what that does not protect against. **Optional operator step:** SQL stays off
  until the secret `ANALYTICS_AGENT_PASSWORD` (`openssl rand -hex 32`) is in the `analytics`
  environment and a deploy has run. Everything else works without it, and a deploy without it
  shuts the login again.
- **Claude Code connects to analytics by itself.** `.mcp.json` at the root names the server, and
  reads the view-only key from `KANGENTIC_ANALYTICS_MCP_KEY`. README, "MCP", has the one-time setup
  and how to give another project the same.
- **`clear-city.sh`** clears the cities stored before this release, with `--dry-run` to count them
  first. Nothing runs it but a person. README, "Clearing stored cities".
- **`/release` checks the dashboard too.** `verify-release.mjs` reads every route its pages open with,
  using the view-only key, and prints how long each took, never what it said.

### Changed

- **City is no longer recorded.** Umami took it from Cloudflare or GeoLite2 for every new session.
  Country and region stay.
- **This is our own fork now.** No upstream release is merged and no patch goes upstream, only
  security fixes are picked over. README, "Security fixes from upstream", replaces "Upgrade".
- **Postgres runs with JIT off.** Compiling a dashboard query cost it 45 to 130 ms and saved less.
- **A new index on event properties**, `28_add_insights_index`. Umami builds it on the first start
  after the deploy, in under a second.
- **The fence was measured again with the dashboard**, at five times the busiest day: Umami peaked
  at 263 of its 320 MiB and Postgres at 130 of 192, with nothing dropped. The caps are unchanged.
- **`/preview` opens the desktop dashboard**, on a copy whose Postgres has production's settings and
  the agents' SQL views.
- **`replay.mjs dashboard` reads the new dashboard** and an agent's query beside the boards.

### Fixed

- **Large uploads or a burst of events from one address no longer stop the server.** Thirty uploads
  of 20 MB, or 600 events at once, ran it out of memory. Someone not signed in may now send 64 KB,
  events are stored eight at a time while the rest wait, and the proxy that kept a copy of every
  upload is gone. An event keeps 50 properties and cannot be dated in the future, and an address
  gets ten failed sign-ins in 15 minutes. A session recording is refused before it is read, since
  no app of ours records. `/teams/<id>/api/send` no longer reaches the collector past Cloudflare's
  rate rule, and `/api/batch`, which no client used, is gone. Every answer carries the usual
  security headers. README, "What an outsider can reach", has the whole picture.
- **Signing in returns to the page that asked for it.** Umami's login sent everyone to the home
  page instead, so a link to a filtered view lost its range and filters.

## [7.1.0] - 2026-12-08

### Added

- **`setup.mjs` takes `--url` and `--admin-password-file`**, in place of `UMAMI_URL` and
  `UMAMI_ADMIN_PASSWORD`, so a run can name the server and the credential on its command line with
  no environment of its own and no secret in the argument list. The flag wins over the variable,
  the password is never printed, and an empty file is an error rather than an empty password.
  There is deliberately no default password file, unlike `tooling/verify-release.mjs`, because
  this script writes. Neither is a write flag, so `--print-boards` takes both.
- **A Regions panel beside every Countries panel.** Desktop, Website and Mobile each show the state
  or province right after their countries. A click on a country already filters the whole board, so
  the panel beside it narrows to that country's states. On Desktop and Website the two take a row
  of their own (Countries already sat in a row of three there, and Regions beside it would make that
  row four wide); on Mobile they follow Devices. City
  stays off every board, and `boards.test.mjs` now fails on a Countries panel without its Regions
  panel, and on any city panel. The layout reaches production through `--update-boards`, which
  `/release` applies.
- **A session recorded without a region takes one from a later event.** `SESSION_FILL_REGION`, our
  patch on Umami's `createSession`, writes the first region a later event brings from the
  session's own country, then keeps it; country, city, OS and the rest stay as first seen. Without
  it, an install seen before Cloudflare sent regions would never get one, since its session lasts
  as long as the install. Unset, the statement is upstream's, byte for byte.

### Changed

- **A release applies its own board layout.** Until now the deploy left production on the old
  layout (it never runs `setup.mjs`) and an operator ran `--update-boards` by hand afterwards.
  `/release` now does it, fenced to the case it is safe in: only when the release's own commits
  touched `BOARD_LAYOUTS` or `GOALS`, only when the released scripts still match the tag, and only
  after reading production back and finding it equal to the **previous** release's layout. That
  read is what proves the only change being written is the release's own, so a board edited in
  Umami's editor is never overwritten: there the skill applies nothing and stops for a person, who
  copies the edit back with `--print-boards` first. No operator step after a layout release, and
  no new one anywhere.
- **Cloudflare now sends each visitor's region.** The `kangentic.com` zone's "Add visitor location
  headers" Managed Transform was turned on (2026-12-08). Until then Cloudflare sent the country
  alone, and Umami, which reads the location from Cloudflare's headers whenever a country is
  there, recorded no region on any live session. A session recorded before then has none until its
  next event, which the region fill above gives it. The README's "First stand-up" now lists the
  setting. It was turned on before this release, so no operator step remains.

## [7.0.0] - 2026-12-08

### Added

- **`/preview`: this checkout's Umami on a copy of production's data.** `tooling/preview.mjs up`
  streams the newest nightly dump from the box into a local Postgres (compose.yml's pinned image,
  on loopback), checks it against the box's SHA-256, restores and deletes it, and meanwhile runs
  `next dev` behind a proxy that serves our English (UK) label file as production does. It then
  applies the branch's board layouts to the copy and prints one address that opens the Overview,
  already signed in: about 18 seconds from nothing, about 11 when a relaunch reuses the copy. The
  board run refuses any address but loopback and port 3310, the port forward to production, and
  the proxy answers only localhost and never another site's page. The box is only read. Nothing
  changes on the server or in the deploy.

### Changed

- **No board row is four panels wide.** Umami keeps a board column at least 300px wide and scrolls
  a row sideways when its columns do not fit, so a four-panel row hid its last panel on any window
  under about 1560px wide. The Overview's two app rows become two rows each (the Users bar and New
  users, then the app's two headline goals), and the Desktop board's four goals take two rows (the
  owner's call, task #9). `boards.test.mjs` now holds every row to three panels.
- **A Goal panel prints its goal's name once.** The panel's title, the goal's name, sat over
  Umami's goal card, which heads itself with the same name. The panel keeps its title beside its
  app badge, like every other panel, and the card now leaves its own name out. Dropping the
  panel's title instead was tried first, on a copy of the real boards, and left the badge alone in
  an otherwise empty header row.
- **A New users panel is titled "New users".** Its goal is still named "New users (desktop)" or
  "New users (mobile)", since a Goal panel finds its goal by a name unique across the apps, but the
  panel's title leaves the app out: the badge beside it names the app.
- **"Agent sessions started" is now "Agents used"**, on the Overview and the Desktop board, so
  the title fits one line beside its badge. The Desktop board's description now opens "Sessions
  started, by agent", since the title no longer says what it counts.
- **An app's Active users panel says "Active users" once.** Its one tile labelled the same number
  again under the title, as "Users", or "Visitors" in a browser on English (US). The tile now shows
  the number and its change alone, and with no box of its own inside the panel's: a lone figure
  boxed twice read as an empty or unfinished control.
- **The Overview groups each app's headline panels in a section of its own.** Desktop's Users,
  New users and two headline goals, the Website's Traffic, and Mobile's four sit in one tinted
  container per app, headed by the app's icon and name. The panels inside drop their app badges,
  which only repeated the heading, and the heading opens the app's board as those badges did. The
  charts, tables and actions rows below mix the apps and stay as they were.
- **Our image carries five new Umami patches,** none with an upstream issue yet:
  - `showName` on the goal card (`Goal`, `BoardGoal`), which `setup.mjs` sets to false on every
    Goal panel, and `showLabels` on the event metrics bar (`EventsMetricsBar`), which it sets to
    false on every Active users panel. Both are opt-in per panel and default to true.
  - `framed` on the event metrics bar, with `padded` on the metric card under it, which
    `setup.mjs` sets to false on every Active users panel. Opt-in per panel, default true.
  - Board sections: a board's `sections` and each row's `sectionId`, opt-in per board, written to
    apply to upstream as they stand. A board without them renders exactly as before.
  - A link on a section's heading, to where its app's badge went. Fork-only, like the badge link it
    builds on.

  The stock image ignores all of them: it prints each name or label again under its panel's title,
  boxes the tile, and shows the Overview's rows plain, with their badges.

### Fixed

- **A panel's app badge keeps its shape beside a long title.** A title that wrapped squeezed the
  badge, ran its app name into the pill's edge and pushed it out of the panel. Our Umami patch
  stops the badge shrinking and sets it level with the title's first line.
- **A metrics table row stays inside a narrow panel.** A long label, such as a page path, widened
  the row past its panel and pushed its counts over the border. Our Umami patch lets the label
  truncate instead.

**Operator note:** after this release, which ships our image with both fixes and the new patches,
run `setup.mjs --update-boards` once (`kangentic/README.md`, "Boards"). Until then the goal names
print twice, the Active users tiles keep their labels and boxes, the Overview has no sections and
the four-panel rows stay. And in every
browser that reads the boards, set Settings > Preferences > Language to English (UK): on Umami's
default, English (US), the website's metrics bars read "Visitors" and the sidebar "Websites",
because our label file applies to English (UK) only.

## [6.0.0] - 2026-12-07

**Operator note:** after this release, which ships our image with the Unique pill, run
`setup.mjs --update-boards` once (`kangentic/README.md`, "Boards"). Then look at the page, since
`verify-release.mjs` compares the stored props and not what renders: Desktop's Versions panel
reads Users with a grey Unique pill and no percent column, and the Website's Clicks reads Count
with its percent.

### Changed

- **Every board table names what its count counts** (task 8, the owner's call; `README.md`,
  "What a table counts"). A table's rows read as a split of the app's users, and on Versions,
  Screens, Pages, Entry pages, Referrers and Channels they are not: one user can sit on several
  rows, so the rows add up to more than the users. Tables that count users now read **Users**
  with a grey **Unique** pill and no percent, and their descriptions say whether one user can sit
  on several rows. The Overview's Versions, Pages and Screens gain a description. Tables that
  count events read **Count** and keep their percent, since their rows do add up.
- **Our image carries a fifth Umami patch:** `showUniqueBadge` on `ListTable`, off by default,
  draws the Unique pill beside a table's header. It is ours only, with no upstream issue, by the
  owner's call. The header (`metric`) and the hidden percent (`showPercentage`) are stock props,
  which `setup.mjs` now sets on every table.

## [5.0.0] - 2026-12-07

### Added

- **New users beside every app's Users bar.** Two saved goals, "New users (desktop)" and "New
  users (mobile)", count `first_launch`, which each install sends once, on its first run ever, so
  Umami splitting one install across visitors cannot inflate them. Each sits right beside its
  app's Users bar: in the first row of the Desktop and Mobile boards, and on the Overview, whose
  two app rows become four panels wide (the owner's call, task #4). Counting starts with desktop
  0.71.0 and mobile 1.9.0; the runbook's "Boards" section says what each app counts as new.

**Operator note:** after this release, run `setup.mjs --update-boards` once
(`kangentic/README.md`, "Boards"). A plain run creates the two goals but leaves the boards as they
are.

## [4.0.0] - 2026-12-07

### Security

- **The Storage Box's user and host are secrets, and the box they named is replaced.** The deploy
  read them as GitHub variables, and a variable's value prints in plain text in a run's log. This
  repository is public, so every deploy log since the first one showed which Storage Box holds the
  database's nightly dumps. No key or password was exposed, but a log may already be copied, so
  the stack moves to a new Storage Box with a new key, password and host key. Every dump moves with
  it, checksummed, and the old box is deleted (runbook: "Moving to a new Storage Box"). Both values
  are now required: a deploy without them refuses before it overwrites the box's `.env`. Before,
  it would have written an empty backup target, and every nightly backup would have failed with
  no alarm. `DEPLOY_SSH_USER` and `DEPLOY_SSH_PORT` stay variables, because this repository
  already publishes both values and the box's sshd takes keys only.
- **A failed deploy keeps the services' logs on the box.** When the health check timed out,
  `deploy/deploy.sh` printed the last 40 lines of every service's log into the public deploy log.
  Postgres errors can carry row values, and cloudflared's logs carry tunnel ids. The public log now
  shows each service's state, and the logs go to `/opt/analytics/state/deploy-failure.log`
  (mode 0600) on the box.
- **`test/workflowExposure.test.mjs` holds what a public log can show.** It runs in `check`, and
  fails when:
  - a `kangentic-*` workflow reads a variable that is not on its allowlist of public-by-design
    values, in either the `vars.NAME` or the `vars['NAME']` form, or reads the whole `vars`
    context;
  - the runbook's secrets and variables table gives a name a different kind from the one the
    workflow reads;
  - a workflow or deploy script traces its commands (`set -x`, `bash -x`, `ssh -v`), even with the
    flag on a continuation line of its own;
  - `deploy.sh` sends a service log anywhere but its file on the box, or writes that file without
    `umask 077`;
  - the deploy would run without the Storage Box pair, or check for it only after writing to the
    box.
- The relay repository, which deploys to the same server, gets its own review, tracked on the
  relay's board.

## [3.1.1] - 2026-12-07

### Fixed

- **The version title strip no longer aborts on a live app.** Its verify pass counted every
  prefixed title in the app after the UPDATE, but the transaction is READ COMMITTED, so a later
  statement takes a fresh snapshot and sees rows committed since. One install still on an older
  release sending a single event mid-run aborted the whole transaction over a row the run never
  claimed to touch, and because the strip hangs off `scripts/backup.sh`, that abort would have
  failed the night's backup unit with it. The first production dry run hit it immediately
  (2026-12-07, with 65 installs still on 0.70.0), so 3.1.0's strip would have been a nightly
  no-op that reported failure. The verify is gone rather than narrowed: the UPDATE's `SET` is the
  exact inverse of its `WHERE`, so within its own snapshot there was never anything for it to
  find. The reasoning is recorded in the SQL so it does not get added back.
- **The runbook's by-hand commands use `sudo -iu analytics`.** Plain `sudo -u analytics` keeps the
  admin login's working directory, which is `0750 deploy:deploy` and unreadable to `analytics`.
  Every script here reaches Docker through `compose_jobs`, and `docker compose` stats its working
  directory before reading the compose file, so every documented by-hand invocation died with
  `stat .: permission denied` before running any SQL. All 19 of them, and the three script
  headers, now use the login-shell form.

## [3.1.0] - 2026-12-07

### Fixed

- **The Versions panel reads one bare version per row.** Desktop releases up to 0.70.0 sent
  "Kangentic 0.70.0" as their Umami page title, and 0.71.0 and later send the bare version
  (kangentic #1367), so the panel listed both shapes at once and a single release could hold two
  rows. `kangentic/sql/strip-version-prefix.sql` rewrites the old shape into the new one, scoped
  to the Desktop website id and to a prefix followed by a digit, so no other app's title can be
  caught by it. `url_path` is never written: it has always been the bare version.
  - **It runs nightly, from the end of `scripts/backup.sh`**, rather than once. An install still
    on an older release keeps sending the old shape until it updates, and a restored dump brings
    it back. A title that is already bare does not match, so a run with nothing to do changes
    nothing.
  - **It adds no systemd unit, deliberately.** `deploy/install-box.sh` writes
    `/etc/sudoers.d/analytics` with one exact command line per unit file, so a unit the box has
    not seen would fail the next `deploy.sh` on its `sudo install`. Hanging off the backup needs
    no new sudo line and puts a fresh dump immediately before each write.
  - **The first clean-up lands on the first nightly backup after this release**, at about 03:17
    UTC, not at deploy. `scripts/strip-version-prefix.sh` run by hand does it sooner.
  - **The alternative, recorded:** pointing both Versions panels at `path` instead of `title`
    would read every release correctly with no write at all, at the cost of a leading slash on
    each row. `test/boards.test.mjs` fails if those panels move off the title while this job
    exists.
- **The replay script and the desktop-shaped test fixture send the bare title**, matching what
  the app sends today.

## [3.0.1] - 2026-12-07

### Fixed

- **Each app client keeps its own visit.** `SESSION_FROM_DISTINCT_ID` (our patch for
  umami-software/umami#4860) keyed the visit on the install id as well as the session. Two clients
  sending one id without Umami's cache token therefore shared one visit for the clock hour. Two
  one-page visits read as one two-page visit with no bounce, the gap between them counted as time
  on site, and their session replays landed in one recording. The visit is keyed on the client's
  address and User-Agent again, as on the stock image. The session is unchanged, so "Users" is
  too. The same fix is on the patch's upstream PR, umami-software/umami#4861.
  - **What changes on the boards:** an install that changes address mid-hour, such as a phone
    moving between Wi-Fi and cellular, now starts a second visit ("Session") in that hour. No
    app panel shows visits, since the app bars show Users only.
  - **The apps stay as they are.** Neither sends the cache token, and sending it would not stop
    the split for long: the token carries a visit across a move for at most 30 minutes from the
    visit's start (`kangentic/README.md`, "How "Users" counts").
  - **Events from the 2.0.0 deploy (2026-12-07 04:26 UTC) until this release keep their merged
    visits.** Nothing can split them, because Umami stores neither the address nor the
    User-Agent. In practice an install id is one client, so the merge folded an install's
    mid-hour moves into one visit.

## [3.0.0] - 2026-12-07

**Operator note:** after this release, which ships our image with the board link, run
`setup.mjs --update-boards` once (`kangentic/README.md`, "Boards"). Until then the Overview keeps
its old app rows and its badges open each app's page.

### Added

- **The Overview's app badges open that app's board.** On the Overview, the badge on a Desktop,
  Website or Mobile panel now opens the Desktop, Website or Mobile board, still in the Kangentic
  team and on the board's date range and filters. A board names its targets in a new
  `entityBoards` parameter, our own Umami patch; a board without it keeps opening the app's page,
  as the app boards do. A shared board's badge stays a plain label.

### Changed

- **The Overview's Desktop and Mobile rows show each app's two headline goals beside Users.**
  Desktop gains "Started an agent session" and "Finished a task", Mobile "Sent a message" and
  "Answered a prompt". The Users bars still show Users only, since for an app the Sessions tile
  counts hours open and Unique events counts event names.

## [2.1.0] - 2026-12-06

### Added

- **A board panel's app badge opens the app's page.** Our Umami patch for
  umami-software/umami#4862 turns the badge into a link to the app's own page, in the Kangentic
  team and on the board's date range and filters, so the Overview clicks through to each app. It
  takes no setting and no `setup.mjs` run. A shared board's badge stays a plain label.

## [2.0.0] - 2026-12-06

**Deploy note:** this release replaces the stock Umami image with our own, so `compose up`
recreates the `umami` container once. The box pulls without a login, so the package
`ghcr.io/kangentic/analytics` must stay public (`kangentic/README.md`, "Our image"); the deploy's
check refuses an image that does not pull that way. From the first event after the deploy, each
app install counts once more in any range that spans the switch, then once for good; sessions
before it stay split. Rolling back to `kangentic-v1.0.0` returns to the stock image and splits
every install by address again from that moment.

**Operator note:** after this release, which ships our own Umami image with the metrics bar tile
picker, run `setup.mjs --update-boards` once (`kangentic/README.md`, "Boards"). The stock image
ignores the new prop.

### Changed

- **The desktop and mobile metrics bars show Users only.** The four "Active users" panels (two
  on the Overview, one leading each app board) keep Users and its change against the previous
  period, and drop sessions, events and unique events. They use the `metrics` field our Umami
  patch adds to the board metrics bars (umami-software/umami#4856), which `boards.test.mjs` now
  pins.

- **Umami runs our own image, built from this repository** (`ghcr.io/kangentic/analytics`), in
  place of the stock `ghcr.io/umami-software/umami:3.5.1`, so the box carries our patches to Umami
  source. It is named after a hash of the Umami source with our own paths left out
  (`kangentic/tooling/umami-image.mjs`), built and pushed once per hash by a new "Umami image"
  job in `kangentic-checks.yml`, and pinned by tag and digest in `kangentic/compose.yml`. That
  job fails until the pin is right, the stack's tests wait for it, and the deploy refuses a
  commit whose pin was built from other source or does not pull without a login.
- **"Users" counts app installs.** `SESSION_FROM_DISTINCT_ID` (our patch for
  umami-software/umami#4860) keys the session of an event that carries an install id on the app
  and that id alone, so a desktop or mobile install stays one user across networks and Electron
  upgrades. A session keeps the country, OS and browser it was first seen with. kangentic.com
  sends no id and is unchanged. The 13-month id swap and deleting one install work as before.

## [1.0.0] - 2026-12-06

**Deploy note:** the hosted box was converted just before this release: `install-box.sh`, then a
deploy of `main` by hand at once, since the timers the relay-era deploys installed ran as `deploy`,
which can no longer read `/opt/analytics`. That deploy recreated the `umami` container once (its
label-file bind now comes from `/opt/analytics/src/kangentic/` rather than `.../analytics/`) and
left the database and the tunnel running. A box rebuilt from scratch takes the same order, with
the GitHub environment `analytics` here (`DEPLOY_SSH_USER=analytics`), per `kangentic/README.md`,
"First stand-up".

### Changed

- **The stack moved from Kangentic/relay (`analytics/`) into this fork of Umami (`kangentic/`).**
  - It deploys as its own `analytics` user on the box, no longer the relay's `deploy` user:
    `kangentic/deploy/install-box.sh` creates the user with a sudo drop-in of exactly the commands
    `deploy.sh` runs, gives it `/opt/analytics` and the backups, moves the CI key's forced-command
    line onto it, and takes that line off `deploy`. The two systemd units run as `analytics`.
  - A release is a `kangentic-vX.Y.Z` tag, which runs `kangentic-deploy.yml`; a merge to main no
    longer deploys. `kangentic-checks.yml` checks every pull request and push, including
    upstream's own CI steps when a change reaches Umami's code, and `kangentic-monitor.yml` is
    the heartbeat, filing its issue here.
  - The box's clone at `/opt/analytics/src` now tracks `https://github.com/Kangentic/analytics.git`,
    and every path in it moves from `analytics/` to `kangentic/`.
  - Nothing changes at runtime: the same pinned stock image, compose project `analytics`,
    volume, data, secrets, and backup and id-swap schedules. The stack first shipped inside relay
    0.5.1 (2026-12-04).

- **The analytics runbook matches the live setup (`kangentic/README.md`).** First stand-up walks
  Cloudflare's current dashboard for the `analytics` tunnel, its token and its published route;
  "The rate rule" gives the rule's location, name, exact expression and settings, and notes that it
  takes the zone's only Free-plan rate-limiting slot; and the Hetzner data processing agreement the
  public privacy policy relies on is recorded. healthchecks.io is dropped: the nightly backup and
  the monthly id swap no longer alarm on failure, and a new "Checking the timers" section says how
  to check them on the box. Docs and comments only; the stack's behavior does not change.

- **Four team-owned analytics boards, defined in `kangentic/scripts/setup.mjs`.**
  - Overview, Desktop, Website and Mobile replace the admin-only "Daily" and "All products" boards.
    Each leads with active users. The script never deletes a board, so the old two stay on the
    server until someone deletes them in Umami (`kangentic/README.md`, "Boards").
  - They belong to the Kangentic team, so view-only members and the `mcp` key can read them.
  - `BOARD_LAYOUTS` is the source of truth, pinned panel for panel by the new
    `kangentic/test/boards.test.mjs`. A plain run never overwrites a board, `--update-boards`
    pushes a layout change, and `--print-boards` reads an editor tweak back. An unknown flag stops
    the run before it reaches the server.
  - The script also pins the three app ids and names (Desktop, Website, Mobile) and creates the
    seven saved goals the Goal panels read.
  - Umami's `FAVICON_URL` now points at kangentic.com, which serves the app marks from
    `@kangentic/branding` and sends every other domain to DuckDuckGo.

- **The analytics runbook says how far "Users" is from installs (`kangentic/README.md`, "How
  "Users" counts").**
  - Measured on 2026-12-06, live desktop traffic ran about 1.4 sessions per install. No extra
    session changed city, so the cause is a new address within one city, on one network or on two
    such as home and work.
  - The Aptabase import added 332 sessions with no install id in that week alone. Each counts as a
    user in any range that reaches back into the import, and Desktop's week-over-week change reads
    as a fall until about 2026-12-22.
  - Umami's ranges are aligned, not rolling: Last 24 hours covers up to 25 hours and Last 7 days
    covers 8 calendar days, so a count by hand over a rolling window reads lower than the board.
  - Upstream, umami-software/umami#4860 asks for counting by install id. The runbook says what to
    do if it lands, and the two fallbacks if it does not.
  - Docs and comments only.
