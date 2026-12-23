export interface AllowlistEntry {
  /** Operation key, e.g. "POST /api/auth/login" */
  key: string;
  /** Why this operation cannot be exercised by the harness. */
  reason: string;
  /** Only applies when running against this backend (UMAMI_TEST_DB); omit for both. */
  db?: 'postgres' | 'clickhouse';
}

/**
 * Operations that are intentionally not covered. Keep this list short and every
 * entry justified — the reporter warns when an allowlisted operation is
 * actually called, so entries can be removed once they gain a test.
 */
export const allowlist: AllowlistEntry[] = [
  ...[
    'GET /api/insights/{app}/breakdown',
    'GET /api/insights/{app}/growth',
    'DELETE /api/insights/{app}/layout',
    'GET /api/insights/{app}/layout',
    'PUT /api/insights/{app}/layout',
    'GET /api/insights/{app}/live',
    'GET /api/insights/{app}/properties',
    'GET /api/insights/{app}/sessions',
    'GET /api/insights/{app}/sessions/{sessionId}',
    'GET /api/insights/{app}/summary',
    'GET /api/insights/sql',
    'POST /api/insights/sql',
  ].map(key => ({
    key,
    reason:
      'Reads only our three apps, at the ids setup.mjs gives them, and the seed has websites of its own. kangentic/test/jobs.test.mjs and the vitest files beside the routes test it.',
  })),
  {
    key: 'DELETE /api/websites/{websiteId}/sessions/{sessionId}',
    reason: 'Session deletion needs relational storage; sessions.spec.ts skips it on ClickHouse.',
    db: 'clickhouse',
  },
];
