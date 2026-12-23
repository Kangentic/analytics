import { defineOperation } from '@/openapi/operation';
import { jsonResponse } from '@/openapi/schemas';
import { insightsErrors } from '../../errors';
import {
  insightsAppPathSchema,
  insightsLayoutBodySchema,
  insightsLayoutQuerySchema,
  insightsLayoutSchema,
} from '../../schemas';

const get = defineOperation({
  method: 'get',
  path: '/api/insights/{app}/layout',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'getInsightsLayout',
    summary: "Get this account's dashboard layout",
    description:
      'The panels of one view in their order, with the size of each, the sizes it can have and whether it is hidden. The layout belongs to the account that asks. Until one is saved, it is the default.',
    tags: ['Insights'],
    requestParams: { path: insightsAppPathSchema, query: insightsLayoutQuerySchema },
    responses: { '200': jsonResponse(insightsLayoutSchema, 'The layout.'), ...insightsErrors },
  },
});

const put = defineOperation({
  method: 'put',
  path: '/api/insights/{app}/layout',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'saveInsightsLayout',
    summary: "Save this account's dashboard layout",
    description:
      'Replaces the layout of one view for the account that asks. List the panels in order. A panel left out keeps its default place, so hide one with hidden rather than by leaving it out. View-only accounts cannot save.',
    tags: ['Insights'],
    requestParams: { path: insightsAppPathSchema },
    requestBody: {
      required: true,
      content: { 'application/json': { schema: insightsLayoutBodySchema } },
    },
    responses: {
      '200': jsonResponse(insightsLayoutSchema, 'The layout as saved.'),
      ...insightsErrors,
    },
  },
});

const remove = defineOperation({
  method: 'delete',
  path: '/api/insights/{app}/layout',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'resetInsightsLayout',
    summary: "Reset this account's dashboard layout",
    description: 'Goes back to the default layout of one view for the account that asks.',
    tags: ['Insights'],
    requestParams: { path: insightsAppPathSchema },
    responses: {
      '200': jsonResponse(insightsLayoutSchema, 'The default layout.'),
      ...insightsErrors,
    },
  },
});

export const operations = [get, put, remove] as const;
