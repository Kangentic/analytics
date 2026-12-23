import { defineOperation } from '@/openapi/operation';
import { jsonResponse } from '@/openapi/schemas';
import { insightsErrors } from '../../errors';
import { insightsAppPathSchema, insightsEmptyQuerySchema, insightsLiveSchema } from '../../schemas';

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
      query: insightsEmptyQuerySchema,
    },
    responses: {
      '200': jsonResponse(insightsLiveSchema, 'Who is active now.'),
      ...insightsErrors,
    },
  },
});

export const operations = [operation] as const;
