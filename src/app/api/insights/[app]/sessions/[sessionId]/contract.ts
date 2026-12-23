import { defineOperation } from '@/openapi/operation';
import { jsonResponse } from '@/openapi/schemas';
import { insightsErrors } from '../../../errors';
import {
  insightsEmptyQuerySchema,
  insightsSessionPathSchema,
  insightsSessionTimelineSchema,
} from '../../../schemas';

const operation = defineOperation({
  method: 'get',
  path: '/api/insights/{app}/sessions/{sessionId}',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'getInsightsSession',
    summary: 'Get one app session, event by event',
    description:
      'What happened in the session, in order. Error messages and paths are left out. Desktop and mobile only.',
    tags: ['Insights'],
    requestParams: {
      path: insightsSessionPathSchema,
      query: insightsEmptyQuerySchema,
    },
    responses: {
      '200': jsonResponse(insightsSessionTimelineSchema, 'The session and its events.'),
      ...insightsErrors,
    },
  },
});

export const operations = [operation] as const;
