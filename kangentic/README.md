# Kangentic analytics: Umami next to the relay

Kangentic's own usage analytics (the desktop app, kangentic.com and the mobile app) run on the
relay's Hetzner box as a separate, fenced stack: our own build of Umami from this repository
(see "Our image"), Postgres on a Hetzner Volume, and a Cloudflare Tunnel. The two share the
server and nothing else: analytics has its own unix user, deploy key, compose project, GitHub
environment and repository. The design was signed off as kangentic #1310. This is the operator
runbook.

```
desktop / site / phone --https--> Cloudflare (analytics.kangentic.com, one rate rule on /api/send)
                                       |  outbound-only tunnel, no port open on the box
                                       v
                       tunnel (cloudflared) ---> umami:3000 ---> db (Postgres 17)
                       [compose project `analytics`, its own network]      |
                                                                           v
                                                    /mnt/analytics (Hetzner Volume, 20 GB)
                                                                           |  nightly pg_dump
                                                                           v
                                                    Hetzner Storage Box BX11 (Falkenstein)
```

## This repo

Kangentic/analytics began as a public fork of
[umami-software/umami](https://github.com/umami-software/umami) at v3.5.1 and is our own now (the
owner's decision, 2026-12-22): we merge no upstream release, send no patch upstream, and rewrite
Umami's files where our work needs it. Only its security fixes are picked over (see "Security fixes
from upstream"). It has two parts:

- **The stack**, `kangentic/`: compose, deploy, jobs, tests, this runbook, its changelog, and the
  board tooling under `kangentic/tooling/`. With it go `CLAUDE.md`, `.claude/` and
  `kangentic.json` at the root (the Kangentic board and its agents), `.mcp.json` (an agent's
  connection to the server, see "MCP") and `.github/workflows/kangentic-*.yml` (checks, deploy and
  the public heartbeat).
- **Umami source**, every other path. Every page is ours and lives there, in `src/app/(insights)`,
  with `src/app/api/insights`, `src/lib/insights`, `src/queries/sql/insights` and the MCP tools
  that read them (see "The dashboard"). Umami's own pages are gone. What is left of it is what
  collects, stores and guards the data: the tracker, the collector, the accounts, the database and
  the API its MCP tools use.

The two never import each other, and a commit changes one or the other: our image is named after
a hash of the second part alone (see "Our image"). Upstream's own workflows (`ci.yml`, `cd.yml`,
`cd-cloud.yml`, `gitleaks.yml`, `stale-issues.yml`) are disabled in the fork's Actions settings;
`kangentic-checks.yml` runs the same CI steps itself whenever a change reaches Umami source. Our
own code is MIT, like Umami's (`kangentic/LICENSE`).

The stack's version is `kangentic/package.json`'s, its release notes are `kangentic/CHANGELOG.md`,
and a release is a `kangentic-vX.Y.Z` tag (see "Deploy").

| Path (under `kangentic/`) | What |
|---|---|
| `compose.yml` | The stack: `db`, `umami`, `tunnel`, and the one-shot `jobs` service (profile `jobs`) |
| `deploy/install-box.sh` | Run from a workstation: the stack's side of the box (the `analytics` user, its sudo drop-in and key, `/opt/analytics`, the wrapper, the volume) |
| `deploy/ci-deploy-wrapper.sh` | The analytics CI key's forced command, installed root-owned at `/opt/analytics/bin/` |
| `deploy/deploy.sh` | Runs on the box: volume gate, timers, pull, start, health gate, the read-only role and the agents' SQL login |
| `systemd/` | `analytics-backup.timer` (nightly) and `analytics-rekey.timer` (monthly) |
| `scripts/` | `backup.sh`, `restore.sh`, `rekey.sh`, `delete-install.sh`, `strip-version-prefix.sh`, `clear-city.sh`, `setup.mjs`, `replay.mjs` |
| `sql/` | The read-only role, the agents' SQL login and its views (`agent-role.sql`), the 13-month id swap and deleting one install (with their identity guard), the Desktop version title strip and the city clear-out |
| `test/` | `compose.test.mjs` (fence invariants), `setup.test.mjs` (the command line of `setup.mjs`), `umamiImage.test.mjs` (the image's source hash and pin), `workflowExposure.test.mjs` (what a public run log can show), `preview.test.mjs` (the preview's rules), `insights.test.mjs` (what the dashboard and this directory must agree on, and the release check of it) and `jobs.test.mjs` (a throwaway stack) |
| `tooling/` | The board's tooling: the Bash guard hook, the review verdict script, the entry-point helper the scripts share, `umami-image.mjs`, which names our image and checks its pin (see "Our image"), `preview.mjs`, a local copy of production for the `/preview` skill (see "Previewing on production's data"), and `verify-release.mjs`, which opens the pages, tries the sign-in and reads the dashboard after a release |
| `package.json`, `CHANGELOG.md`, `LICENSE` | Version and test scripts, release notes, MIT license |

The workflows: `kangentic-checks.yml` (every pull request and push to main, and the job that
builds our image), `kangentic-deploy.yml` (a `kangentic-v*` tag, or by hand) and
`kangentic-monitor.yml` (the public heartbeat).

## Next to the relay

The relay ([Kangentic/relay](https://github.com/Kangentic/relay)) and analytics share the server
and nothing else. The relay's `infra/hetzner/provision.sh` builds the box: Ubuntu, Docker, the
admin login (`deploy`, with passwordless sudo, which `ssh relay-prod` reaches) and the relay's own
deploy key. Analytics then sets up its own corner with `deploy/install-box.sh`: the `analytics`
user, its sudo drop-in and CI key, `/opt/analytics` and the volume. Each CI key logs in as its own
user and is forced to its own wrapper (`/opt/relay/bin/...` and `/opt/analytics/bin/...`), so
neither repository's deploy can run the other's.

Still shared at the box level, so worth knowing before changing either side:

- **The Docker daemon and its swap drop-in.** `MemorySwapMax=0` for every `docker-*.scope`,
  written by the relay's cloud-init and deploy, is what holds the analytics containers to no swap
  on the host side.
- **The `docker` group.** Both `deploy` and `analytics` are in it, and it is root-equivalent (a
  container can bind-mount the host), so the user split separates keys, files and sudo, not root.
- **The relay's image prune.** Every relay deploy ends with
  `docker image prune -af --filter until=168h` (see the table below).
- **The cloudflared pin.** `compose.yml`'s `tunnel` and the relay's opt-in `tunnel-ab` service
  both pin `cloudflare/cloudflared:2026.9.0`. A coincidence, not a coupling: either can move
  alone.
- **Hetzner.** The volume (`analytics-data`) and the Storage Box (`analytics-backups`) live in
  the relay's Hetzner project and carry the label `project=relay` (with `role=analytics`), from
  when this stack lived in the relay repository.
- **The host key.** `ANALYTICS_SSH_KNOWN_HOSTS` is the same line as the relay's
  `DEPLOY_SSH_KNOWN_HOSTS`, under the same alias, `relay-production`.

The relay and the phones on it must never notice analytics. What holds that:

| Risk | Why it cannot happen |
|---|---|
| A relay deploy removes analytics | The relay's deploy runs `up --remove-orphans` and its rollback on compose project `compose`. Analytics is project `analytics` (`name:` in `compose.yml`), so none of its containers is an orphan of the relay's. |
| A relay deploy restarts analytics | The relay's deploy never names an analytics service. In the other direction, the stack's files are no longer in the relay's repository at all, so no analytics change can trip the relay's skip gate and recreate the relay. |
| The relay's image prune deletes a running analytics image | `docker image prune -af --filter until=168h` removes only images no container uses, running or stopped. Measured in a throwaway `docker:27-dind`: an image used by a running container and one used by a stopped container both survived; an unused one went. The one gap: an image pulled by an analytics deploy but not yet started could be pruned in the seconds between, and `compose up` then pulls it again. |
| An analytics deploy touches the relay | `deploy/deploy.sh` drives project `analytics` only and never prunes, never formats a disk, never loads a module or writes a sysctl. Its CI key logs in as `analytics` and is forced to its own wrapper, which knows only `/opt/analytics` and deploys only a commit on main or one already in the clone. That is the real leash: `analytics` is in the root-equivalent docker group, so a commit that reaches main is trusted with the box. Its sudo drop-in allows exactly the commands `deploy.sh` runs, which keeps the deploy honest rather than fencing it. |
| Analytics eats the relay's memory | The fence below: hard caps without swap, `oom_score_adj` 1000 on every analytics container, so the kernel picks analytics first if the host ever runs short. |
| Analytics eats the relay's CPU | `cpus` 0.5 / 0.5 / 0.25 and `cpu_shares` 256 against the relay's 1024. |
| Analytics fills the relay's disk | Postgres lives on the volume, never the root disk: the data bind has `create_host_path: false`, so a volume that failed to mount stops Postgres instead of letting it start empty on `/`. Logs rotate at 10 MB x 3. The nightly backup fails above 80% on either disk, though nothing alarms on that failure (see "Checking the timers"). |
| Analytics opens a port | No `ports:` anywhere (`test/compose.test.mjs` asserts it). The tunnel dials out. Caddy and the relay's `infra/compose/docker-compose.prod.yml` are untouched. |
| A relay `provision.sh` run undoes this stack's setup | While the relay's `provision.sh` still carries its analytics steps from before the move, a run of it hands `/opt/analytics`, `secrets/` and `state/` back to `deploy`, reinstalls the wrapper from the relay's copy, and can put the analytics key back on `deploy`. Run `deploy/install-box.sh` after any `provision.sh` run: it converges all of that back. |

## The fence

Every analytics container has a hard memory cap and no swap (`memswap_limit` equal to
`mem_limit`; the box's `MemorySwapMax=0` drop-in for `docker-*.scope` enforces the same).

| Service | Cap | Measured peak it cannot give back | Notes |
|---|---|---|---|
| umami | 320 MiB | 263 MiB at this cap with the dashboard, locally; before it 241 MiB locally and 248 MiB on the box | anonymous memory plus kernel; page cache on top is reclaimable |
| db | 192 MiB | 156 MiB at this cap, 167 MiB uncapped | anonymous plus 48 MB of shared buffers |
| tunnel | 48 MiB | not yet measured on the box | |
| **total** | **560 MiB** | | `test/compose.test.mjs` holds the sum at or under this |

**Why not the design's 224 / 176 (448 MiB).** Those figures came from the #1310 trial, whose
containers ran with `memswap_limit` at twice `mem_limit`. The trial's Umami had hit its 224 MiB
cap 858 times and held 53 MiB in swap (about 277 MiB in all), and its Postgres had hit its cap
103,258 times with 99 MiB in swap at peak. Without swap, Umami 3.5.1 at 224 MiB is killed by the
kernel on its first logins: anonymous memory climbs from 92 to over 193 MiB within a second as
the API bundle loads, and settles near 218 MiB once the dashboard pages have loaded. Bounding
V8's heap does not help: `--max-old-space-size` 96 or 128 runs V8 itself out of heap, and 160
with 2 MiB semi-spaces is still killed by the cgroup, because about 50 MiB lives outside the V8
heap.

**How it was measured** (local, Docker Desktop, the pinned images, no swap, 2026-12-04): the
trial's real history restored (493 MB, 339,422 events), then the busiest real desktop day
(2026-11-25: 5,565 events from 88 installs, hourly page views included) replayed with
`scripts/replay.mjs`, squeezed into 8 minutes, together with synthetic kangentic.com and mobile
page views and the boards (Umami's own pages, since removed) read in a loop over 7 days to a year (`replay.mjs dashboard`). Sampled
every 250 ms inside each container.

| Pass | Load | Umami (anon + kernel) | Postgres (anon + shmem + kernel) | Result |
|---|---|---|---|---|
| 1x, uncapped | 6,265 events in 8 min, 7,200 board requests | 255 MiB | 167 MiB | no failures, p99 285 ms |
| 5x, uncapped | 31,325 events in 8 min (65/s), 4,680 board requests | 266 MiB | 160 MiB | no failures, p99 660 ms |
| 5x, at 320 / 192 | same | 241 MiB | 156 MiB | no failures, p99 697 ms, no OOM kill |

5x in 8 minutes is about 200 times the rate five times the busiest day really arrives at; it is
a stress test, not a forecast. Postgres runs with parallel query off
(`max_parallel_workers_per_gather=0`): at half a CPU the extra workers add memory, not speed.
JIT is off too (`jit=off`): compiling a dashboard query cost it 45 to 130 ms and saved less.
Reading ahead is left to the kernel (`effective_io_concurrency=0`). At Postgres's default of 1 a scan
asks for one 8 KB page ahead at a time, which stops the kernel from reading ahead, and every page is
then its own trip to the volume, which is on the network. None of the three is a cap, and none
changes what the containers may hold.

**Our image against stock** (local, 2026-12-06, before our image first shipped): the same 5x
pass at 320 / 192, twice, each from a fresh restore of that evening's production backup (520 MB,
354,670 events), once on the stock `ghcr.io/umami-software/umami:3.5.1` and once on our image
built from this repository with `SESSION_FROM_DISTINCT_ID` on.

| Image | Load | Umami (anon + kernel) | Postgres (anon + shmem + kernel) | Result |
|---|---|---|---|---|
| stock 3.5.1 | 31,325 events in 8 min, 1,440 board requests | 236 MiB | 149 MiB | no failures, p99 720 ms, no OOM kill |
| ours | 31,325 events in 8 min, 2,760 board requests | 241 MiB | 150 MiB | no failures, p99 493 ms, no OOM kill |

Our build holds what stock does: 6 MiB more in Umami while it answered nearly twice the board
requests, and the same 241 MiB stock held at this cap on 2026-12-04, so the caps stand. The
replay sends each install from one address, so it loads the session change without exercising
it; `test/jobs.test.mjs` checks that an install stays one session across addresses.

**With the dashboard** (local, 2026-12-22, before it first shipped): the same 5x pass at 320 / 192 on
our production image and a restore of that day's backup, with `replay.mjs dashboard` now also
opening the three dashboard pages, all their requests at once, over 7 days to a year, and running
an agent's SQL query each round. It shifts every round's range by a minute, so the database
answers each time and the cache none.

| Image | Load | Umami (anon + kernel) | Postgres (anon + shmem + kernel) | Result |
|---|---|---|---|---|
| ours, with the dashboard | 31,325 events in 8 min, 1,584 dashboard, board and SQL requests | 263 MiB | 130 MiB | no failures, p99 618 ms, no OOM kill |
| the same, storing eight events at a time (2026-12-23) | 12,530 events in 3 min, 528 requests | 256 MiB | 136 MiB | no failures, p99 554 ms, no OOM kill |

Umami holds 22 MiB more than before and never touched its cap (`memory.events` max 0), so the caps
stand, with 57 MiB to spare where there were 79. Under this load the slowest Desktop request took
4.6 s and the slowest SQL query 4.9 s, on a workstation busy with other work; "The dashboard" has
the times without it.

**On the box** (production, 2026-12-04, right after the first deploy, with the relay serving
phones beside it): the same day replayed once into three throwaway apps through an SSH port
forward, squeezed into 10 minutes (6,265 events, about 144 times the day's real rate), with the
boards read in a loop, then the apps deleted with their data. Sampled every 250 ms inside each
container and every 2 s on the host, while a probe paired two clients on the public relay URL
every 5 seconds and sent one frame each way. A first attempt stopped after 6 minutes (about
3,500 events) when the sending process on the workstation was killed. The samplers were restarted
for the full pass, but `memory.peak` and `memory.events`, which count from the container's start,
include that attempt too.

| What | Peak or worst over the 12 minutes |
|---|---|
| Umami | 248 MiB it cannot give back (237 anonymous) of 320. Page cache filled the rest and was reclaimed (`memory.events` max 181). No OOM kill |
| Postgres | 78 MiB of 192, no OOM kill. Low only because production holds no history yet: size by the local 156 MiB, measured with 339,422 events restored |
| Events | 6,265 sent, none failed, p50 54 ms, p99 633 ms |
| Boards | 12,000 requests, none failed, slowest 713 ms |
| Box | MemAvailable never under 988 MiB, memory pressure 0, 6 pages swapped in, CPU pressure (`some`, avg10) up to 24.5% |
| Relay | same container, no restart, `/healthz` 200, at most 62 MiB, 5 CPU seconds in all |
| Relay as a phone sees it | 134 pairings, none failed. Open p50 154 ms (158 before the load); frame round trip p50 80 ms, p99 95 ms, worst 145 ms (83 and 84 before, from 8 probes) |

The fence held on the real box: nothing was killed, nothing failed, and the relay neither
restarted nor slowed in a way a phone could notice. The one visible cost is CPU. At this rate,
the two analytics containers (half a CPU each) and the sshd carrying the port forward kept a
task waiting for a CPU up to a quarter of the time. `cpu_shares` 256 against the relay's default
1024 is what keeps the relay ahead when that happens. The tunnel was not running (no token yet),
so its 48 MiB is still unmeasured.

**The box** (CPX11: 1914 MiB, 2 vCPU, 38 GB disk). Read on the host on 2026-12-04, before
analytics: over 8 days of `sar`, about 280 MB used on average and at least 1342 MiB available
at the lowest; CPU 99.3% idle on average, 96.1% at the lowest; memory and IO pressure 0; no swap
traffic; 5.0 GB of disk used. The memory the kernel and the host need that cannot be reclaimed
is about 227 MiB outside the containers (the relay held 61 MiB, Caddy 23 MiB).

With the relay at its own 1200 MiB cap and analytics at all of its 560 MiB, the box would need
1200 + 560 + 227 = 1987 MiB of its 1914. That double worst case is the one this sizing gives up:
if it ever happened, `oom_score_adj` 1000 makes the kernel kill an analytics container, never the
relay. Day to day the relay holds about 60 MiB, so the box keeps over a gigabyte free. Raising
the total from the design's 448 to 560 MiB was the recommended option in task #26; the
alternatives were lowering the relay's own 1200 MiB cap (a change to the relay's
`infra/compose/docker-compose.prod.yml`, so a relay release) or a larger server.

**Re-measure after a large change to Umami source:** restore a dump into a local stack, run
`replay.mjs` as above (its `dashboard` command reads the dashboard) with `test/compose.test.yml`
publishing the port, and read the peaks with a sampler inside each container (`anon`, `shmem` and `kernel` from `/sys/fs/cgroup/memory.stat`).

## First stand-up

Done once; a rebuild follows "Rebuilding the box" instead.

1. **Keys and secrets.** On a workstation, out of git: `.secrets-local/analytics/` in a checkout
   of this repo is ignored, and is where `install-box.sh` looks for the CI key's `.pub` by default.
   - `ssh-keygen -t ed25519 -f analytics-ci-deploy -N '' -C analytics-ci-deploy` (the analytics
     CI key; `deploy/install-box.sh` reads the `.pub`).
   - `ssh-keygen -t ed25519 -f analytics-storagebox -N '' -C analytics-storagebox` (the box's key
     for the Storage Box).
   - `openssl rand -hex 32` four times, for `UMAMI_APP_SECRET`, `ANALYTICS_DB_PASSWORD`,
     `ANALYTICS_READER_PASSWORD` and `ANALYTICS_AGENT_PASSWORD`. Hex only: compose reads the `.env`
     and would interpolate a `$`.
     `UMAMI_APP_SECRET` seeds every session id; it must never change, so keep a copy: GitHub
     secrets cannot be read back.
2. **Hetzner** (`hcloud`, context of the relay's project). Prices read from the API on
   2026-12-04: the volume is $0.0767 per GB a month ($1.53 for 20 GB), the BX11 $4.00 a month
   with no setup fee.
   - `hcloud volume create --name analytics-data --size 20 --location ash --format ext4 --label project=relay --label role=analytics`,
     then `hcloud volume attach --server relay-ashburn-us-east analytics-data` (hot, no reboot,
     no automount) and `hcloud volume enable-protection analytics-data delete`.
   - `hcloud storage-box create --name analytics-backups --type bx11 --location fsn1 --password <random> --ssh-key "$(cat analytics-storagebox.pub)" --enable-ssh=true --enable-samba=false --enable-webdav=false --enable-zfs=false --reachable-externally=false --label project=relay --label role=analytics`,
     then `hcloud storage-box enable-protection analytics-backups delete`. BX11 is offered in
     Falkenstein and Helsinki only. Not reachable from outside Hetzner's network: only the box
     talks to it. The stack logs in with the key and never uses the password, but Hetzner offers no
     way to turn password login off, so the password still logs in: make it long and random, keep
     it only in the owner's password manager, and replace it (`hcloud storage-box reset-password`)
     whenever the key is replaced. Record its host key from the box, since a workstation cannot
     reach the Storage Box: `ssh relay-prod ssh-keyscan -p 23 <storage box host>`. A new box's
     hostname does not resolve at first, and the scan prints nothing until it does (measured
     2026-12-07: about 90 seconds after the box was created). Keep only the key lines, not the `#`
     comments. Then compare each line's
     fingerprint (`ssh-keygen -lf <file>`) with the list under "SSH host keys" in Hetzner's Storage
     Box documentation (docs.hetzner.com, Storage Box, General). On 2026-12-07 all three (RSA,
     ECDSA and ED25519) matched. If one ever does not, stop: do not store that key.
   - The account's **data processing agreement** (not `hcloud`): concluded on 2026-12-05 in
     Hetzner Accounts, under Data processing agreement, with data type "Log data" and affected
     people "The Client's customers and interested parties". kangentic.com's public privacy policy
     relies on it, so keep it in force, and conclude one first on any other Hetzner account the
     stack moves to.
3. **The box.** It needs the relay's `provision.sh` to have built it, and this repository's `main`
   to exist on GitHub (the deploy wrapper fetches `main`). Then, from the root of a checkout of
   this repo, with `ssh relay-prod` reaching the box's admin login:
   ```
   ./kangentic/deploy/install-box.sh
   ```
   It prints each step and is safe to re-run; its inputs, all with defaults, are in its header. It:
   - creates the `analytics` system user (a home, bash for the forced command, the docker group);
   - writes `/etc/sudoers.d/analytics`, checked with `visudo`: exactly the command lines
     `deploy/deploy.sh` runs with sudo (`mount /mnt/analytics`, two `install -d` under it, one
     `install -m 0644` per unit file, `systemctl daemon-reload`, `systemctl enable --now --quiet`
     per timer), so a new sudo line or unit file means re-running it;
   - gives `/opt/analytics` (0750), `secrets/` (0700), `state/` and everything else under it to
     `analytics`, except `bin/`, which stays root's;
   - installs the wrapper root-owned at `/opt/analytics/bin/ci-deploy-wrapper.sh`, from this
     checkout, never from a deploy;
   - clones this repo to `/opt/analytics/src` (or points an existing clone's `origin` here) and
     fetches `main`, leaving the checkout to the next deploy;
   - attaches the volume (with `hcloud`, only when it is not mounted), puts it in `/etc/fstab`
     with `nofail` (`<linux device> /mnt/analytics ext4 discard,nofail,defaults 0 0`) and mounts
     it, never formatting it, then gives `/mnt/analytics/backups` to `analytics`;
   - writes the analytics user's only `authorized_keys` line,
     `command="/opt/analytics/bin/ci-deploy-wrapper.sh",no-port-forwarding,no-agent-forwarding,no-pty <key>`;
   - removes any line naming that wrapper from the relay's `deploy` user, printing what it
     removed.

   A box where the stack ran under `deploy`, from the relay repository, converts the same way.
   Deploy right after it (step 5): the timers that older deploys installed still run as `deploy`,
   which can no longer read `/opt/analytics`, until a deploy from this repo replaces them.
4. **GitHub**, repository Kangentic/analytics:
   - the default branch is `main` (scheduled workflows such as the heartbeat run only there);
   - Actions has upstream's workflows disabled (see "This repo");
   - environment `analytics`, no reviewer, deployment branches and tags: `main` and tags
     matching `kangentic-v*` (a tag push deploys from the tag; a run by hand starts from `main`).
     Secrets and variables in the table below;
   - the package `ghcr.io/kangentic/analytics` public, once its first image is pushed (see
     "Our image"): the box pulls it without a login.
5. **First deploy**: run `kangentic-deploy.yml` from `main` (Actions > Kangentic deploy > Run
   workflow), or push the first `kangentic-vX.Y.Z` tag. Without a tunnel token, Umami comes up
   privately.
6. **Setup**, over an SSH port forward (find Umami's address on the analytics network with
   `docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' analytics-umami-1`):
   ```
   ssh -N -L 3310:<umami address>:3000 relay-prod
   UMAMI_URL=http://127.0.0.1:3310 UMAMI_ADMIN_PASSWORD=<new> UMAMI_MCP_PASSWORD=<new> \
     node kangentic/scripts/setup.mjs --mcp-key-out mcp-key
   ```
   It replaces the stock `admin`/`umami` login, then creates:
   - the team, "Kangentic";
   - the three apps, Desktop, Website and Mobile, each at the fixed id its client ships;
   - the view-only `mcp` user and its API key.

   A second run changes nothing, and a later one puts back an app's name, domain or team. The deploy
   never runs it, so a release that changes what it sets up needs it run once by hand.
   `--url <address>` and `--admin-password-file <file>` stand in for `UMAMI_URL` and
   `UMAMI_ADMIN_PASSWORD`, so nothing has to be exported and no secret reaches an argument list. The
   flag wins over the variable, and there is no default password file, because the script writes.

   Keep the admin and mcp passwords and the key in `/opt/analytics/secrets/` (mode 0600, owned by
   `analytics`) and in the owner's password manager. **Changing the `admin` password in Settings means
   changing it there and in `.secrets-local/analytics/` too**, since `setup.mjs` signs in with it. It
   signs in as `admin` with a password alone, so renaming that account, or asking it for a two-factor
   code, stops the script. API keys are not touched by either.
7. **Cloudflare** (the dashboard as it was on 2026-12-05, when this was done), in this order:
   1. **Networking > Tunnels > Create Tunnel**, name `analytics`. It is remotely managed: its
      route lives in Cloudflare, not in a file on the box.
   2. The token. The create page shows it only inside a `cloudflared ... service install <token>`
      command, behind its "Copy to clipboard" button. Do not run that command. Paste the whole
      command into the value of the `CF_TUNNEL_TOKEN` secret (GitHub environment `analytics`),
      delete everything except the token (the command's last word), and save. Store it only
      there; the deploy delivers it to the box. To read it again later: the tunnel's Overview,
      under "Tunnel token".
   3. Leave the create page. Its "Continue" stays disabled until a connector connects, and the
      connector is the stack's own `tunnel` service, so nothing is installed by hand. Open the
      tunnel's own page instead (Networking > Tunnels > `analytics`).
   4. **Routes > Add route > Published application**: subdomain `analytics`, domain
      `kangentic.com`, service URL `http://umami:3000`. This creates the proxied CNAME record from
      `analytics.kangentic.com` to the tunnel's `cfargotunnel.com` name.
   5. The rate rule (see "The rate rule").
   6. **Rules > Settings > Managed Transforms**: turn on **Add visitor location headers** (added
      2026-12-08 on task #10, after the stand-up). Cloudflare sends only `cf-ipcountry` without
      it, so every session records a country and no region, and the Regions lists stay empty
      (see "Regions"). It is zone-wide: every proxied host on `kangentic.com` gets the
      location headers too, the relay among them, whose Caddy drops every request header from
      its logs.
   7. Redeploy: run `kangentic-deploy.yml`. It delivers the token, `deploy.sh` starts
      `tunnel`, and the tunnel connects. `https://analytics.kangentic.com/script.js` and
      `/api/heartbeat` then answer 200.
8. **Monitoring**: there is no healthchecks.io check (the owner's choice on 2026-12-05: Cloudflare
   and Hetzner services only). `ANALYTICS_HEALTHCHECKS_PING_URL` stays unset, so a failed nightly
   backup or a failed monthly id swap raises no alarm: check them by hand (see "Checking the
   timers"). The repository variable `ANALYTICS_MONITOR_ENABLED`, set to `true`, switches on the
   public heartbeat (`kangentic-monitor.yml`, which runs on GitHub only and files an issue in this
   repository when `/api/heartbeat` stops answering). It is off for now. A fork starts with Issues
   turned off, so turn them on in the repository's settings before switching it on.
9. **Prove it end to end**: send one desktop-shaped event with a test id, see it on
   `https://analytics.kangentic.com/desktop`, then delete it:
   ```
   curl -sS https://analytics.kangentic.com/api/send -H 'content-type: application/json' \
     -H 'user-agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36' \
     -d '{"type":"event","payload":{"website":"7c1d6b0e-3f5a-4e2b-9a61-2d8c4f0b9e37","hostname":"desktop.kangentic.com","url":"/0.0.0","title":"0.0.0","language":"en-GB","id":"ffffffffffffffffffffffffffffffff","name":"app_launch","data":{"osName":"Windows","osVersion":"test"}}}'
   sudo -iu analytics /opt/analytics/src/kangentic/scripts/delete-install.sh ffffffffffffffffffffffffffffffff
   ```

### Secrets and variables (GitHub environment `analytics`)

| Name | Kind | What |
|---|---|---|
| `ANALYTICS_DEPLOY_SSH_KEY` | secret | Private half of `analytics-ci-deploy` |
| `ANALYTICS_SSH_KNOWN_HOSTS` | secret | The box's host key line, under the alias `relay-production` (the same line as `DEPLOY_SSH_KNOWN_HOSTS` in the relay repository) |
| `ANALYTICS_SERVER_IP` | secret | The box's address; this environment holds no Hetzner token to look it up |
| `UMAMI_APP_SECRET` | secret | Seeds session ids. Never rotate |
| `ANALYTICS_DB_PASSWORD` | secret | Postgres `umami` role |
| `ANALYTICS_READER_PASSWORD` | secret | Postgres `umami_reader` role (read-only SQL) |
| `ANALYTICS_AGENT_PASSWORD` | secret | Postgres `umami_agent` role, behind the MCP tool `run_sql` (`sql/agent-role.sql`). Hex only, since it is part of an address. Optional: while it is empty the tool answers that SQL is not set up, the deploy shuts the role's login, and everything else works |
| `CF_TUNNEL_TOKEN` | secret | The `analytics` tunnel's token. Empty until its first delivery keeps the tunnel down; emptying it later does not (see "Deploy") |
| `STORAGE_BOX_USER` | secret | The Storage Box's user (`uXXXXXX`). Required: a deploy without it refuses rather than write an empty backup target |
| `STORAGE_BOX_HOST` | secret | `uXXXXXX.your-storagebox.de`. Required, as above |
| `STORAGE_BOX_SSH_KEY` | secret | Private half of `analytics-storagebox` |
| `STORAGE_BOX_KNOWN_HOSTS` | secret | `ssh-keyscan -p 23` of the Storage Box, run on the box |
| `ANALYTICS_HEALTHCHECKS_PING_URL` | secret | Unset, by the owner's choice (2026-12-05: no healthchecks.io). While it is empty, `backup.sh` and `rekey.sh` skip their pings. A healthchecks.io ping URL here would turn them back on |
| `DEPLOY_SSH_USER` | variable | `analytics` (the user `install-box.sh` creates; the relay's `deploy` no longer carries this key). Public by design: `install-box.sh` fixes it |
| `DEPLOY_SSH_PORT` | variable | `22`. Public by design: sshd's default |

Repository variables: `ANALYTICS_MONITOR_ENABLED` (`true` switches on the public heartbeat;
unset for now) and, optionally, `ANALYTICS_PUBLIC_HOSTNAME`.

**A variable prints in the public log; a secret prints as `***`.** This repository is public, so
every run's log is too, and GitHub prints each step's `env:` block in it. Only a value this
repository already publishes may be a variable. The two above are such values: this runbook names
both, and the box's sshd takes keys only. Anything that names the box or the Storage Box is a
secret. `test/workflowExposure.test.mjs` fails on a workflow that reads any other variable, and on
a row here whose kind differs from what the workflow reads. The Storage Box's user and host were
variables until 2026-12-07, when their appearance in the deploy logs was found. The box they named
was then replaced (see "Moving to a new Storage Box").

## Deploy

A release deploys; a merge to main by itself deploys nothing. The board's Release column bumps
`kangentic/package.json`'s version, promotes `kangentic/CHANGELOG.md`'s `[Unreleased]`, and pushes
a `kangentic-vX.Y.Z` tag on that commit on main, and the tag push runs `kangentic-deploy.yml`. The
prefix keeps clear of upstream's own `vX.Y.Z` tags, which a fetch from upstream can bring in and
which never deploy.

By hand: run `kangentic-deploy.yml` (Actions > Kangentic deploy > Run workflow) from `main`, with
`ref` empty for main's head, or set to a tag, branch or commit. The commit must be on main or
already in the box's clone, or the wrapper refuses it. **A rollback** is the same run with `ref`
set to an older tag, such as `kangentic-v1.0.0`; across a schema migration it also needs
the dump from before that release (see "Backup and restore"). Each tag's commit pins its own image, so a
rollback runs exactly the image that tag shipped. Rolling back to `kangentic-v1.0.0` returns to
the stock Umami image without `SESSION_FROM_DISTINCT_ID`, so every install splits by address
again from that moment (see "How "Users" counts").

Each run first checks the stack at exactly the commit it is about to deploy: that `compose.yml`
pins the image built from that commit's own Umami source and that the image pulls without a
login (see "Our image"), then the same checks as `kangentic-checks.yml`. It builds nothing. It
then overwrites the box's `.env` from the GitHub secrets (so edit
secrets in GitHub, never on the box), and the wrapper, logged in as `analytics`, checks out that
commit and runs `deploy/deploy.sh`, which:

1. refuses to go on unless `/mnt/analytics` is a mounted volume (it mounts it from `/etc/fstab`
   if the line is there, and never formats anything);
2. installs the systemd timers, reloading only when a unit changed;
3. pulls the pinned images, starts `db`, drops the agents' SQL views (Umami's migrations run as it
   starts, and one that changes a column a view reads would fail), then starts `umami`, and
   `tunnel` once its token exists;
4. waits up to three minutes for every started service to be healthy, and fails otherwise (there
   is no automatic rollback: a failed analytics deploy affects only analytics; redeploy the
   previous tag by hand). The public log then shows each service's state only. The services' own
   logs can carry row values and tunnel ids, so they go to `/opt/analytics/state/deploy-failure.log`
   on the box (mode 0600): `ssh relay-prod`, then
   `sudo -iu analytics cat /opt/analytics/state/deploy-failure.log`;
5. applies the read-only role, so a rotated reader password lands;
6. applies the agents' SQL login and builds its views again, or turns the login off while
   `ANALYTICS_AGENT_PASSWORD` is empty.

The tunnel token and the Storage Box key and known hosts are files, written only when their secret
is set, so emptying one of those secrets later leaves the box's copy in place. A deploy also never
stops a running tunnel (`up` names only the services it starts). To take analytics off the public
hostname: empty `CF_TUNNEL_TOKEN`, then on the box remove `/opt/analytics/secrets/tunnel-token`
and stop the tunnel, both as `analytics`:

```
sudo -iu analytics rm /opt/analytics/secrets/tunnel-token
sudo -iu analytics docker compose --env-file /opt/analytics/.env -f /opt/analytics/src/kangentic/compose.yml stop tunnel
```

## Our image

The box runs Umami built from this repository, with our dashboard and our changes to Umami's own
files in it. Those are described where they matter: what "Users" counts under "How "Users"
counts", and what keeps strangers out under "What an outsider can reach". The image is
`ghcr.io/kangentic/analytics:<Umami version>-<source hash>`, built from the repository's own
`Dockerfile` for `linux/amd64` only. Its one build argument, `SOURCE_HASH`, is that hash, so that
Settings can show the version that is running.

**Named after its source, not a commit.** The source hash is the first 12 hex characters of a
sha256 over `git ls-tree -r HEAD`, leaving out our own paths (`kangentic/`, `.claude/`,
`CLAUDE.md`, `kangentic.json`, `.mcp.json`) and all of `.github/`, upstream's disabled workflows included: the
same paths `.dockerignore`'s Kangentic lines keep out of the build, which never reads them.
`node kangentic/tooling/umami-image.mjs expected` prints the name for the checkout. A commit
cannot carry the digest of an image built from itself, but a commit that changes only our own
paths keeps its parent's hash, so it can pin the image built from the commit before it. The hash
also survives the rebase merge that lands a pull request, which a commit id would not.

**How a change to Umami source ships.**

1. The pull request's "Umami image" job (`kangentic-checks.yml`) builds and pushes the image for
   the branch's source, labelled `kangentic.analytics.umami-source=<hash>`, then fails: the pin
   in `compose.yml` still names the old image. Its log and job summary end on the line to pin.
2. A commit that changes only `kangentic/compose.yml` pins that line (`/pull-request` does this in
   the Testing column). The job then passes, and "Check analytics stack" runs the jobs against the
   new image.
3. The release's deploy check (`kangentic-deploy.yml`) refuses a commit whose pin is not its own
   source's image, or an image that does not pull without a login.

An image is built once per hash and never rebuilt: a rebuild would get a new digest (the build
fetches the newest GeoLite2 database, as upstream's does) and strand every pin of the old one.
So never delete an old version of the package either, or the tag that pinned it can no longer
roll back to it.

**Building it on a workstation** (to measure the fence, say) needs a checkout with LF line
endings. On Windows with `core.autocrlf=true`, `scripts/start-docker.sh` reaches the image with
CRLF and the container restarts forever on `set: illegal option -`. Check out a scratch worktree
with `git -c core.autocrlf=false worktree add --detach <path> HEAD` and build from there. CI's
checkout is LF, so the images it pushes are not affected.

**The package is public.** The box pulls without a login. A new package on GitHub may start
private: after its first image, open the package `kangentic/analytics` under the organisation's
Packages, then Package settings > Change visibility > Public. The "Umami image" job warns while
it is not, and the deploy refuses to go on. CI's own jobs log in, so they pull either way.

## Security fixes from upstream

No Umami release is merged here. What we do want is a fix for a hole in code we still run.
Upstream publishes them as security advisories on umami-software/umami; watching that repository
for security alerts (Watch > Custom) is how to hear of one. On 2026-12-23 it had four, and this
fork carries the fix for each.

1. Read the fix and see whether the code it touches still exists here and is reachable (see "What
   an outsider can reach").
2. On a branch from `main`: `git fetch upstream`, then `git cherry-pick -x <commit>` (remote
   `upstream` is umami-software/umami). Umami's files have changed here, so read what a conflict is
   about rather than taking either side, and add a test that fails without the fix.
3. Ship it like any change to Umami source: the pull request builds and pins the image (see "Our
   image").
4. **A fix that brings a migration** is one-way once Umami has started on it, so back up first
   (`sudo -iu analytics /opt/analytics/src/kangentic/scripts/backup.sh`): rolling back then means
   restoring that dump. Number the migration after our own last one. If it adds a table or column
   that carries a session, visit or distinct id, `npm --prefix kangentic run test:jobs` fails on
   the identity guard (`sql/identity-guard.sql`) until the id swap and the deletion handle it.

Dependencies are the other half: `corepack pnpm@<version> audit --prod` lists known holes in them,
and an override in `pnpm-workspace.yaml` raises one that a package pins too low.

## Backup and restore

`analytics-backup.timer` runs `scripts/backup.sh` every night at about 03:17 UTC: `pg_dump` in the
custom format from the `jobs` container (its own 48 MiB cap, so the dump never sits inside the
database's), `pg_restore --list` to prove the file reads, a copy to the Storage Box under
`umami/`, then retention: **28 days** on the Storage Box and the newest two on the volume. Short
on purpose, so a deleted install and the 13-month swap are gone from every backup within 28
days. Last, with the night's dump already safe on the Storage Box, it runs
`scripts/strip-version-prefix.sh` (see "The Desktop version titles"), the one write it makes.

**Nothing alarms on it.** The script can ping a healthchecks.io check (start, then success with
the dump size and disk use, or failure with the step it died in), but
`ANALYTICS_HEALTHCHECKS_PING_URL` is unset by the owner's choice, so it skips every ping. A failed
run (the dump, the copy to the Storage Box, the pruning, a disk over 80%, the title strip) and a
timer that stopped firing both go unnoticed until someone looks: see "Checking the timers" below.
The strip runs last and is reported by the step it died in, so a failure there means the night's
dump was taken and uploaded first.

By hand, from the box's admin login (`ssh relay-prod`), every script here runs as the `analytics`
user, who owns `/opt/analytics`, its `.env` and the backups: prefix it with `sudo -iu analytics`,
or open a shell as that user by running that with no script after it.

**The `-i` is load-bearing.** Plain `sudo -u analytics` keeps the admin login's working directory,
and that home is `0750 deploy:deploy`, which `analytics` is not in. Every script here reaches
Docker through `compose_jobs`, and `docker compose` stats its working directory before it reads
the compose file, so it dies with `stat .: permission denied` before any SQL runs. `-i` starts a
login shell in the `analytics` user's own home, where that cannot happen. Measured 2026-12-07.

```
# Prove a dump restores, without touching live data (a scratch database, compared, dropped):
sudo -iu analytics /opt/analytics/src/kangentic/scripts/restore.sh --check            # newest on the Storage Box
sudo -iu analytics /opt/analytics/src/kangentic/scripts/restore.sh --check umami-20261204T031700Z.dump

# Replace the live database (stops umami and the tunnel, restores in one transaction, restarts):
sudo -iu analytics /opt/analytics/src/kangentic/scripts/restore.sh --live umami-20261204T031700Z.dump
```

### Checking the timers

Neither the backup nor the id swap reports anywhere, so look on the box (`ssh relay-prod`, the
admin login; the journal needs `sudo`, which the admin has and the `analytics` user does not):

```
systemctl list-timers --all 'analytics-*'      # LAST: when each last fired; NEXT: when it fires again
systemctl show -p Result,ExecMainStatus,ExecMainExitTimestamp analytics-backup.service analytics-rekey.service
sudo journalctl -u analytics-backup.service --since -2d --no-pager
sudo journalctl -u analytics-rekey.service --since -35d --no-pager
```

The backup fires every night and the id swap on the 2nd of each month, so a LAST more than a day
old (backup) or a month old (id swap) means a timer stopped firing. A unit's last run passed when
`systemctl show` reads all three of `Result=success`, `ExecMainStatus=0` and a recent
`ExecMainExitTimestamp`. An empty timestamp means the unit has not run since the box last booted,
and the other two then read the same as a pass, so the journal is the record. A good backup's
journal ends on its summary
line (`dump umami-<stamp>.dump (<bytes> bytes), <count> on the Storage Box, disk /mnt/analytics=<x>% /=<y>%`),
and a good id swap's on the counts its SQL prints. A failed run of either ends on the error it
died of, then systemd's `Failed with result 'exit-code'`. `restore.sh --check` (above) proves the
newest dump on the Storage Box actually restores.

### Moving to a new Storage Box

When the Storage Box's user, host or key may be known outside the analytics environment, move to
a new box instead of replacing the key alone. A sub-account keeps the old box's id in its own
hostname, and the old box's password login cannot be turned off. The last move followed
2026-12-07, when the deploy logs were found to have printed the user and host. Every dump moves
with it, so nothing a restore could need is lost, and the 28-day pruning carries on by the dumps'
names.

The order is the whole procedure. GitHub secrets cannot be read back. The box's copies of the user,
host, key and known hosts change only on a deploy. And a nightly backup against a mismatched set
fails with no alarm (see "Checking the timers"). On the box, every step below runs as `analytics`
(`sudo -iu analytics`) with `scripts/lib.sh` sourced, for `storage_box_ssh`, `storage_box_scp`,
`storage_box_target` and `compose_jobs`. The Storage Box's shell is restricted: one command per
call, no pipes, redirects or globs.

A longer step is easiest as a script piped to the box, which then arrives on its stdin:

```
ssh relay-prod 'sudo -iu analytics bash -s' < script.sh
```

So give every command in it that could read stdin (`compose_jobs`, `scp`) `< /dev/null`, or it
swallows the rest of the script. End the script on `exit`, so a stray last line a Windows shell
adds never runs.

1. **Baseline.** Run `restore.sh --check` (every table's count, restored against live). Then record
   each app's count, and its first and last `created_at`, in `website_event` and `session`. Use
   `compose_jobs -e 'PGOPTIONS=-c default_transaction_read_only=on' jobs psql -X -At -c "<query>"`:
   the session setting means the query cannot write, and it needs no reader password. Keep both
   records off git.
2. **The new box.** Make a new `analytics-storagebox` key pair and a new random password, then
   create the box as in "First stand-up", step 2, under a name the old box does not hold. Turn on
   its delete protection and record its host key from the box. **Change no GitHub secret yet.**
   Until all four change together in step 4, any deploy delivers the old box's user, host, key and
   known hosts, a consistent set, so the nightly backup keeps working.
3. **In one sitting, well clear of the nightly backup (about 03:17 UTC),** do steps 3 to 6. First
   check the volume has room. `backups/` keeps only the two newest dumps, so their size times the
   number of dumps on the old box is roughly what staging adds. Added to what `df -h /mnt/analytics`
   shows in use, it must stay under 80% of the volume: step 6 runs `backup.sh` with `carryover/`
   still in place, and over 80% it fails after its upload and skips the version strip. If it will
   not fit, stop and make room first. Staging cannot be split around step 5, since after that
   deploy nothing on the box can reach the old box. Then stage every `umami-*.dump` from the old
   box into `/mnt/analytics/backups/carryover/`, a directory the backup's pruning never reads.
   Prove each copy with `compose_jobs jobs pg_restore --list /backups/carryover/<name>`, and record
   `sha256sum` of each on the old box and on the volume.
4. **Secrets.** Set all four together in the `analytics` environment: `STORAGE_BOX_USER`,
   `STORAGE_BOX_HOST`, `STORAGE_BOX_SSH_KEY` and `STORAGE_BOX_KNOWN_HOSTS`. Setting the key
   alone first would let a deploy pair it with the old host.
5. **Deploy.** Re-list the old box's `umami/` against the staged set, and stage anything new. Then
   deploy (a release, or Run workflow). It delivers the new `.env`, key and known hosts together,
   and from then on nothing on the box can reach the old box.
6. **Prove it.**
   - Push each staged dump to the new box's `umami/` under a temporary name, then `mv` it, as the
     backup does. Compare its `sha256sum` there with step 3's.
   - Run `backup.sh` by hand: it uploads, prunes, and ends on its summary line.
   - Run `restore.sh --check`, which restores the newest dump from the copy `backup.sh` just left
     in `backups/`, without fetching it. Then run `restore.sh --check <oldest dump>` on the oldest
     carried-over one: it is not in `backups/`, so `restore.sh` fetches it from the new box, which
     proves the new box serves a dump that restores.
   - Check step 1's numbers again. Counts must be at or above the baseline, and first dates
     unchanged.
   - Remove `carryover/`.
7. **Only then, retire the old box.**
   - Nothing lists it any more. After step 5's deploy, the box no longer holds the old box's key,
     and a workstation cannot reach a Storage Box, so step 5's re-list was the last one. Nothing
     writes to the old box after that re-list, because the nightly backup is the only writer and
     steps 3 to 6 run clear of it.
   - `hcloud storage-box disable-protection <old name> delete`, then
     `hcloud storage-box delete <old name>`.
   - Delete every run whose log printed its values, one call per run:
     `gh run delete <run id> --repo Kangentic/analytics`. Deleting the whole run also removes its
     Re-run button, which would replay the workflow that run used.
   - Delete the old key pair.

### Rebuilding the box

A rebuild of the relay's server wipes the box. The volume survives a server delete (it is
detached, not destroyed), and a rebuild in place keeps it attached.

1. The relay rebuilds the server with its own `infra/hetzner/provision.sh` (Kangentic/relay):
   Ubuntu, Docker and its swap drop-in, the admin login.
2. Run `./kangentic/deploy/install-box.sh` from a checkout of this repo (First stand-up, step 3).
   It restores the `analytics` user, its sudo drop-in and key line, the directories, the wrapper
   and the clone, and reattaches and mounts `analytics-data`.
3. Update `ANALYTICS_SERVER_IP` and `ANALYTICS_SSH_KNOWN_HOSTS` if the address or host key changed,
   and redeploy: run `kangentic-deploy.yml` with `ref` set to the newest `kangentic-v*` tag.
4. If the volume survived, that is all: Postgres starts on its existing data. If it did not,
   create and attach a new one (First stand-up, step 2), add it to `/etc/fstab`, redeploy, then
   `restore.sh --live` the newest dump. Umami comes back with every app, saved layout, user
   and key as of that night.

## The dashboard

`https://analytics.kangentic.com` is a dashboard of our own, one page per app: `/website`, `/desktop`
and `/mobile`. The root address shows the one opened last, the website the first time. The pages ship
inside our image (`src/app/(insights)`, `src/app/api/insights`, `src/lib/insights` and
`src/queries/sql/insights`) and read the tables Umami records into, so there is no second service to
run and nothing to keep in step. Umami's own pages are gone, and their addresses lead to the
dashboard. `/insights/<app>`, where it was in 8.0.0 and 8.1.0, leads to `/<app>` with its range and
filters. Those redirects are temporary ones (307), so no browser holds on to one after a rollback.

- **The range, the comparison and the filters are in the address**, so a view can be bookmarked or
  sent to anyone with an account, and means the same to each of them. Only an address with nothing
  after it opens on the reader's own default range. A click on a row filters the whole page by it,
  and a second click stops.
- **A page asks for everything on screen at once**, in four requests. Panels further down ask when
  they come near the screen. One that fails says so in its own place.
- **An answer is kept for a minute**, in the app's memory, by app, range and filters: at most 60 of
  them, and eight million characters in all (`src/lib/insights/cache.ts`). Access is checked before
  the lookup, never by it.

### What the numbers mean

Every number and panel explains itself behind its question mark, and the API and the agent tools
return the same words. These are the ones to know:

| Number | What it counts |
|---|---|
| Active users | Distinct Umami sessions with a page view in the range (see "How "Users" counts"). On the website they are Visitors, and one is an address and a browser, since the site sends no id. On the desktop see "The imported history" below |
| New users | Installs whose first event ever falls in the range. Not `first_launch`, which the apps have sent only since desktop 0.71.0 and mobile 1.9.0, and which a first run that is offline or has analytics off never sends. Under a filter, someone is new only where they also match it: upgrading to a version makes nobody new to it. Installs already here in the first week on record are left out, since everyone was new to it, and the period before shows only when all of it is known |
| Sessions | Times the app was opened, not Umami's visits, which are one clock hour each. On the desktop a session runs from one `app_launch` to the install's next. On mobile it is a stretch of use with no break of 30 minutes. A filter picks whole sessions: one with any part on a screen counts once, at its full length |
| Session length | The median. A desktop launch reports how long the run before it lasted. Until there is a next launch, a session shows "at least" the time to its last event, with a plus sign |
| Versions | Each user once, on the newest version they ran in the range |
| OS versions, Chips | From each user's newest `app_launch`, never the User-Agent |
| Retention | Installs by the week they were first seen, and how many were active in each week after. A year at most, because the 13-month id swap gives older rows new ids. The first week on record holds everyone who was already here, and says so |
| Active now | Seen in the last 60 minutes on the desktop, which reports about once an hour, and in the last 5 on the website and mobile |

**The imported history** ends at 2026-12-06 15:20 UTC and skews some desktop numbers before it. The
analytics before this one gave an install id to the stretch of use that began with a launch and to
none after it, so one install counts as a user many times over (see "What still reads above the number
of installs"). Measured by week on 2026-12-22, installs with an id run on smoothly across that date
while users fall to about a quarter.

- **Too high:** active users, and with them the shares and every list that counts users.
- **Sound:** sessions, session length and new users, which start from a launch.
- **Slightly low:** returning installs and retention, which miss an install that ran a whole week
  without a launch.

The page says so whenever the range or its comparison reaches back that far, and no change is shown
for active users and the shares when a range is compared across the date.

A range is whole hours, days or weeks up to now, in the viewer's timezone, with weeks from Monday.
Every view opens on the last 24 hours unless the reader picked another default in Settings, and the
API and the agent tools default to 24 hours too.
It is compared with the same part of the period before it, so an unfinished day is never set
against a finished one. `compare=yoy` goes a year back instead: 52 weeks for a range drawn by the
week, so that Mondays meet, and the period before for a range longer than a year. 30d is today and
the 29 days before it.

### Arranging it

**Edit layout** on each view reorders, resizes and hides panels, by mouse, touch or keyboard, and
"Use the default" goes back. A layout belongs to one account and one view. It is a `board` row of
type `dashboard`, so **never drop or clear the `board` table**. Its rows of any other type are the
boards of Umami's own pages, which nothing reads any more.

**A release never overwrites a layout.** A saved one is applied to the panels the release has: a
panel that is gone is left out, and a new one takes its default place.

The same over the API, for a script or an agent. The key must be one of the account whose layout
it is (Settings > API keys), and an account that can only view has none, which is why the shared
`mcp` key cannot do this:

```
curl -sS https://analytics.kangentic.com/api/insights/desktop/layout -H "Authorization: Bearer <your API key>"
curl -sS -X PUT https://analytics.kangentic.com/api/insights/desktop/layout \
  -H "Authorization: Bearer <your API key>" -H "content-type: application/json" \
  -d '{"panels":[{"id":"retention","size":"full"},{"id":"chip","hidden":true}]}'
curl -sS -X DELETE https://analytics.kangentic.com/api/insights/desktop/layout -H "Authorization: Bearer <your API key>"
```

The first lists every panel with the sizes it can have. The panels sent keep the order they are
sent in, and each one left out goes right after the panel before it in the default. So a short list
is enough to hide or resize, and moving a panel takes the whole list, from the first answer. The
last goes back to the default.

### Settings

`/settings`, in the page's menu, is one page for the account and, for an admin, for everyone else's.
It shows one section at a time, each at an address of its own, such as `/settings#people`; on a phone
the list of sections comes first. What someone may not do is not shown, and the server refuses it as well
(`src/app/api/admin/admin-routes.test.ts` calls every admin route as an account that may not).

- **Everyone:** the password, two-factor sign-in, API keys (shown once, when made), the version that
  is running, and preferences: theme, default range, time zone and time format. Preferences are kept
  in the browser, not the account.
- **An admin, People:** add, rename, reset a password, change a role, choose who is in the team and as
  what, and delete. **Only someone in the team sees the apps**, so adding a person puts them in it
  unless that is unticked. An admin cannot change their own role or delete themselves, and the team's
  owner can be neither changed nor removed, since nothing could make anyone the owner again.
- **An admin, Two-factor rules:** ask everyone, the team or one person for a code. A rule takes effect
  at a person's next sign-in, and API keys work as before. Two-factor needs a key on the server, which
  it does not have (see "What an outsider can reach"), and the page says so.
- **An admin, Apps:** the three apps with their ids, to read. `setup.mjs` is what names them.

### Its API

Any API key that can see an app can read it. An unknown parameter is refused, so a filter spelled
wrong never answers for everyone. The full reference is `/openapi.json` on the server.

| Route (under `/api/insights/`) | Answers |
|---|---|
| `{app}/summary` | The headline numbers with the period before, their series, the hours, the versions over time, and the top rows of every breakdown |
| `{app}/properties` | The breakdowns that come from what events said: agents, models, features, errors and the like |
| `{app}/breakdown?dimension=` | One breakdown in full, with `search`, `limit` and `offset` |
| `{app}/growth` | New and returning installs by week and month, and retention. Desktop and mobile only, always over the last year |
| `{app}/live` | Who is here now and the latest events |
| `{app}/sessions`, `{app}/sessions/{id}` | App sessions, newest first, and one session step by step. Desktop and mobile only |
| `{app}/layout` | The caller's layout (above) |
| `sql` | `GET` lists the views an agent can query, `POST` runs one query (see "MCP") |

`{app}` is `website`, `desktop` or `mobile`. The range is `period` (`24h`, `7d`, `30d`, `90d` or
`12mo`; 24h when left out) or `startAt` and `endAt` in milliseconds, with `timezone` (a name such
as `Europe/Berlin`, never an offset; UTC when left out). Every breakdown is also a filter by the
same name, such as `country=DE&version=0.71.0`.

A session's id is its first event's, so it says nothing about the install. No route here returns
an install id, a Umami session id, an address or a city.

### How fast it is

Measured on 2026-12-23 on our production image, on a workstation, at the caps in "The fence" with
nothing else reading, against a restore of that day's backup. Each figure is a read the cache did
not have:

| View | `summary` | `properties` |
|---|---|---|
| Website, 24h to 12mo | 0.02 to 0.30 s | under 0.03 s |
| Mobile, 24h to 12mo | under 0.08 s | under 0.09 s |
| Desktop, 24h | under 0.04 s | 0.02 to 0.22 s |
| Desktop, 7d | 0.10 to 0.22 s | 0.11 to 0.21 s |
| Desktop, 30d | 0.38 to 0.85 s | 0.30 to 0.57 s |
| Desktop, 90d | 0.67 to 0.70 s | 0.89 to 1.07 s |
| Desktop, 12mo | 0.82 to 0.85 s | 1.38 to 1.79 s |

The Desktop page over 30 days, with all six of its requests sharing half a CPU, had its headline
numbers in 1.3 s and its last panel in 1.5 s. From the cache an answer takes a few hundredths of a
second. A page loads about 171 KB of JavaScript, gzipped, and the sign-in page 156 KB.

The table is release 8.0.0's, before the launch index, the reading of each period on its own, and the
read-ahead setting below. What keeps the dashboard quick now:

- **Two small indexes.** Migration `28_add_insights_index` indexes the dozen event properties the
  dashboard reads out of about a hundred; it built in under a second and takes 23 MB. Migration
  `29_add_launch_index` holds the launches alone, which are few, so that each person's newest is not
  looked for among everything else they did.
- **Each period's event properties are read on their own** (`joinPropertiesSQL`). With an `or` between a
  range and the one it is compared with, Postgres does not use the dates in the first index, and reads
  all the app ever sent.
- **No filter decides how events are joined to their properties** (`guarded` in `getScope`). Postgres
  often expects a filter to leave a single person or launch, and would then read the properties again
  for every one there really is. The price is that a rare filter is no quicker than a common one.
- **Two Postgres settings:** its JIT is off, and reading ahead is left to the kernel (see "The
  fence").

**A workstation cannot show that a query is slow on the box.** The table above was measured on one,
and release 8.0.0 took many seconds over 30 and 90 days on the box all the same. Two things hide it. A
workstation's disk answers in a fraction of the time the volume takes, and a copy just restored has
been vacuumed, so Postgres plans on it as it does not in production. So compare the pages a query
touches (`explain (analyze, buffers)`, hit and read together), not its seconds, and time it on the box:

- **Statements over 2 s are in the database's log**, with their text. "When the heartbeat fails" has
  the command: name `db` in place of `umami tunnel`.
- **`explain (analyze, buffers)` on the box** says where the time goes. As `analytics`, with
  `scripts/lib.sh` sourced, in a session that cannot write:
  `compose_jobs -e 'PGOPTIONS=-c default_transaction_read_only=on' jobs psql -X -At -c "set track_io_timing=on" -c "explain (analyze, buffers) <query>"`.
  The first `-c` splits the disk from the rest. Every `-c` shares one session, so any other setting
  can be tried the same way, for that run alone. Try a rare filter value too: its plan can differ
  from a common one's.
- **`verify-release.mjs` times the dashboard after every release** over 30 days, and the desktop's two
  heaviest reads over 90 as well.

A table of hourly totals is left out on purpose. It is the step after these, for a query whose plan is
already as good as it gets.

## Regions

Each app's page has a Regions list (the state or province) beside its Countries. Pick a country and
it lists that country's. No page shows a city, and none is recorded any more: on a user base this
size a city's row sits close to naming a person.

- **Region comes from Cloudflare's `cf-region-code`**, which the `kangentic.com` zone sends only
  with its "Add visitor location headers" Managed Transform, turned on 2026-12-08 (see "First
  stand-up"). Umami reads the location from Cloudflare's headers whenever `cf-ipcountry` is there
  and never falls back to its own GeoLite2 database, so before that date every live session has a
  country and no region. Nothing backfills it. With the transform off, the lists go empty again.
- **On the apps, an install's region fills on its next event.** A session keeps what it was first
  seen with (see "How "Users" counts"), and an install keeps one session for as long as it runs, so
  an install first seen before 2026-12-08 would never get a region. `SESSION_FILL_REGION`, our
  patch on `createSession`, writes the first region a later event brings from the session's own
  country and then keeps it. The region is the session's, so once it fills it shows in every range,
  earlier ones included. kangentic.com's visitors fill the same way when they come back on the same
  address and browser.
- **City is not stored.** The transform sends `cf-ipcity` as well, and our build of Umami reads a
  city from neither Cloudflare nor GeoLite2 (`src/lib/detect.ts`). The column stays, empty for new
  sessions. Sessions first seen before that release keep theirs until someone clears them (see
  "Clearing stored cities").
- **The Aptabase history has no region.** The imported desktop rows carry a country only.

## How "Users" counts

Umami's user is its session, and "Users" is the number of distinct ones. Stock Umami 3.5.1 derives
a session as `uuid(app, IP, User-Agent, salt, distinct id)`, and its salt rotates every UTC month,
so one install counted once per network, per app version (the desktop's User-Agent carries its
Chrome version) and per month, and month-over-month retention read zero. Two server settings in
`compose.yml` take that to one user per install:

- **A fixed salt** (owner decision (c) of task #26): `SALT_ROTATION` is a fixed value, so the
  month no longer splits anyone. `jobs.test.mjs` sends one install's events 40 days apart and
  asserts one session. Never change the value: a new one splits everyone once. kangentic.com and
  mobile visitors lose the monthly reset too, which is why the id swap below covers every session
  whose id Umami derived, not only installs.
- **A session per install** (`SESSION_FROM_DISTINCT_ID`, our patch in
  `src/lib/collection-session.ts`, umami-software/umami#4860): an event that
  carries a distinct id gets its session from `uuid(app, salt, distinct id)` alone, so an
  install stays one user when its address or User-Agent changes. Umami 3.0 to 3.2 keyed an
  identified session on the id alone too, until 3.3's change for #3752 put the address and
  User-Agent back. `jobs.test.mjs` moves one install across two addresses and a Chrome version
  and asserts one session. Without it, live 0.70.0 desktop traffic ran 43 sessions from 31
  installs in the week to 2026-12-06 (about 1.4 per install, none of the extra sessions in
  another city), and phones split between Wi-Fi and cellular.

What a session per install changes:

- **The switch counts every install once more.** An install's first event after the release that
  turned it on starts its new, id-keyed session, so any range that spans the switch counts each
  active install once more, and sessions recorded before it stay split as they were. A range
  that starts after the switch reads one user per install.
- **A session keeps what it was first seen with.** Country, region, OS, browser, device,
  screen and language are the session's, written once when it starts (`createSession`, on
  conflict do nothing). So an install's country and region are where it was first seen after the
  switch, not where it is now. (OS versions and chips come from its newest launch instead.) This is
  the trade-off #3752 raised, and why it is behind a flag. The one exception is a missing
  region: `SESSION_FILL_REGION`, our patch on `createSession`, lets a session recorded with none
  take the first one a later event brings from its own country (see "Regions").
- **A visit is still per client.** Only the session drops the address and User-Agent. A visit
  is still keyed on them and the clock hour, as on the stock image, so
  two clients sending one id are one user with two visits (and two replays). An install that
  changes address mid-hour, such as a phone moving between Wi-Fi and cellular, starts a second
  visit in that hour. Only the website's page shows visits, and the site sends no id. The apps' pages
  count sessions of their own (see "What the numbers mean"). Neither app sends
  Umami's cache token (`x-umami-cache`), and sending it would not stop the split for long. The
  token carries a visit across a move for at most 30 minutes from the visit's start, because its
  `iat` is that start and is never refreshed; after that the visit is derived from the address
  and hour again. It would also carry a visit past the clock hour the desktop's hourly page view
  marks. From 2.0.0 until the release that fixed it, the visit was keyed on the install id too,
  which folded those moves into one visit; the CHANGELOG records that window.
- **kangentic.com is unchanged.** The site sends no distinct id, so its visitors are still keyed
  on address and User-Agent.
- **The 13-month id swap still works.** The ids are still version 5 UUIDs that Umami derived. An
  install now keeps one session for as long as it runs, so its session nearly always straddles the
  swap's cutoff and is split there, which the swap was built for and `jobs.test.mjs` covers.
- **The desktop User-Agent fix is no longer needed for counting.** The app fills its
  Chrome-shaped User-Agent's version from `process.versions.chrome` (kangentic,
  `src/main/analytics/analytics.ts`), which used to mint a new user at every Electron upgrade. An
  identified event's session no longer reads the User-Agent. Still, never send a fixed `ip` in
  the payload: Umami would then geolocate that address instead of reading Cloudflare's country.
- **Turning it off, or rolling back to `kangentic-v1.0.0`** (the stock image), keys sessions on
  address and User-Agent again from that moment: every install splits once more. Turning it off
  means removing the line from `compose.yml`: like Umami's other flags, any value turns it on,
  `"0"` and `"false"` included.

What still reads above the number of installs:

- **The imported Aptabase history** (task #28) adds users no install id can fold. The import sent
  every Aptabase session that carried no `clientId` as its own anonymous user: 332 of them in the
  week to 2026-12-06 alone, all on releases before 0.70, the newest at 2026-12-06 15:20 UTC. Live
  clients have sent an install id on every event since. Each counts as one user in any range that
  reaches back into the import, so a range is clear of them once its start passes that time. The
  dashboard says so on any range or comparison that is not (see "The imported history").

For exact installs, count `distinct_id` over the read-only role (see "Read-only SQL").

## The 13-month id swap

`analytics-rekey.timer` runs `scripts/rekey.sh` on the 2nd of each month at 04:00 UTC. Every event
older than the first of the month 13 months ago that belongs to a linkable session moves to a
brand new session with a random id and no distinct id; each old visit gets a new random visit id.
A session is linkable when it carries an install id (as Umami's distinct id, or linked to one) or
when Umami derived its id from the visitor (a version 5 UUID, the same every month under the
fixed salt). One new session per old session and one new visit per old visit, so users,
sessions, views and events per app and day read exactly the same afterwards: the transaction
recounts every day before the cutoff and refuses to commit if one number moved. What goes is the
link from those rows to an install or a visitor. Nothing records which old id became which new
one. The new ids are random (version 4), and the swap leaves random ids alone, so a second run
is a no-op. A session that straddles the cutoff is split at it.

```
sudo -iu analytics /opt/analytics/src/kangentic/scripts/rekey.sh --dry-run    # counts, then roll back
sudo -iu analytics /opt/analytics/src/kangentic/scripts/rekey.sh              # what the timer runs
sudo -iu analytics /opt/analytics/src/kangentic/scripts/rekey.sh --cutoff 2025-11-01T00:00:00Z --dry-run
```

A failure raises no alarm: it would ping the backup's healthchecks.io check, but
`ANALYTICS_HEALTHCHECKS_PING_URL` is unset by the owner's choice, so the script skips the ping. A
failed run commits nothing, so the rows it should have moved keep their old ids, and the 13-month
promise slips, until a later run succeeds. Check its last run by hand (see "Checking the timers").

## The Desktop version titles

Desktop releases up to 0.70.0 sent "Kangentic 0.70.0" as their Umami page title. 0.71.0 and later
send the bare version (kangentic #1367). A report by title, which Umami's own `get_website_metrics`
tool can still make, would hold both shapes, and one release two rows. The dashboard reads the version
from the path, which was always bare, so its pages do not need this.
`scripts/strip-version-prefix.sh` rewrites the old shape into the new one, scoped to the Desktop
website id and to a prefix followed by a digit, so no other app's title can be caught by it.

**It runs nightly, not once.** An install still on an older release keeps sending the old shape
until it updates, and a restored dump brings the old shape back. A title that is already bare does
not match, so a run with nothing to do changes nothing and costs one statement.

**It has no timer of its own**, and hangs off the end of `scripts/backup.sh` instead. A new unit
under `systemd/` is not free here: `deploy/install-box.sh` writes `/etc/sudoers.d/analytics` with
one exact command line per unit file, so a unit this stack has not seen would make the next
`deploy.sh` fail on its `sudo install`. Hanging off the backup needs no new sudo line, and gets a
fresh dump taken and uploaded immediately before each write. Giving it its own timer later means
merging the unit, running `deploy/install-box.sh` from a workstation, and only then releasing.

```
sudo -iu analytics /opt/analytics/src/kangentic/scripts/strip-version-prefix.sh --dry-run  # count, then roll back
sudo -iu analytics /opt/analytics/src/kangentic/scripts/strip-version-prefix.sh            # what the backup runs
```

A failure fails that night's backup run and is reported as the step it died in, with the dump
already safe. Nothing is committed by a failed run.

**The first run is the big one**, since it carries every Desktop row recorded before 0.71.0; every
run after it touches only what installs still on an older release have sent since. It is one
transaction, and it rewrites rows rather than reading them, so Umami keeps collecting (a new event
is an insert) and the dashboard keeps reading. Worth running by hand once after the release that adds
it, both to see the count and to leave the first nightly with nothing to do.

## Clearing stored cities

Our build of Umami stores no city, but sessions first seen before that release still hold one.
`scripts/clear-city.sh` clears them all and leaves the country and region. **It cannot be undone,
so it runs by hand, once, after the owner has seen the count and said yes.** No timer calls it, and
a test fails if one starts to.

```
sudo -iu analytics /opt/analytics/src/kangentic/scripts/clear-city.sh --dry-run  # count, change nothing
sudo -iu analytics /opt/analytics/src/kangentic/scripts/clear-city.sh            # clear them
```

Dumps taken before the run still hold the cities, and age out within 28 days. Restoring one brings
them back, so run it again after such a restore.

## Deleting one install

A user quotes the install id from the desktop app's Settings > Privacy tab (32 hex characters).
Handled within 30 days:

```
sudo -iu analytics /opt/analytics/src/kangentic/scripts/delete-install.sh --dry-run <install id>   # what would go
sudo -iu analytics /opt/analytics/src/kangentic/scripts/delete-install.sh <install id>
```

It deletes every session carrying the id (as the distinct id, a session link, or identify data)
and everything on them: events, event data, identify data, links, errors, heatmaps, replays,
revenue. An error issue holds the text of its first error, so one left with no error goes too, and
one that other installs share takes the text of the first error left. Rows older than 13 months were
already moved to random ids and cannot be found by it, which is the point of the swap. Backups age
out within 28 days.

## Read-only SQL

For an operator on the box, and what the dashboard and the MCP tools do not answer (an agent has a login of
its own, see "MCP"). The role `umami_reader` holds `SELECT` only,
every transaction it opens is read-only, statements time out after 60 s, and it cannot read
the `user`, `api_key` or two-factor tables.

```
ssh relay-prod
sudo -iu analytics docker compose --env-file /opt/analytics/.env -f /opt/analytics/src/kangentic/compose.yml \
  --profile jobs run --rm -e PGUSER=umami_reader -e PGPASSWORD=<reader password> jobs psql
```

## MCP

Umami's own MCP endpoint (`/mcp`, `MCP_ENABLED=1`) takes API keys only. The key belongs to the
view-only `mcp` user in the team that owns the three apps, so it reads every app and changes
nothing.

**Connecting Claude Code.** `.mcp.json` at the root of this repository names the server, so every
session here has the tools, whichever account it runs under. This repository is public, so the
file holds no key: it reads one from the variable `KANGENTIC_ANALYTICS_MCP_KEY`. Set that once per
machine, from a file holding the key (`/opt/analytics/secrets/mcp-api-key` on the box), then start
Claude Code again, and Kangentic if it starts it:

```
# Windows, in PowerShell
[Environment]::SetEnvironmentVariable('KANGENTIC_ANALYTICS_MCP_KEY', (Get-Content <key file> -Raw).Trim(), 'User')
# macOS or Linux, in the shell's profile
export KANGENTIC_ANALYTICS_MCP_KEY="$(cat <key file>)"
```

`claude mcp get kangentic-analytics` says whether it connects. Another project gets the same tools
from a copy of `.mcp.json`, plus `enabledMcpjsonServers` from `.claude/settings.json`, which saves
each new worktree from asking about the server first.

Beside Umami's own tools it has ours, which read the routes the dashboard reads, so an agent and
the page give the same number. The server tells an agent to try them first. Umami's `get_goals` still
reports the nine goals its boards showed, which are left in production's database. No page makes
new ones.

| Tool | For |
|---|---|
| `get_dashboard_summary` | The headline numbers, compared with the period before, and the top rows of every breakdown |
| `get_dashboard_properties` | Agents, models, features, onboarding, updates and errors, and mobile's and the website's own |
| `get_dashboard_breakdown` | One breakdown in full, searched and paged |
| `get_dashboard_growth` | New and returning installs, and retention |
| `get_dashboard_live` | Who is here now |
| `get_dashboard_sessions`, `get_dashboard_session` | App sessions, and one of them step by step |
| `describe_sql_views`, `run_sql` | A question of the agent's own, in SQL |

### SQL for agents

`run_sql` runs one `select` under a database login of its own, `umami_agent`
(`sql/agent-role.sql`), which `deploy.sh` sets up when `ANALYTICS_AGENT_PASSWORD` is set. Without
it the tool answers that SQL is not set up.

- **It sees four views and nothing else:** `desktop_events`, `mobile_events`, `website_events` and
  `users`. They leave out install, session and visit ids, cities, click ids, query strings, error
  text and every account table. An event property shows only when its key is on its app's list in
  `sql/agent-role.sql`, so one an app starts sending stays hidden until someone adds it there.
- **`user_key` and `install_key` stand in for the ids.** They count people and join the views
  within one query, and are different in the next, so nobody can be followed from one to another.
- **It can only read.** The login has no function that writes to the disk or takes a lock, on top
  of having no table to write to.
- **A query is held to** 10 seconds, 500 rows, 8,000 characters a row and 256 MB of temporary
  files, one at a time, in a read-only transaction that is always rolled back. `sql/agent-role.sql`
  holds what the login may read, `src/lib/insights/agent-sql.ts` how much of the server a query
  may take, and `jobs.test.mjs` tries both against a real server.
- **It needs a key that can see all three apps.**

The views sit on Umami's tables, so a migration that alters a column, or a restore, would fail with
them there. `deploy.sh` and `restore.sh` drop them first and put them back once Umami has started
and applied its migrations, and `backup.sh` leaves them out of the dump.

What this does not protect against:

- **Umami's own tools still return ids to the same key.** `get_sessions` and `get_session` give a
  session's id, its install id and any city still stored for it. The SQL views keep ids out of an
  agent's queries, and are no wall against the key's holder, who can read them there.
- **Exact times can still link rows.** A session on the page and an event in SQL carry the same
  timestamp, so someone with both can match them.
- **A query built to use up memory can restart the database**, inside its own fence. Umami
  reconnects, the relay is not touched, and events sent in those seconds are lost.

## What an outsider can reach

The tunnel puts the whole server on the public internet, so anyone can send it anything.

**With no sign-in:** the collector (`/api/send`), session recordings (`/api/record`, which stores
nothing while recording is off, as it is for all three apps), the tracker scripts, the heartbeat,
the pages, which hold no data until someone signs in, and the API's own description. Every route
that reads data answers 401. Umami's share links, tracked links and pixels are gone with its pages,
and a token that a share link gave out earlier is no longer taken.

**What limits them:**

- **Someone who has not signed in may send 64 KB**, and has ten seconds to do it
  (`MAX_PUBLIC_BODY_BYTES` and `PUBLIC_BODY_TIMEOUT` in `src/lib/constants.ts`). A signed-in user
  may send 1 MB, over MCP as well, and who is asking is checked before a body is read. An event is
  far smaller than either. A session recording is not, so turning recording on means raising the
  first.
- **A session recording is refused before it is read** (`src/app/api/record/route.ts`), unless its
  token is one we gave out for a website that records. None of ours does.
- **Events are stored eight at a time** (`src/lib/in-turn.ts`). The rest wait their turn holding
  only their text, and past a thousand of them, or eight million characters, a new one gets a 503.
  Without this, one address inside the rate rule below could run the container out of memory: 600
  events at once, each with fifty properties, stopped our production image on a workstation. With
  it, the same burst is stored whole.
- **An event or a session keeps 50 properties**, the limit Umami documents. Each is a row.
- **There is no proxy** (Umami's `docker/proxy.ts`). With one, Next holds a copy of every upload
  before a route can refuse it, and thirty large ones stopped the server. It served only settings we
  do not use, so `ALLOWED_FRAME_URLS`, `COLLECT_API_ENDPOINT` and the `TRACKER_SCRIPT_*` settings
  now count when the image is built, not when it starts.
- **The API answers on one path.** Umami sent `/teams/<id>/...` on to its pages, and the API with
  them, so `/teams/x/api/send` reached the collector past the rate rule below. Now it leads to the
  dashboard like every old page (`next.config.ts`).
- **There is no `/api/batch`.** Umami's wrote up to 500 events per request. No client of ours uses
  it, so it is gone.
- **An address gets ten failed sign-ins in 15 minutes** (`src/lib/login-limit.ts`), then a 429.
  Checking a password holds up the whole server, so this is about load as much as guessing. It
  counts by address, never by account, so nobody can lock the admin out. The counts are in memory:
  restarting `umami` clears them.
- **No list of values leaves the database whole.** A stranger can send a hundred thousand made-up
  paths, and reading them all would use up the container's memory. The dashboard's queries keep the
  500 busiest (`breakdownSQL` in `src/queries/sql/insights/builder.ts`), and never collect a whole
  visit or session to find its first event (`firstSQL` in `scope.ts`). All three views still answered
  with 100,000 made-up events in them.
- **Headers** keep a browser from framing the pages elsewhere, guessing a file's type, passing on
  the address of a page, or using plain http.

**What they can still do:**

- **Slow it down, from many addresses at once.** The rate rule counts by address. Beyond what the
  queue holds, events are refused, and at worst `umami` restarts inside its own fence. The relay is
  not touched.
- **Send made-up events.** The three app ids are public, in every copy of the apps, and a public
  collector cannot tell a real install from an imitation. A number that jumps for no reason may be
  exactly that.
- **Send errors.** The collector still takes Umami's error events (`type: "error"`), up to a quota
  per app, though no page, route or agent's view reads them now. They stay in `error_event` and
  `error_issue`, for an operator with SQL.
- **Choose the time**, as long as it has passed. An event dated in the future is stored as now.
- **Choose the words.** Event names, page titles, referrers and properties are whatever the sender
  wrote. The pages show them as plain text, and the MCP server tells agents to treat them as data.

**The accounts:** the admin password is long and random. A sign-in has no end date, so a copied
token works until the password changes. Two-factor sign-in is built in but off: turning it on takes
`TWO_FACTOR_ENCRYPTION_KEY` (`openssl rand -hex 32`) on the `umami` service, and then each person's own
setup in Settings.

## The rate rule

One Cloudflare rate-limiting rule, in the `kangentic.com` zone under **Security > Security rules >
Create rule > Rate limiting rules**: **600 requests per 10 seconds per IP to `/api/send`, then
blocked for 10 seconds.**

| Setting | Value |
|---|---|
| Rule name | `Analytics /api/send per IP` |
| Expression | `(http.host eq "analytics.kangentic.com" and http.request.uri.path eq "/api/send")` |
| Counted per | IP |
| Rate | 600 requests per 10 seconds |
| Action | Block, for a duration of 10 seconds |
| State | Active |

It takes the zone's only rate-limiting slot on the Free plan (1 of 1). Any other rate rule on
the zone needs a plan upgrade or a change to this one.

Sized from the real desktop history (339,422 events): per install, 99.9% of 10-second windows hold
at most 13 events; only 33 of 191,512 windows exceed 20; the largest were a 129-event burst and
one install's 435-event `app_error` storm. The app's own worst case is its startup flush, 50
queued events plus a page view. So 40 installs behind one office address, all at their 99.9th
percentile in the same 10 seconds, send about 520, and the rule never fires on real use. It holds
one address to 60 requests a second, which Umami absorbed in the 5x replay (65 a second, p99 under
0.7 s). Desktop sends are not retried, so a block drops events: keep the threshold high.

## When the heartbeat fails

While the repository variable `ANALYTICS_MONITOR_ENABLED` is `true` (it is off for now),
`kangentic-monitor.yml` files "Analytics monitoring check failed" in this repository when
`https://analytics.kangentic.com/api/heartbeat` does not answer. On the box (`ssh relay-prod`):

```
docker ps --filter label=com.docker.compose.project=analytics
sudo -iu analytics docker compose --env-file /opt/analytics/.env -f /opt/analytics/src/kangentic/compose.yml logs --tail 100 umami tunnel
mountpoint /mnt/analytics; df -h /mnt/analytics /
sudo journalctl -k --since -1h | grep -i oom
```

An OOM kill in the kernel log means the fence was too small for something new: restart the
service (`compose up -d umami`), then re-measure. A tunnel that will not connect is a token or a
Cloudflare-side problem; the relay is unaffected either way.

## Testing

From the root of a checkout (Node 22 or later):

```
npm --prefix kangentic run check          # setup.test.mjs, the image tool's, the board tooling's, workflowExposure.test.mjs and insights.test.mjs; no Docker
npm --prefix kangentic run test:compose   # compose.test.mjs: fence invariants
npm --prefix kangentic run test:jobs      # jobs.test.mjs: the jobs against a throwaway stack
```

`kangentic-checks.yml` runs all three (the last two only when `kangentic/` changed), plus
`bash -n` and `shellcheck --severity=warning` over `kangentic/deploy/*.sh` and
`kangentic/scripts/*.sh`; `kangentic-deploy.yml` runs the stack's share again on the commit it
deploys. Its "Umami image" job, which builds our image and checks the pin (see "Our image"),
runs first, and the stack's tests wait for it, so they always run against the image that ships.

`jobs.test.mjs`'s check that an install stays one session across addresses runs only while
`compose.yml` pins our image: the stock image ignores `SESSION_FROM_DISTINCT_ID`. On a branch
whose image CI has not built yet, it reports itself skipped. Its check that a session takes a
missing region from a later event (`SESSION_FILL_REGION`) runs only while `compose.yml` pins the
image built from this checkout's own Umami source (`tooling/umami-image.mjs expected`), since an
older image of ours predates that patch; until the pin moves, it reports itself skipped too. So do
its checks that the dashboard answers under every filter with the right numbers, and that an agent
can run SQL through the MCP endpoint. What the agents' login may read is
checked without the image: that every view answers, that no id or hidden property gets out, and
that it can write nothing, read no table and lift none of its own limits.

`setup.test.mjs` needs no Docker: it reads the command line of `scripts/setup.mjs` only. Neither does
`insights.test.mjs`: it holds the app ids in `src/lib/insights/apps.ts` to the ones `setup.mjs`
creates, and `verify-release.mjs` to pages and routes the dashboard has, and runs that script against
a small server of its own that answers well and then badly. The dashboard's own tests are vitest
files beside its source.

`workflowExposure.test.mjs` needs no Docker either. It reads the `kangentic-*` workflows,
`deploy/*.sh` and this runbook's secrets and variables table, and holds what a public run log
can show (see "Secrets and variables"): only allowlisted variables, the table's kinds matching
what the workflows read, no command tracing, and no service logs in the deploy's own output, only
in a file on the box that its owner alone can read. It also holds that a deploy refuses to run
without the Storage Box pair before it writes anything to the box.

`jobs.test.mjs` starts a throwaway project (`analytics-test-<pid>`) from `compose.yml` plus
`test/compose.test.yml`, which publishes Umami on loopback and holds idle connections open for
the test only. It also covers `setup.mjs` against a real server: the apps at their ids, a second run
that changes nothing, a renamed app put back, and the `mcp` key reading and never writing. On Docker
Desktop,
Postgres cannot use a Windows bind mount and the VM's `/var/tmp` is tmpfs (charged to the
container's memory), so give it a directory on the VM's disk:

```
docker run --rm -v /var/lib:/host alpine:3 sh -c "mkdir -p /host/analytics-test/postgres /host/analytics-test/backups && chmod 777 /host/analytics-test/backups"
ANALYTICS_TEST_DATA_DIR=/var/lib/analytics-test npm --prefix kangentic run test:jobs
```

Empty that directory between runs; the tests assume a fresh database.

`preview.test.mjs` needs no Docker or ssh. It pins the preview's rules (next section): the box
only read, the sign-in only on loopback and never port 3310, the copy's database image and settings
read from `compose.yml`, when a relaunch reuses a copy, the entry page's sign-in, and the proxy that
answers only localhost and the preview's own pages.

### Previewing on production's data

`tooling/preview.mjs`, which the `/preview` skill drives, runs a checkout's Umami source in dev
mode against a copy of production's database, so a change can be seen on real data before it
ships. From the root of a checkout with `node_modules` installed, and Docker running:

```
node kangentic/tooling/preview.mjs up       # everything; runs until stopped, so start it in the background
node kangentic/tooling/preview.mjs wait     # prints up's progress, returns once it is ready or has failed
node kangentic/tooling/preview.mjs stop     # ends the dev server, removes this checkout's container and the copy
```

`up` starts the dev server while the copy loads, and prints
`ready at http://localhost:7350/_preview`. That address signs the browser in as the copy's admin and
opens the desktop dashboard. A first launch took about 18 seconds (task #9). Run again while this checkout's copy of the newest dump is still up, it reuses the copy
instead of pulling it again, and took about 11. Each launch clears `.next/dev`: a Turbopack cache
left there once made every page reload itself in a loop. While the copy loads, `up` compiles the
pages and the API routes they call first.

The copy is read from the box over `ssh relay-prod` (`ANALYTICS_SSH_TARGET` overrides it) with
three commands as `analytics`: `ls`, `sha256sum` and `cat` on `/mnt/analytics/backups`. The dump
streams straight into the container, is checked against the box's SHA-256, restored and deleted,
so it is never written to the workstation's disk. The copy runs compose.yml's pinned Postgres with
its settings, the agents' SQL login and its views, and every literal setting of the umami service,
with its own database password, `APP_SECRET` and admin password (`preview-local-admin`), none of them
production's. The proxy answers only `localhost`, `127.0.0.1` and `[::1]` on its own port, and refuses a
request whose `Origin` is any other site, so a page on another site can reach the copy neither
through a name it points at this machine nor by calling `localhost` directly. Umami's API answers
any origin, and the copy's password is in this repository. `--port` and `--db-port` move it off
7350 and 7349; Next 16 runs one dev server per checkout. The copy is production as of the dump,
about 03:17 UTC each night, and holds nothing after it.
