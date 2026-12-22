-- The dashboard reads a dozen event properties out of about a hundred. Without this it has to read
-- all of event_data for each view, which is larger than the memory the database is given.
-- src/queries/sql/insights/scope.test.ts fails when a dashboard property is missing from the list.
CREATE INDEX "event_data_insights_idx" ON "event_data" ("website_id", "created_at")
  INCLUDE ("website_event_id", "data_key", "string_value", "number_value")
  WHERE "data_key" IN (
    'agent', 'category', 'feature', 'kind', 'lastRunUptimeSeconds', 'model', 'os', 'placement',
    'relay', 'result', 'source', 'step'
  );
