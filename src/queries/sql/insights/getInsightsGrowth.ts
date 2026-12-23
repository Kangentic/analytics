import { toWall, truncate } from '@/lib/insights/range';
import prisma from '@/lib/prisma';
import { getScope, type InsightsQuery, localTime, PAGE_VIEW, withSQL } from './scope';

export interface GrowthPeriod {
  /** Local date the week (a Monday) or the month starts on. */
  start: string;
  active: number;
  /**
   * Seen for the first time, whatever the filters: an install that updates to a version is not new to
   * it. Null in the first period on record, when everyone is.
   */
  new: number | null;
}

export interface GrowthCohort {
  start: string;
  /** Installs first seen that week, of those the filters keep in any week. */
  size: number;
  /**
   * How many were active each week, starting with their first. Without filters that is all of them;
   * under one, such as a version, some may match only later.
   */
  retained: number[];
  /** The first week on record holds everyone who was already here, so it is not a real cohort. */
  isBaseline: boolean;
}

export interface InsightsGrowth {
  weekly: GrowthPeriod[];
  monthly: GrowthPeriod[];
  cohorts: GrowthCohort[];
  /** Local date of the first week with install ids, within the last year, whatever the filters. */
  since: string | null;
}

interface GrowthRow {
  kind: 'since' | 'week' | 'month' | 'size' | 'cohort';
  /** Null for 'since', when no install is on record. */
  start: string | null;
  offset: number | null;
  active: bigint;
  new: bigint | null;
}

const WEEK = 7 * 24 * 60 * 60 * 1000;

const weeksBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / WEEK);

const toDate = (wall: Date) => wall.toISOString().slice(0, 10);

/** The first of every month from one local date to another. */
function getMonths(from: string, to: string) {
  const months: string[] = [];
  const month = truncate(new Date(from), 'month');

  while (toDate(month) <= to) {
    months.push(toDate(month));
    month.setUTCMonth(month.getUTCMonth() + 1);
  }

  return months;
}

/**
 * Installs over time and how many come back. Counted by install id, not by Umami session, because
 * the same install can own several sessions. Rows from before the apps sent an id are left out.
 *
 * Never reaches back more than a year: after 13 months an install's id is replaced, and beyond that
 * a returning install would look like a new one.
 */
export async function getInsightsGrowth(query: InsightsQuery): Promise<InsightsGrowth> {
  const { range } = query;
  const { ctes, from, where, params } = getScope(query, { withSession: true });

  const rows: GrowthRow[] = await prisma.rawQuery(
    `
    ${withSQL([
      ...ctes,
      `days as materialized (
        select distinct session.distinct_id as install,
          date_trunc('day', ${localTime('website_event.created_at')}) as day
        from ${from}
        where ${where} and ${PAGE_VIEW} and session.distinct_id is not null
      )`,
      // From the sessions and not from the days above, which hold only what the filters keep. Whoever
      // was here before the year began counts from its first week, as already here.
      `installs as materialized (
        select distinct_id as install, date_trunc('day',
          ${localTime('greatest(min(created_at), {{startDate}})')}) as first_day
        from session
        where website_id = {{websiteId::uuid}} and distinct_id is not null
        group by distinct_id
      )`,
      `weeks as materialized (
        select distinct days.install, date_trunc('week', day) as week,
          date_trunc('week', first_day) as first_week
        from days join installs on installs.install = days.install
      )`,
    ])}
    select 'since' as kind, to_char(min(first_day), 'YYYY-MM-DD') as start, null::int as "offset",
      0 as active, 0 as new
    from installs
    union all
    select 'week', to_char(week, 'YYYY-MM-DD'), null,
      count(*), count(*) filter (where week = first_week)
    from weeks group by week
    union all
    select 'month', to_char(date_trunc('month', day), 'YYYY-MM-DD'), null,
      count(distinct days.install),
      count(distinct days.install) filter (
        where date_trunc('month', day) = date_trunc('month', first_day))
    from days join installs on installs.install = days.install
    group by date_trunc('month', day)
    union all
    select 'size', to_char(first_week, 'YYYY-MM-DD'), null, count(distinct install), null
    from weeks group by first_week
    union all
    select 'cohort', to_char(first_week, 'YYYY-MM-DD'),
      (extract(epoch from week - first_week) / 604800)::int, count(*), null
    from weeks where week >= first_week group by first_week, week
    order by kind, start, "offset"
    `,
    params,
    'getInsightsGrowth',
  );

  const ofKind = (kind: GrowthRow['kind']) => rows.filter(row => row.kind === kind);
  const [{ start: firstDay }] = ofKind('since');
  const since = firstDay && toDate(truncate(new Date(firstDay), 'week'));

  if (!ofKind('week').length) {
    return { weekly: [], monthly: [], cohorts: [], since };
  }

  // A period nobody was active in has no row, and must read as zero rather than vanish.
  const weeks = range.buckets.map(bucket => bucket.slice(0, 10)).filter(week => week >= since);
  const months = getMonths(firstDay, toDate(toWall(range.endDate, range.timezone)));
  const periods = (kind: 'week' | 'month', starts: string[]): GrowthPeriod[] => {
    const found = new Map(ofKind(kind).map(row => [row.start, row]));

    return starts.map((start, index) => ({
      start,
      active: Number(found.get(start)?.active ?? 0),
      new: index === 0 ? null : Number(found.get(start)?.new ?? 0),
    }));
  };
  const cohorts = new Map<string, GrowthCohort>(
    ofKind('size').map(({ start, active }) => [
      start,
      {
        start,
        size: Number(active),
        retained: new Array(weeksBetween(start, weeks.at(-1)) + 1).fill(0),
        isBaseline: start === since,
      },
    ]),
  );

  for (const { start, offset, active } of ofKind('cohort')) {
    cohorts.get(start).retained[offset] = Number(active);
  }

  return {
    weekly: periods('week', weeks),
    monthly: periods('month', months),
    cohorts: [...cohorts.values()],
    since,
  };
}
