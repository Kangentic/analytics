import { startOfMonth, subMonths } from 'date-fns';
import { z } from 'zod';
import { checkAuth } from '@/lib/auth';
import {
  DEFAULT_PAGE_SIZE,
  FILTER_COLUMNS,
  MAX_BODY_BYTES,
  MAX_PUBLIC_BODY_BYTES,
  OPERATORS,
} from '@/lib/constants';
import {
  getAllowedUnits,
  getMinimumUnit,
  getPeriodDateRange,
  maxDate,
  parseDateRange,
} from '@/lib/date';
import { fetchAccount, fetchWebsite } from '@/lib/load';
import {
  filtersArrayToObject,
  parseSessionPropertyFilters,
  parseUniversalEventPropertyFilters,
} from '@/lib/params';
import { badRequest, forbidden, payloadTooLarge, unauthorized } from '@/lib/response';
import type { QueryFilters } from '@/lib/types';
import { getWebsiteSegment } from '@/queries/prisma';

export async function parseRequest(
  request: Request,
  schema?: any,
  options?: { skipAuth?: boolean; allowTwoFactorSetup?: boolean },
): Promise<any> {
  const url = new URL(request.url);
  let query = Object.fromEntries(url.searchParams);
  let error: () => undefined | undefined | Response;
  let auth = null;

  // Who is asking comes before what they sent, so a stranger cannot make the server read much.
  if (!options?.skipAuth) {
    auth = await checkAuth(request);

    if (!auth) {
      error = () => unauthorized();
    } else if (auth.twoFactorSetupPending && !options?.allowTwoFactorSetup) {
      // Users who must enroll in 2FA can only reach the routes needed to complete setup.
      error = () =>
        forbidden({
          code: 'two-factor-error-setup-required',
          message: 'Two-factor authentication setup is required',
        });
    }

    if (error) {
      return { url, query, body: undefined, auth, error };
    }
  }

  const maxBytes = auth?.user ? MAX_BODY_BYTES : MAX_PUBLIC_BODY_BYTES;
  const text = await readBodyText(request, maxBytes);

  if (text === null) {
    error = () => payloadTooLarge({ maxBytes });
    return { url, query, body: undefined, auth, error };
  }

  let body = parseJson(text);

  if (schema) {
    const isGet = request.method === 'GET';
    const rawQuery = query;
    const result = schema.safeParse(isGet ? query : body);

    if (!result.success) {
      error = () => badRequest(z.treeifyError(result.error));
    } else if (isGet) {
      query = result.data;

      // Re-add dynamic params stripped by Zod schema: suffixed filter params (browser1, os2)
      for (const key of Object.keys(rawQuery)) {
        if (
          (/\d+$/.test(key) || /^pf_/.test(key) || /^epf\d+$/.test(key) || /^spf\d+$/.test(key)) &&
          !(key in query)
        ) {
          query[key] = rawQuery[key];
        }
      }
    } else {
      body = result.data;
    }
  }

  return { url, query, body, auth, error };
}

/**
 * The body as text, or null when it is larger than maxBytes. It reads a copy, because some
 * routes read the request again, and it counts what arrives, because a request need not say how
 * long it is.
 */
async function readBodyText(request: Request, maxBytes: number): Promise<string | null> {
  if (Number(request.headers.get('content-length')) > maxBytes) {
    return null;
  }

  const reader = request.clone().body?.getReader();

  if (!reader) {
    return '';
  }

  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      return text + decoder.decode();
    }

    bytes += value.byteLength;

    if (bytes > maxBytes) {
      // The copy and the original share one source, which stops once both are cancelled. Waiting
      // for either one alone would never end.
      reader.cancel().catch(() => {});
      request.body?.cancel().catch(() => {});
      return null;
    }

    text += decoder.decode(value, { stream: true });
  }
}

function parseJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function getRequestDateRange(query: Record<string, string>) {
  const { startAt, endAt, unit, timezone } = query;

  const startDate = new Date(+startAt);
  const endDate = new Date(+endAt);

  return {
    startDate,
    endDate,
    timezone,
    unit: getAllowedUnits(startDate, endDate).includes(unit)
      ? unit
      : getMinimumUnit(startDate, endDate),
  };
}

export function resolvePeriodDateRange(params: Record<string, any>, now = new Date()) {
  if (!params.period) {
    return params;
  }

  const { startDate, endDate } = getPeriodDateRange(params.period, params.timezone || 'UTC', now);

  return {
    ...params,
    startAt: +startDate,
    endAt: +endDate,
    timezone: params.timezone || 'UTC',
  };
}

export function getRequestFilters(query: Record<string, any>) {
  const result: Record<string, any> = {};

  for (const key of Object.keys(query)) {
    const baseName = key.replace(/\d+$/, '');
    if (baseName in FILTER_COLUMNS) {
      result[key] = query[key];
    }
  }

  return result;
}

export async function setWebsiteDate(websiteId: string, data: Record<string, any>) {
  const website = await fetchWebsite(websiteId);
  const cloudMode = !!process.env.CLOUD_MODE;

  if (cloudMode && website && !website.teamId) {
    const account = await fetchAccount(website.userId);

    if (!account?.hasSubscription) {
      data.startDate = maxDate(data.startDate, startOfMonth(subMonths(new Date(), 6)));
    }
  }

  if (website?.resetAt) {
    data.startDate = maxDate(data.startDate, new Date(website?.resetAt));
  }

  return data;
}

export async function getQueryFilters(
  params: Record<string, any>,
  websiteId?: string,
): Promise<QueryFilters> {
  const resolvedParams = resolvePeriodDateRange(params);
  const dateRange = getRequestDateRange(resolvedParams);
  const filters = getRequestFilters(resolvedParams);
  const eventPropertyFilters = parseUniversalEventPropertyFilters(resolvedParams);
  const sessionPropertyFilters = parseSessionPropertyFilters(resolvedParams);

  let match = resolvedParams?.match;

  if (websiteId) {
    await setWebsiteDate(websiteId, dateRange);

    if (resolvedParams.segment) {
      const segmentParams = (await getWebsiteSegment(websiteId, resolvedParams.segment))
        ?.parameters as Record<string, any>;

      // Stored filter names are free-form, so keep only real filter columns. Otherwise a filter
      // named e.g. "timezone" would replace the validated request value on its way into SQL.
      Object.assign(filters, getRequestFilters(filtersArrayToObject(segmentParams.filters)));
      sessionPropertyFilters.push(...(segmentParams.sessionPropertyFilters ?? []));

      if (segmentParams.match) {
        match = segmentParams.match;
      }
    }

    if (resolvedParams.cohort) {
      const cohortParams = (await getWebsiteSegment(websiteId, resolvedParams.cohort))
        ?.parameters as Record<string, any>;

      const { startDate, endDate } = parseDateRange(cohortParams.dateRange);

      const cohortFilters = (cohortParams.filters ?? []).map(({ name, ...props }) => ({
        ...props,
        name: `cohort_${name}`,
      }));

      if (!['path', 'event'].includes(cohortParams.action.type)) {
        throw new Error('This cohort uses a retired action and must be updated.');
      }
      cohortFilters.push({
        name: `cohort_${cohortParams.action.type}`,
        operator: OPERATORS.equals,
        value: cohortParams.action.value,
      });

      Object.assign(filters, {
        ...filtersArrayToObject(cohortFilters),
        cohort_startDate: startDate,
        cohort_endDate: endDate,
        ...(cohortParams.match && {
          cohort_match: cohortParams.match,
          cohort_actionName: `cohort_${cohortParams.action.type}`,
        }),
      });
    }

    if (resolvedParams.excludeBounce) {
      Object.assign(filters, { excludeBounce: true });
    }
  }

  return {
    ...dateRange,
    ...filters,
    match,
    minDuration: resolvedParams?.minDuration,
    eventPropertyFilters,
    sessionPropertyFilters,
    page: resolvedParams?.page,
    pageSize: resolvedParams?.pageSize ? resolvedParams?.pageSize || DEFAULT_PAGE_SIZE : undefined,
    orderBy: resolvedParams?.orderBy,
    sortDescending: resolvedParams?.sortDescending,
    search: resolvedParams?.search,
    compare: resolvedParams?.compare,
    maxResults: resolvedParams?.maxResults,
  };
}
