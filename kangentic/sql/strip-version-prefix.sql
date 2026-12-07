-- Strips the "Kangentic " the desktop app once put in front of its version, so the Versions
-- panel reads one bare version per row. Run through kangentic/scripts/strip-version-prefix.sh,
-- and by kangentic/scripts/backup.sh as its last step:
--
--   psql -v ON_ERROR_STOP=1 -v website_id=<desktop website id> -v dry_run=false \
--     -f /sql/strip-version-prefix.sql
--
-- Desktop releases up to 0.70.0 sent "Kangentic 0.70.0" as the Umami page title. 0.71.0 and
-- later send the bare version (kangentic #1367). The Versions panel reads the title, so the two
-- shapes sit in the list as two rows for what is really one release each. This rewrites the old
-- shape into the new one.
--
-- It runs nightly rather than once, because an install still on an older release keeps sending
-- the old shape until it updates, and a restored dump brings the old shape back. Rerunnable by
-- design: a title that is already bare no longer matches, so a second run changes nothing.
--
-- Narrow on purpose. It is scoped to one website id, and to a prefix followed by a digit, so no
-- other app's title and nothing the desktop app never sent can be caught by it. url_path has
-- always been the bare version ("/0.70.0") and is not touched: it is what the panel could read
-- instead, at the cost of a leading slash on every row.
--
-- It writes no id of any kind, so the identity guard does not apply.
--
-- dry_run=true prints the count and rolls back.
\set ON_ERROR_STOP on

BEGIN;

-- One run at a time: the nightly backup calls this, and an operator may run it by hand.
SELECT pg_advisory_xact_lock(hashtext('analytics-strip-version-prefix'));

-- The id, named once so the UPDATE below reads it rather than repeating the variable.
CREATE TEMP TABLE strip_target ON COMMIT DROP AS
SELECT :'website_id'::uuid AS website_id;

CREATE TEMP TABLE strip_count (row_count bigint) ON COMMIT DROP;

WITH stripped AS (
  UPDATE website_event
  SET page_title = regexp_replace(page_title, '^Kangentic ', '')
  WHERE website_id = (SELECT website_id FROM strip_target)
    AND page_title ~ '^Kangentic [0-9]'
  RETURNING 1
) INSERT INTO strip_count SELECT count(*) FROM stripped;

-- There is deliberately no verify pass here, unlike rekey-aged-installs.sql.
--
-- The swap needs one because it remaps ids across tables and its counts must survive. This does
-- one UPDATE whose SET is the exact inverse of its WHERE: every row it matched starts with a
-- digit afterwards, so it cannot match again. A row carrying the prefix twice would not be
-- matched in the first place, because the WHERE requires a digit straight after one prefix.
-- Within this statement's snapshot there is nothing left for a verify to find.
--
-- A whole-app verify is worse than useless: it is unsatisfiable while the app is live. The
-- transaction is READ COMMITTED, so a later statement takes a fresh snapshot and sees rows
-- committed since the UPDATE. An install still on an older release sending one event in that
-- window would fail the run over a row this run never claimed to touch, and the run makes that
-- window itself by rewriting a large table. Measured on production 2026-12-07: the first dry run
-- aborted with "1 desktop titles still carry the prefix" while 65 installs were still on 0.70.0.
-- Because the strip hangs off backup.sh, that abort also failed the night's backup unit.

SELECT row_count AS "titles stripped" FROM strip_count;

\if :dry_run
\echo 'dry run: rolling back'
ROLLBACK;
\else
COMMIT;
\endif
