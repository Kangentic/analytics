import { defineOperation } from '@/openapi/operation';
import {
  badRequestResponse,
  forbiddenResponse,
  jsonResponse,
  notFoundResponse,
  unauthorizedResponse,
} from '@/openapi/schemas';
import {
  insightsAppPathSchema,
  insightsSessionsQuerySchema,
  insightsSessionsSchema,
} from '../../schemas';

const operation = defineOperation({
  method: 'get',
  path: '/api/insights/{app}/sessions',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'getInsightsSessions',
    summary: 'List app sessions',
    description:
      'Newest first. On the desktop a session is one run of the app, from its launch to the next. On mobile it is a stretch of use without a 30 minute break. No row names the install it came from. Desktop and mobile only.',
    tags: ['Insights'],
    requestParams: {
      path: insightsAppPathSchema,
      query: insightsSessionsQuerySchema,
    },
    responses: {
      '200': jsonResponse(insightsSessionsSchema, 'One page of sessions.'),
      '400': badRequestResponse,
      '401': unauthorizedResponse,
      '403': forbiddenResponse,
      '404': notFoundResponse,
    },
  },
});

export const operations = [operation] as const;
