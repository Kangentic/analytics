import { parseInsightsRequest } from '@/lib/insights/request';
import { json, notFound } from '@/lib/response';
import { getAppSessionTimeline } from '@/queries/sql/insights/getAppSessions';
import type { InsightsSessionTimelineResponse } from '../../../schemas';
import { insightsEmptyQuerySchema, insightsSessionPathSchema } from '../../../schemas';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ app: string; sessionId: string }> },
) {
  const { error, request: insights } = await parseInsightsRequest(
    request,
    params,
    insightsEmptyQuerySchema,
  );

  if (error) {
    return error;
  }

  const { app } = insights;
  const path = insightsSessionPathSchema.safeParse(await params);
  const timeline =
    path.success && app !== 'website'
      ? await getAppSessionTimeline(app, path.data.sessionId)
      : null;

  if (!timeline) {
    return notFound({ message: 'There is no such session.' });
  }

  return json({ app, ...timeline } satisfies InsightsSessionTimelineResponse);
}
