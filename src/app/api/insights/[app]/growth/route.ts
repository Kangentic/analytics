import { cached } from '@/lib/insights/cache';
import { resolveRange } from '@/lib/insights/range';
import { parseInsightsRequest } from '@/lib/insights/request';
import { badRequest, json } from '@/lib/response';
import { getInsightsGrowth } from '@/queries/sql/insights/getInsightsGrowth';
import type { InsightsGrowthResponse } from '../../schemas';
import { insightsGrowthQuerySchema } from '../../schemas';

// Weekly figures hardly move within ten minutes, and this reads a year of events.
const GROWTH_SECONDS = 10 * 60;

export async function GET(request: Request, { params }: { params: Promise<{ app: string }> }) {
  const { error, request: insights } = await parseInsightsRequest(
    request,
    params,
    insightsGrowthQuerySchema,
  );

  if (error) {
    return error;
  }

  const { app, filters, range } = insights;

  if (app === 'website') {
    return badRequest({
      message: 'Growth is for desktop and mobile. The website has no id that lasts past a month.',
    });
  }

  const { timezone } = range;
  const growth = await cached(['growth', app, timezone, filters], GROWTH_SECONDS, () =>
    getInsightsGrowth({
      app,
      filters,
      range: resolveRange({ period: '12mo', compare: 'none', timezone }),
    }),
  );

  return json({ app, ...growth } satisfies InsightsGrowthResponse);
}
