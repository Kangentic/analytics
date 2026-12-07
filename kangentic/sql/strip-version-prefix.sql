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

-- psql does not substitute a variable inside a dollar-quoted block, so the id is carried in a
-- temp table the verify below can read.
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

DO $verify$
DECLARE
  remaining bigint;
BEGIN
  SELECT count(*) INTO remaining
  FROM website_event
  WHERE website_id = (SELECT website_id FROM strip_target)
    AND page_title ~ '^Kangentic [0-9]';
  IF remaining > 0 THEN
    RAISE EXCEPTION 'strip verify: % desktop titles still carry the prefix', remaining;
  END IF;
END
$verify$;

SELECT row_count AS "titles stripped" FROM strip_count;

\if :dry_run
\echo 'dry run: rolling back'
ROLLBACK;
\else
COMMIT;
\endif
