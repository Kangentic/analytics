import { cached } from '@/lib/insights/cache';
import { parseInsightsRequest } from '@/lib/insights/request';
import { json } from '@/lib/response';
import { getInsightsLive } from '@/queries/sql/insights/getInsightsLive';
import type { InsightsLiveResponse } from '../../schemas';
import { insightsEmptyQuerySchema } from '../../schemas';

const LIVE_SECONDS = 10;

export async function GET(request: Request, { params }: { params: Promise<{ app: string }> }) {
  const { error, request: insights } = await parseInsightsRequest(
    request,
    params,
    insightsEmptyQuerySchema,
  );

  if (error) {
    return error;
  }

  const { app } = insights;
  const live = await cached(['live', app], LIVE_SECONDS, () => getInsightsLive(app));

  return json({ app, ...live } satisfies InsightsLiveResponse);
}
