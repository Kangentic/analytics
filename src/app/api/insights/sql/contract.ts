import { defineOperation } from '@/openapi/operation';
import {
  badRequestResponse,
  forbiddenResponse,
  jsonResponse,
  serviceUnavailableResponse,
  unauthorizedResponse,
} from '@/openapi/schemas';
import {
  insightsEmptyQuerySchema,
  insightsSqlBodySchema,
  insightsSqlSchema,
  insightsSqlViewsSchema,
} from '../schemas';

const errors = {
  '400': badRequestResponse,
  '401': unauthorizedResponse,
  '403': forbiddenResponse,
  '503': serviceUnavailableResponse,
};

const describe = defineOperation({
  method: 'get',
  path: '/api/insights/sql',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'describeInsightsSqlViews',
    summary: 'List the views SQL can read',
    description:
      'Every view and column a query can use, with what each one means. Install and session ids are not among them: keys stand in for people, and change with every query.',
    tags: ['Insights'],
    requestParams: { query: insightsEmptyQuerySchema },
    responses: { '200': jsonResponse(insightsSqlViewsSchema, 'The views.'), ...errors },
  },
});

const run = defineOperation({
  method: 'post',
  path: '/api/insights/sql',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'runInsightsSql',
    summary: 'Run a read-only SQL query',
    description:
      'Runs one PostgreSQL select over the described views, for a question the other routes do not answer. It has ten seconds and returns up to 500 rows. Needs an account that can see all three apps.',
    tags: ['Insights'],
    requestBody: {
      required: true,
      content: { 'application/json': { schema: insightsSqlBodySchema } },
    },
    responses: { '200': jsonResponse(insightsSqlSchema, 'The rows.'), ...errors },
  },
});

export const operations = [describe, run] as const;
