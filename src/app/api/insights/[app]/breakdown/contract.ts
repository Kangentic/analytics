import { MAX_BREAKDOWN_ROWS } from '@/lib/insights/dimensions';
import { defineOperation } from '@/openapi/operation';
import { jsonResponse } from '@/openapi/schemas';
import { insightsErrors } from '../../errors';
import {
  insightsAppPathSchema,
  insightsBreakdownPageSchema,
  insightsBreakdownQuerySchema,
} from '../../schemas';

const operation = defineOperation({
  method: 'get',
  path: '/api/insights/{app}/breakdown',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'getInsightsBreakdown',
    summary: 'Get one breakdown in full',
    description: `One dimension with search and paging, up to its largest ${MAX_BREAKDOWN_ROWS} rows. The summary and the properties return only the first rows of each.`,
    tags: ['Insights'],
    requestParams: {
      path: insightsAppPathSchema,
      query: insightsBreakdownQuerySchema,
    },
    responses: {
      '200': jsonResponse(insightsBreakdownPageSchema, 'One page of the breakdown.'),
      ...insightsErrors,
    },
  },
});

export const operations = [operation] as const;
