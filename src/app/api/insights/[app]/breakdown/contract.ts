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
    description:
      'Every row of one dimension, with search and paging. The summary and the properties return only the first rows of each.',
    tags: ['Insights'],
    requestParams: {
      path: insightsAppPathSchema,
      query: insightsBreakdownQuerySchema,
    },
    responses: {
      '200': jsonResponse(insightsBreakdownPageSchema, 'One page of the breakdown.'),
      '400': badRequestResponse,
      '401': unauthorizedResponse,
      '403': forbiddenResponse,
      '404': notFoundResponse,
    },
  },
});

export const operations = [operation] as const;
