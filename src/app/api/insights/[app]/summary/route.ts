import { describeRange, getSince, getSummary, listBreakdowns } from '@/lib/insights/answers';
import { valueLabel } from '@/lib/insights/labels';
import { parseInsightsRequest } from '@/lib/insights/request';
import { json } from '@/lib/response';
import type { InsightsSummaryResponse } from '../../schemas';
import { insightsSummaryQuerySchema } from '../../schemas';

export async function GET(request: Request, { params }: { params: Promise<{ app: string }> }) {
  const { error, request: insights } = await parseInsightsRequest(
    request,
    params,
    insightsSummaryQuerySchema,
  );

  if (error) {
    return error;
  }

  const { app, range, filters, query } = insights;
  const [since, { metrics, breakdowns, hours, versions }] = await Promise.all([
    getSince(app),
    getSummary({ app, range, filters }),
  ]);

  return json({
    app,
    since: since?.toISOString() ?? null,
    range: describeRange(range, since),
    filters: Object.entries(filters).map(([id, value]) => ({
      id,
      value,
      label: valueLabel(id, value),
    })),
    metrics,
    breakdowns: listBreakdowns(app, breakdowns, {
      fromProperties: false,
      limit: query.limit ?? 10,
    }),
    hours,
    versions,
  } satisfies InsightsSummaryResponse);
}
