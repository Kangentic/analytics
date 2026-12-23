#!/usr/bin/env bash
# Rewrites "Kangentic 0.70.0" to "0.70.0" in the Desktop app's Umami page titles, so a report by
# title has one row per version. The dashboard reads the version from the path and does not need it.
# Called by backup.sh as its last step, once the night's
# dump is written and uploaded. By hand, as the analytics user (sudo -iu analytics from the box's
# admin login):
#
#   strip-version-prefix.sh --dry-run        print the count, change nothing
#   strip-version-prefix.sh                  do it
#
# The SQL is kangentic/sql/strip-version-prefix.sql; its header says what matches and why this
# runs nightly rather than once. Rerunnable: a title that is already bare does not match.
#
# It raises no alarm of its own. Run from backup.sh, a failure fails that run and is reported
# with the backup's own healthchecks.io check (unset for now, kangentic/README.md, "First
# stand-up", step 8), naming this step.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$script_dir/lib.sh"

# The Desktop app on our Umami server, DESKTOP_WEBSITE_ID in kangentic/scripts/setup.mjs and
# UMAMI_DESKTOP_WEBSITE_ID in the desktop app. kangentic/test/setup.test.mjs fails if the two
# here and there ever drift apart.
desktop_website_id=7c1d6b0e-3f5a-4e2b-9a61-2d8c4f0b9e37

dry_run=false
if [ "${1:-}" = --dry-run ]; then
  dry_run=true
  shift
fi
if [ "$#" -ne 0 ]; then
  echo "usage: strip-version-prefix.sh [--dry-run]" >&2
  exit 2
fi

log "stripping the version prefix from Desktop page titles (dry_run=$dry_run)"
compose_jobs jobs psql -X -v ON_ERROR_STOP=1 -v dry_run="$dry_run" -v website_id="$desktop_website_id" -f /sql/strip-version-prefix.sql
