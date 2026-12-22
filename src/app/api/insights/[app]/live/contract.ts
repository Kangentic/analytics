import { defineOperation } from '@/openapi/operation';
import {
  badRequestResponse,
  forbiddenResponse,
  jsonResponse,
  notFoundResponse,
  unauthorizedResponse,
} from '@/openapi/schemas';
import { insightsAppPathSchema, insightsLiveSchema } from '../../schemas';

const operation = defineOperation({
  method: 'get',
  path: '/api/insights/{app}/live',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'getInsightsLive',
    summary: 'Get who is active now',
    description:
      'People seen in the last few minutes, where they are, and the latest events. The desktop app reports about once an hour, so there it covers the last 60 minutes.',
    tags: ['Insights'],
    requestParams: {
      path: insightsAppPathSchema,
    },
    responses: {
      '200': jsonResponse(insightsLiveSchema, 'Who is active now.'),
      '400': badRequestResponse,
      '401': unauthorizedResponse,
      '403': forbiddenResponse,
      '404': notFoundResponse,
    },
  },
});

export const operations = [operation] as const;
