import { defineOperation } from '@/openapi/operation';
import { jsonResponse } from '@/openapi/schemas';
import { insightsErrors } from '../../errors';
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
      ...insightsErrors,
    },
  },
});

export const operations = [operation] as const;
