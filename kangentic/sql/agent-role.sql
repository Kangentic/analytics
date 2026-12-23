-- The login behind the MCP tool `run_sql` and POST /api/insights/sql, and the views it reads.
-- Applied by kangentic/deploy/deploy.sh on every deploy and by restore.sh, so it is repeatable and
-- picks up a rotated password. The password comes from the environment, never a command line:
--
--   ANALYTICS_AGENT_PASSWORD=<password> psql -v ON_ERROR_STOP=1 -f /sql/agent-role.sql
--
-- What an agent can read is exactly the columns below, named one by one:
--   - No install id, session id, visit id, city, click id, query string or error text, and no
--     account table. The role has no grant outside the schema `agent`.
--   - A property shows only when its key is on its app's list. A new one stays hidden until someone
--     adds it here. `message` (error text), `shell` and `shellArgs` (paths on someone's machine)
--     are left off on purpose.
--   - `user_key` and `install_key` stand in for the ids. Each is hashed with a value the role cannot
--     read and the time its query began, so it holds within one query and means nothing in the next,
--     even to someone who has a real id to try.
--
-- The views read Umami's tables, so they get in the way of anything that changes those: a restore,
-- or a migration that alters a column. deploy.sh and restore.sh therefore drop the schema first and
-- run this file after. backup.sh leaves it out of the dump: there is nothing in it to keep.
\set ON_ERROR_STOP on
\getenv agent_password ANALYTICS_AGENT_PASSWORD
\if :{?agent_password}
\else
DO $missing$ BEGIN RAISE EXCEPTION 'ANALYTICS_AGENT_PASSWORD is not set'; END $missing$;
\endif

SELECT 'CREATE ROLE umami_agent LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'umami_agent') \gexec

BEGIN;

-- The app opens one connection at a time, and a closed one can linger for a moment.
ALTER ROLE umami_agent WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
  CONNECTION LIMIT 2 PASSWORD :'agent_password';
ALTER ROLE umami_agent SET default_transaction_read_only = on;
ALTER ROLE umami_agent SET statement_timeout = '10s';
ALTER ROLE umami_agent SET idle_in_transaction_session_timeout = '15s';
ALTER ROLE umami_agent SET temp_file_limit = '256MB';
ALTER ROLE umami_agent SET search_path = agent;
ALTER ROLE umami_agent SET timezone = 'UTC';

-- PostgreSQL gives these to everyone, so taking them from the role alone does nothing. Umami itself
-- is the superuser and keeps them all. Without set_config, a query cannot lift its own limits. The
-- other functions work even in a read-only transaction: one writes to the disk, and the locks could
-- hold up the monthly id swap or use up a table that every connection shares.
REVOKE TEMPORARY ON DATABASE umami FROM PUBLIC;
DO $revoke$
DECLARE
  taken regprocedure;
BEGIN
  FOR taken IN
    SELECT oid FROM pg_proc
    WHERE pronamespace = 'pg_catalog'::regnamespace
      AND (proname IN ('set_config', 'pg_logical_emit_message') OR proname ~ '^pg_(try_)?advisory_')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', taken);
  END LOOP;
END
$revoke$;

-- Built again from nothing each time: a view cannot be replaced by one that lost a column.
DROP SCHEMA IF EXISTS agent CASCADE;
CREATE SCHEMA agent;

-- What the keys are hashed with. Never granted, and new on every run.
CREATE TABLE agent.salt AS SELECT gen_random_uuid()::text AS value;

-- security_barrier: a condition of the agent's own is never tried on a row these leave out, where
-- a failed cast would quote the hidden value in its error.
CREATE VIEW agent.desktop_events WITH (security_barrier) AS
SELECT
  event.created_at AS at,
  CASE event.event_type WHEN 1 THEN 'page_view' ELSE event.event_name END AS event,
  ltrim(event.url_path, '/') AS version,
  md5(event.session_id::text || (SELECT value || now()::text FROM agent.salt))::uuid AS user_key,
  md5(session.distinct_id || (SELECT value || now()::text FROM agent.salt))::uuid AS install_key,
  session.os,
  session.country,
  session.region,
  (
    SELECT jsonb_object_agg(data.data_key, coalesce(to_jsonb(trim_scale(data.number_value)), to_jsonb(data.string_value)))
    FROM public.event_data data
    WHERE data.website_event_id = event.event_id
      AND data.data_key IN (
        'account_problem', 'activeSessions', 'agent', 'agent.autoResumeSessionsOnRestart',
        'agent.idleTimeoutEnabled', 'agent.idleTimeoutMinutes', 'agent.maxConcurrentSessions',
        'agent.pauseIdleAgentsOnLowMemory', 'animationsEnabled', 'arch', 'autoUpdate', 'boundary',
        'browserAutomation.allowEval', 'browserAutomation.enabled', 'browserAutomation.localhostOnly',
        'caller', 'cause', 'columns', 'components', 'costUsd', 'customColumns', 'cwdExists',
        'deviations', 'dictation.language', 'durationSeconds', 'errno', 'exitCode', 'failed',
        'feature', 'fromVersion', 'inputTokens', 'intentional', 'isTransient', 'kept',
        'knowledgeGraph.acceleration', 'knowledgeGraph.enabled', 'knowledgeGraph.indexingEnabled',
        'knowledgeGraph.localModel', 'lastRunExit', 'lastRunUptime', 'lastRunUptimeSeconds',
        'memory.acceleration', 'memory.embeddingModel', 'memory.semanticEnabled',
        'mobileBridge.relayMode', 'mode', 'model', 'module', 'osName', 'osVersion', 'outputTokens',
        'permissionMode', 'phase', 'platform', 'profile', 'profiles', 'queuedSessions', 'reason',
        'result', 'service', 'shape', 'shellExists', 'source', 'step', 'stopped', 'stoppingEnabled',
        'surface', 'suspendedSessions', 'taskBucket', 'toVersion', 'toolCalls', 'totalSessions',
        'windowLightDismiss', 'worktree'
      )
  ) AS properties
FROM public.website_event event
LEFT JOIN public.session session ON session.session_id = event.session_id
WHERE event.website_id = '7c1d6b0e-3f5a-4e2b-9a61-2d8c4f0b9e37'
  AND event.event_type IN (1, 2);

CREATE VIEW agent.mobile_events WITH (security_barrier) AS
SELECT
  event.created_at AS at,
  CASE event.event_type WHEN 1 THEN 'page_view' ELSE event.event_name END AS event,
  event.tag AS version,
  event.url_path AS screen,
  md5(event.session_id::text || (SELECT value || now()::text FROM agent.salt))::uuid AS user_key,
  md5(session.distinct_id || (SELECT value || now()::text FROM agent.salt))::uuid AS install_key,
  session.os,
  session.device,
  session.country,
  session.region,
  (
    SELECT jsonb_object_agg(data.data_key, coalesce(to_jsonb(trim_scale(data.number_value)), to_jsonb(data.string_value)))
    FROM public.event_data data
    WHERE data.website_event_id = event.event_id
      AND data.data_key IN (
        'appVersion', 'attachments', 'build', 'category', 'dictated', 'kind', 'notifications',
        'osVersion', 'paired', 'relay', 'source'
      )
  ) AS properties
FROM public.website_event event
LEFT JOIN public.session session ON session.session_id = event.session_id
WHERE event.website_id = 'e19c12ef-3990-42d6-b835-98ea37a5fdec'
  AND event.event_type IN (1, 2);

CREATE VIEW agent.website_events WITH (security_barrier) AS
SELECT
  event.created_at AS at,
  CASE event.event_type WHEN 1 THEN 'page_view' ELSE event.event_name END AS event,
  event.url_path AS page,
  nullif(event.referrer_domain, '') AS referrer,
  nullif(event.utm_source, '') AS utm_source,
  nullif(event.utm_medium, '') AS utm_medium,
  nullif(event.utm_campaign, '') AS utm_campaign,
  md5(event.session_id::text || (SELECT value || now()::text FROM agent.salt))::uuid AS user_key,
  md5(event.visit_id::text || (SELECT value || now()::text FROM agent.salt))::uuid AS visit_key,
  session.browser,
  session.os,
  session.device,
  session.country,
  session.region,
  (
    SELECT jsonb_object_agg(data.data_key, coalesce(to_jsonb(trim_scale(data.number_value)), to_jsonb(data.string_value)))
    FROM public.event_data data
    WHERE data.website_event_id = event.event_id
      AND data.data_key IN ('os', 'page', 'placement', 'route', 'scene')
  ) AS properties
FROM public.website_event event
LEFT JOIN public.session session ON session.session_id = event.session_id
WHERE event.website_id = 'dd5df302-eeab-4900-a5c8-740900f9556c'
  AND event.event_type IN (1, 2);

CREATE VIEW agent.users WITH (security_barrier) AS
SELECT
  apps.app,
  md5(session.session_id::text || (SELECT value || now()::text FROM agent.salt))::uuid AS user_key,
  md5(session.distinct_id || (SELECT value || now()::text FROM agent.salt))::uuid AS install_key,
  session.created_at AS first_seen_at,
  session.browser,
  session.os,
  session.device,
  session.country,
  session.region
FROM public.session session
JOIN (VALUES
  ('website', 'dd5df302-eeab-4900-a5c8-740900f9556c'::uuid),
  ('desktop', '7c1d6b0e-3f5a-4e2b-9a61-2d8c4f0b9e37'::uuid),
  ('mobile', 'e19c12ef-3990-42d6-b835-98ea37a5fdec'::uuid)
) AS apps (app, website_id) ON apps.website_id = session.website_id;

-- The tool `describe_sql_views` reads these, so an agent is told what the database really holds.
COMMENT ON VIEW agent.desktop_events IS 'Everything the desktop app reported, one row per event.';
COMMENT ON COLUMN agent.desktop_events.at IS 'When it happened. Always limit it: the table is large and a query has 10 seconds.';
COMMENT ON COLUMN agent.desktop_events.event IS 'page_view is a signal sent about once an hour while the app is open. The others are named events, such as app_launch, session_spawn, session_exit, task_complete, feature_used, app_error.';
COMMENT ON COLUMN agent.desktop_events.version IS 'App version the event came from, such as 0.71.0.';
COMMENT ON COLUMN agent.desktop_events.user_key IS 'Who it was. count(distinct user_key) over page_view rows is Users on the dashboard. Changes with every query.';
COMMENT ON COLUMN agent.desktop_events.install_key IS 'The install, which can own several user_keys. Null in the older history, before installs had an id. Use it for new installs and retention.';
COMMENT ON COLUMN agent.desktop_events.os IS 'Operating system when first seen. For its version, see properties of app_launch.';
COMMENT ON COLUMN agent.desktop_events.country IS 'Two-letter country code when first seen.';
COMMENT ON COLUMN agent.desktop_events.region IS 'State or province, as an ISO 3166-2 code, when first seen.';
COMMENT ON COLUMN agent.desktop_events.properties IS 'What the event said, as JSON. Read one with properties->>''model''. Examples: session_spawn has agent, session_exit has agent, model, durationSeconds, costUsd, inputTokens, outputTokens, toolCalls, app_launch has osName, osVersion, arch. Limit event and at before reading it: each row is a lookup.';

COMMENT ON VIEW agent.mobile_events IS 'Everything the mobile app reported, one row per event.';
COMMENT ON COLUMN agent.mobile_events.at IS 'When it happened.';
COMMENT ON COLUMN agent.mobile_events.event IS 'page_view is a screen being opened. The others are named events, such as app_launch, message_sent, prompt_answered, paired.';
COMMENT ON COLUMN agent.mobile_events.version IS 'App version the event came from.';
COMMENT ON COLUMN agent.mobile_events.screen IS 'The screen it came from.';
COMMENT ON COLUMN agent.mobile_events.user_key IS 'Who it was. count(distinct user_key) over page_view rows is Users on the dashboard. Changes with every query.';
COMMENT ON COLUMN agent.mobile_events.install_key IS 'The install, which can own several user_keys. Use it for new installs and retention.';
COMMENT ON COLUMN agent.mobile_events.os IS 'Operating system when first seen.';
COMMENT ON COLUMN agent.mobile_events.device IS 'mobile or tablet, from the screen size.';
COMMENT ON COLUMN agent.mobile_events.country IS 'Two-letter country code when first seen.';
COMMENT ON COLUMN agent.mobile_events.region IS 'State or province, as an ISO 3166-2 code, when first seen.';
COMMENT ON COLUMN agent.mobile_events.properties IS 'What the event said, as JSON. Examples: app_launch has osVersion, paired, notifications, prompt_answered has kind, attachment_sent has source.';

COMMENT ON VIEW agent.website_events IS 'Page views and tracked clicks on kangentic.com, one row each.';
COMMENT ON COLUMN agent.website_events.at IS 'When it happened.';
COMMENT ON COLUMN agent.website_events.event IS 'page_view, or the name of the button or link, such as download or star-cta.';
COMMENT ON COLUMN agent.website_events.page IS 'Path of the page.';
COMMENT ON COLUMN agent.website_events.referrer IS 'Site the visitor came from, on the page view they arrived with.';
COMMENT ON COLUMN agent.website_events.utm_source IS 'Campaign source from the link they followed.';
COMMENT ON COLUMN agent.website_events.utm_medium IS 'Campaign medium from the link they followed.';
COMMENT ON COLUMN agent.website_events.utm_campaign IS 'Campaign name from the link they followed.';
COMMENT ON COLUMN agent.website_events.user_key IS 'Who it was. count(distinct user_key) over page_view rows is Visitors on the dashboard. Changes with every query.';
COMMENT ON COLUMN agent.website_events.visit_key IS 'One visit by one person. A visit with a single page_view is a bounce.';
COMMENT ON COLUMN agent.website_events.browser IS 'Browser, as it names itself.';
COMMENT ON COLUMN agent.website_events.os IS 'Operating system, as the browser names it.';
COMMENT ON COLUMN agent.website_events.device IS 'desktop, laptop, tablet or mobile.';
COMMENT ON COLUMN agent.website_events.country IS 'Two-letter country code.';
COMMENT ON COLUMN agent.website_events.region IS 'State or province, as an ISO 3166-2 code.';
COMMENT ON COLUMN agent.website_events.properties IS 'What the click said, as JSON. download has os and placement, star-cta has placement.';

COMMENT ON VIEW agent.users IS 'Everyone ever seen, one row per user_key, for all three apps.';
COMMENT ON COLUMN agent.users.app IS 'website, desktop or mobile.';
COMMENT ON COLUMN agent.users.user_key IS 'Matches user_key in the events views, within one query.';
COMMENT ON COLUMN agent.users.install_key IS 'Matches install_key in the events views. Null for the website.';
COMMENT ON COLUMN agent.users.first_seen_at IS 'First event under this user_key. An install is as old as the earliest of its rows.';
COMMENT ON COLUMN agent.users.browser IS 'Browser. Only means something for the website.';
COMMENT ON COLUMN agent.users.os IS 'Operating system when first seen.';
COMMENT ON COLUMN agent.users.device IS 'Kind of device when first seen.';
COMMENT ON COLUMN agent.users.country IS 'Two-letter country code when first seen.';
COMMENT ON COLUMN agent.users.region IS 'State or province, as an ISO 3166-2 code, when first seen.';

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM umami_agent;
GRANT CONNECT ON DATABASE umami TO umami_agent;
GRANT USAGE ON SCHEMA agent TO umami_agent;
GRANT SELECT ON agent.desktop_events, agent.mobile_events, agent.website_events, agent.users TO umami_agent;

COMMIT;
