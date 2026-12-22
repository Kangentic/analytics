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
  insightsLayoutBodySchema,
  insightsLayoutQuerySchema,
  insightsLayoutSchema,
} from '../../schemas';

const errors = {
  '400': badRequestResponse,
  '401': unauthorizedResponse,
  '403': forbiddenResponse,
  '404': notFoundResponse,
};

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
    responses: { '200': jsonResponse(insightsLayoutSchema, 'The layout.'), ...errors },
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
    responses: { '200': jsonResponse(insightsLayoutSchema, 'The layout as saved.'), ...errors },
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
    responses: { '200': jsonResponse(insightsLayoutSchema, 'The default layout.'), ...errors },
  },
});

export const operations = [get, put, remove] as const;
