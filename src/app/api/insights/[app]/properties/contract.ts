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
  insightsPropertiesQuerySchema,
  insightsPropertiesSchema,
} from '../../schemas';

const operation = defineOperation({
  method: 'get',
  path: '/api/insights/{app}/properties',
  audience: 'public',
  auth: 'bearer',
  operation: {
    operationId: 'getInsightsProperties',
    summary: 'Get the breakdowns that come from event properties',
    description:
      'For the desktop app: agents, models, features, onboarding, updates, errors, OS versions and chips. For mobile: pairing, notifications, relay, prompts and attachments. For the website: downloads and stars by placement.',
    tags: ['Insights'],
    requestParams: {
      path: insightsAppPathSchema,
      query: insightsPropertiesQuerySchema,
    },
    responses: {
      '200': jsonResponse(insightsPropertiesSchema, 'Breakdowns by event property.'),
      '400': badRequestResponse,
      '401': unauthorizedResponse,
      '403': forbiddenResponse,
      '404': notFoundResponse,
    },
  },
});

export const operations = [operation] as const;
