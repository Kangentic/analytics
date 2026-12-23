-- Clears the city of every session that still has one. Run through kangentic/scripts/clear-city.sh,
-- by hand and never on a timer:
--
--   psql -v ON_ERROR_STOP=1 -v dry_run=true -f /sql/clear-city.sql
--
-- Our build of Umami stores no city (src/lib/detect.ts), so only sessions first seen before that
-- have one. session is the only table that holds it. The column itself stays: it is Umami's, its
-- queries name it, and the identity guard pins the table's columns.
--
-- dry_run=true only counts, and takes no lock.
\set ON_ERROR_STOP on

\if :dry_run
SELECT count(*) AS "sessions with a city" FROM session WHERE city <> '';
\echo 'dry run: nothing changed'
\else
BEGIN;

SELECT pg_advisory_xact_lock(hashtext('analytics-clear-city'));

WITH cleared AS (
  UPDATE session SET city = NULL WHERE city <> '' RETURNING 1
) SELECT count(*) AS "cities cleared" FROM cleared;

COMMIT;
\endif
