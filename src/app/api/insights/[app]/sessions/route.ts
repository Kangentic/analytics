import { parseInsightsRequest } from '@/lib/insights/request';
import { badRequest, json } from '@/lib/response';
import { getAppSessions } from '@/queries/sql/insights/getAppSessions';
import type { InsightsSessionsResponse } from '../../schemas';
import { insightsSessionsQuerySchema } from '../../schemas';

export async function GET(request: Request, { params }: { params: Promise<{ app: string }> }) {
  const { error, request: insights } = await parseInsightsRequest(
    request,
    params,
    insightsSessionsQuerySchema,
  );

  if (error) {
    return error;
  }

  const { app, range, filters, query } = insights;
  const { page = 1, pageSize = 25 } = query;

  if (app === 'website') {
    return badRequest({ message: 'Sessions are for desktop and mobile.' });
  }

  const result = await getAppSessions({ app, range, filters }, { page, pageSize });

  return json({ app, page, pageSize, ...result } satisfies InsightsSessionsResponse);
}
