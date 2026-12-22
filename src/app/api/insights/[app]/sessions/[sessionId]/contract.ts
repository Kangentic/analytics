import { defineOperation } from '@/openapi/operation';
import {
  badRequestResponse,
  forbiddenResponse,
  jsonResponse,
  notFoundResponse,
  unauthorizedResponse,
} from '@/openapi/schemas';
import { insightsSessionPathSchema, insightsSessionTimelineSchema } from '../../../schemas';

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
    },
    responses: {
      '200': jsonResponse(insightsSessionTimelineSchema, 'The session and its events.'),
      '400': badRequestResponse,
      '401': unauthorizedResponse,
      '403': forbiddenResponse,
      '404': notFoundResponse,
    },
  },
});

export const operations = [operation] as const;
