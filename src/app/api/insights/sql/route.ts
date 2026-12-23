import { AgentSqlError, describeAgentViews, runAgentSql } from '@/lib/insights/agent-sql';
import { INSIGHTS_APPS } from '@/lib/insights/apps';
import { parseRequest } from '@/lib/request';
import { badRequest, forbidden, json, serverError, serviceUnavailable } from '@/lib/response';
import { canViewWebsite } from '@/permissions';
import {
  type InsightsSqlResponse,
  type InsightsSqlViewsResponse,
  insightsEmptyQuerySchema,
  insightsSqlBodySchema,
} from '../schemas';

/** The views hold all three apps, so reading them takes access to all three. */
async function canQuery({ user }: Awaited<ReturnType<typeof parseRequest>>['auth']) {
  if (!user) {
    return false;
  }

  const access = await Promise.all(
    Object.values(INSIGHTS_APPS).map(({ id }) => canViewWebsite({ user }, id)),
  );

  return access.every(Boolean);
}

async function answer(
  request: Request,
  schema: typeof insightsSqlBodySchema | typeof insightsEmptyQuerySchema,
  work: (body: { query: string }) => Promise<InsightsSqlResponse | InsightsSqlViewsResponse>,
) {
  const { auth, body, error } = await parseRequest(request, schema);

  if (error) {
    return error();
  }

  if (!(await canQuery(auth))) {
    return forbidden({ message: 'SQL needs an account that can see all three apps.' });
  }

  try {
    return json(await work(body));
  } catch (failure) {
    if (!(failure instanceof AgentSqlError)) {
      return serverError(failure);
    }

    return failure.problem === 'refused'
      ? badRequest({ code: 'sql-refused', message: failure.message })
      : serviceUnavailable({ code: `sql-${failure.problem}`, message: failure.message });
  }
}

export async function GET(request: Request) {
  return answer(request, insightsEmptyQuerySchema, async () => ({
    views: await describeAgentViews(),
  }));
}

export async function POST(request: Request) {
  return answer(request, insightsSqlBodySchema, ({ query }) => runAgentSql(query));
}
