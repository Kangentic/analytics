-- The dashboard looks up each person's newest launch, and counts launches. Without this it finds them
-- by walking back through everything else those people did, one scattered page of the table at a time.
-- Launches are few, so all of them fit in a small index. It serves only a query that names the event
-- in its text (src/queries/sql/insights/scope.test.ts).
CREATE INDEX "website_event_launch_idx" ON "website_event" ("website_id", "session_id", "created_at")
  INCLUDE ("event_id", "event_type")
  WHERE "event_name" = 'app_launch';
