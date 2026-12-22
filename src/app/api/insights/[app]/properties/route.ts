import { getProperties, listBreakdowns } from '@/lib/insights/answers';
import { parseInsightsRequest } from '@/lib/insights/request';
import { json } from '@/lib/response';
import type { InsightsPropertiesResponse } from '../../schemas';
import { insightsPropertiesQuerySchema } from '../../schemas';

export async function GET(request: Request, { params }: { params: Promise<{ app: string }> }) {
  const { error, request: insights } = await parseInsightsRequest(
    request,
    params,
    insightsPropertiesQuerySchema,
  );

  if (error) {
    return error;
  }

  const { app, range, filters, query } = insights;
  const breakdowns = await getProperties({ app, range, filters });

  return json({
    app,
    breakdowns: listBreakdowns(app, breakdowns, { fromProperties: true, limit: query.limit ?? 10 }),
  } satisfies InsightsPropertiesResponse);
}
