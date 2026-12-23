import { defineOperation } from '@/openapi/operation';
import { jsonResponse } from '@/openapi/schemas';
import { insightsErrors } from '../../errors';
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
      ...insightsErrors,
    },
  },
});

export const operations = [operation] as const;
