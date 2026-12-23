import type { z } from 'zod';
import { INSIGHTS_APPS, type InsightsApp, isInsightsApp } from '@/lib/insights/apps';
import { DIMENSION_IDS, DIMENSIONS } from '@/lib/insights/dimensions';
import { type InsightsRange, resolveRange } from '@/lib/insights/range';
import { parseRequest } from '@/lib/request';
import { badRequest, forbidden, notFound } from '@/lib/response';
import type { Auth } from '@/lib/types';
import { canViewWebsite } from '@/permissions';

export interface InsightsRequest {
  app: InsightsApp;
  auth: Auth;
  // Umami's parseRequest is untyped; each route reads only what its own schema lets through.
  query: Record<string, any>;
  body: any;
  range: InsightsRange;
  filters: Record<string, string>;
}

type InsightsRequestResult =
  | { error: Response; request?: never }
  | { error?: never; request: InsightsRequest };

/**
 * What every dashboard route does first: a known app, a valid request, someone signed in who may
 * see that app.
 *
 * Someone signed in without access gets 403. Umami answers 401 there, which the page takes as
 * signed out, and would send them round through the login page for ever. A share link is refused:
 * it opens the Umami page it was made for and nothing else.
 */
export async function parseInsightsRequest(
  request: Request,
  params: Promise<{ app: string }>,
  schema?: z.ZodType,
): Promise<InsightsRequestResult> {
  const { app } = await params;

  if (!isInsightsApp(app)) {
    return { error: notFound({ message: `There is no app named ${app}.` }) };
  }

  const { auth, query, body, error } = await parseRequest(request, schema);

  if (error) {
    return { error: error() };
  }

  if (!auth.user || !(await canViewWebsite({ user: auth.user }, INSIGHTS_APPS[app].id))) {
    return { error: forbidden({ message: 'This account cannot see this app.' }) };
  }

  // Only what a schema has checked. A route without one gets the default range, and so does a
  // request with a body, whose schema checks that and leaves the address unread.
  const search = schema && request.method === 'GET' ? query : {};
  const filters: Record<string, string> = {};

  for (const id of DIMENSION_IDS) {
    if (search[id] === undefined) {
      continue;
    }

    if (!DIMENSIONS[app][id]) {
      return {
        error: badRequest({
          message: `${app} has no "${id}" filter. It has ${Object.keys(DIMENSIONS[app]).join(', ')}.`,
        }),
      };
    }

    filters[id] = search[id];
  }

  return {
    request: {
      app,
      auth,
      query: search,
      body,
      filters,
      range: resolveRange({ ...search, timezone: search.timezone ?? 'UTC' }),
    },
  };
}
