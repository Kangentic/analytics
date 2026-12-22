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
  insightsSummaryQuerySchema,
  insightsSummarySchema,
} from '../../schemas';

const operation = defineOperation({
  method: 'get',
  path: '/api/insights/{app}/summary',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'getInsightsSummary',
    summary: "Get an app's headline numbers and breakdowns",
    description:
      "Everything the dashboard opens with: each headline number with its series and the period before, the top rows of every breakdown that does not come from event properties, activity by weekday and hour, and version adoption. Any row's value can be sent back as a filter.",
    tags: ['Insights'],
    requestParams: {
      path: insightsAppPathSchema,
      query: insightsSummaryQuerySchema,
    },
    responses: {
      '200': jsonResponse(insightsSummarySchema, 'Headline numbers and breakdowns.'),
      '400': badRequestResponse,
      '401': unauthorizedResponse,
      '403': forbiddenResponse,
      '404': notFoundResponse,
    },
  },
});

export const operations = [operation] as const;
