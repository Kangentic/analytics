#!/usr/bin/env bash
# Clears every city still stored from before our build of Umami stopped recording one
# (kangentic/README.md, "Clearing stored cities"). Country and region stay. By hand only, as the
# analytics user (sudo -iu analytics from the box's admin login), once the owner has seen the
# count and said yes: nothing puts a cleared city back but a restore.
#
#   clear-city.sh --dry-run        print how many sessions hold a city, change nothing
#   clear-city.sh                  clear them
#
# The SQL is kangentic/sql/clear-city.sql. Rerunnable: a second run finds nothing to clear.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$script_dir/lib.sh"

dry_run=false
if [ "${1:-}" = --dry-run ]; then
  dry_run=true
  shift
fi
if [ "$#" -ne 0 ]; then
  echo "usage: clear-city.sh [--dry-run]" >&2
  exit 2
fi

log "clearing stored cities (dry_run=$dry_run)"
compose_jobs jobs psql -X -v ON_ERROR_STOP=1 -v dry_run="$dry_run" -f /sql/clear-city.sql
