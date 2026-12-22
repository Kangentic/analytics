import type { InsightsBreakdownResponse, InsightsRangeResponse } from '@/app/api/insights/schemas';
import { INSIGHTS_APPS, type InsightsApp } from '@/lib/insights/apps';
import { cached } from '@/lib/insights/cache';
import { DIMENSIONS, isPropertyDimension } from '@/lib/insights/dimensions';
import type { InsightsRange } from '@/lib/insights/range';
import prisma from '@/lib/prisma';
import { getAppSummary } from '@/queries/sql/insights/getAppSummary';
import { getInsightsProperties } from '@/queries/sql/insights/getInsightsProperties';
import { getWebsiteSummary } from '@/queries/sql/insights/getWebsiteSummary';
import type { InsightsQuery } from '@/queries/sql/insights/scope';
import type { BreakdownRow, BreakdownRows } from '@/queries/sql/insights/types';

const ANSWER_SECONDS = 60;

const queryKey = ({ app, range, filters }: InsightsQuery) => [
  app,
  range.startDate,
  range.endDate,
  range.unit,
  range.timezone,
  range.previous && [range.previous.startDate, range.previous.endDate],
  Object.entries(filters).sort(([first], [second]) => first.localeCompare(second)),
];

/**
 * The full answers behind /summary, /properties and /breakdown, before any is cut to a few rows.
 * The three share them, so opening one breakdown in full reads nothing the page has not read.
 */
export function getSummary(query: InsightsQuery) {
  return cached(['summary', ...queryKey(query)], ANSWER_SECONDS, () => {
    const { app } = query;

    return app === 'website' ? getWebsiteSummary(query) : getAppSummary({ ...query, app });
  });
}

export function getProperties(query: InsightsQuery) {
  // Not compared with anything, so the comparison must not split the key either.
  const uncompared = { ...query, range: { ...query.range, previous: null } };

  return cached(['properties', ...queryKey(uncompared)], ANSWER_SECONDS, () =>
    getInsightsProperties(uncompared),
  );
}

/** When the app's first event was recorded. It only moves when old data is deleted. */
export function getSince(app: InsightsApp): Promise<Date | null> {
  return cached(['since', app], 60 * 60, async () => {
    const [row] = await prisma.rawQuery(
      `select min(created_at) as since from website_event where website_id = {{websiteId::uuid}}`,
      { websiteId: INSIGHTS_APPS[app].id },
      'getInsightsSince',
    );

    return row?.since ? new Date(row.since) : null;
  });
}

export function describeBreakdown(
  app: InsightsApp,
  id: string,
  rows: BreakdownRow[],
): InsightsBreakdownResponse {
  const { label, heading, counts, help } = DIMENSIONS[app][id];

  return { id, label, heading, counts: counts ?? null, help, total: rows.length, rows };
}

/** The app's breakdowns from one answer, in the registry's order, each cut to its first rows. */
export function listBreakdowns(
  app: InsightsApp,
  breakdowns: BreakdownRows,
  { fromProperties, limit }: { fromProperties: boolean; limit: number },
) {
  return Object.entries(DIMENSIONS[app])
    .filter(([, dimension]) => isPropertyDimension(dimension) === fromProperties)
    .map(([id]) => {
      const breakdown = describeBreakdown(app, id, breakdowns[id] ?? []);

      return { ...breakdown, rows: breakdown.rows.slice(0, limit) };
    });
}

export function describeRange(range: InsightsRange, since: Date | null): InsightsRangeResponse {
  const { startDate, endDate, buckets, previous, timezone, unit } = range;

  return {
    startAt: startDate.toISOString(),
    endAt: endDate.toISOString(),
    timezone,
    unit,
    buckets,
    previous: previous && {
      startAt: previous.startDate.toISOString(),
      endAt: previous.endDate.toISOString(),
      buckets: previous.buckets,
      isComplete: since !== null && since <= previous.startDate,
    },
  };
}
