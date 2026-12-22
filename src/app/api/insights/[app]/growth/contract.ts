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
  insightsGrowthQuerySchema,
  insightsGrowthSchema,
} from '../../schemas';

const operation = defineOperation({
  method: 'get',
  path: '/api/insights/{app}/growth',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'getInsightsGrowth',
    summary: 'Get active and new installs, and retention',
    description:
      "Installs active and new in each week and month of the last year, and how many of each week's new installs came back. Counted by install id, so rows from before the apps sent one are left out. Desktop and mobile only.",
    tags: ['Insights'],
    requestParams: {
      path: insightsAppPathSchema,
      query: insightsGrowthQuerySchema,
    },
    responses: {
      '200': jsonResponse(insightsGrowthSchema, 'Weekly and monthly installs, and retention.'),
      '400': badRequestResponse,
      '401': unauthorizedResponse,
      '403': forbiddenResponse,
      '404': notFoundResponse,
    },
  },
});

export const operations = [operation] as const;
