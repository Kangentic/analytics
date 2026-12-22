import { describeBreakdown, getProperties, getSummary } from '@/lib/insights/answers';
import { DIMENSIONS, isPropertyDimension } from '@/lib/insights/dimensions';
import { parseInsightsRequest } from '@/lib/insights/request';
import { badRequest, json } from '@/lib/response';
import type { InsightsBreakdownPageResponse } from '../../schemas';
import { insightsBreakdownQuerySchema } from '../../schemas';

export async function GET(request: Request, { params }: { params: Promise<{ app: string }> }) {
  const { error, request: insights } = await parseInsightsRequest(
    request,
    params,
    insightsBreakdownQuerySchema,
  );

  if (error) {
    return error;
  }

  const { app, range, filters, query } = insights;
  const { dimension: id, search, page = 1, pageSize = 50 } = query;

  if (!Object.hasOwn(DIMENSIONS[app], id)) {
    return badRequest({
      message: `${app} cannot be broken down by "${id}". It has ${Object.keys(DIMENSIONS[app]).join(', ')}.`,
    });
  }

  const breakdowns = isPropertyDimension(DIMENSIONS[app][id])
    ? await getProperties({ app, range, filters })
    : (await getSummary({ app, range, filters })).breakdowns;
  const text = search?.trim().toLowerCase();
  const rows = (breakdowns[id] ?? []).filter(
    ({ label, value }) =>
      !text || label.toLowerCase().includes(text) || value?.toLowerCase().includes(text),
  );
  const breakdown = describeBreakdown(app, id, rows);

  return json({
    ...breakdown,
    rows: rows.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
  } satisfies InsightsBreakdownPageResponse);
}
