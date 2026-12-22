import prisma from '@/lib/prisma';
import { getScope, type InsightsQuery, localTime, withSQL } from './scope';

export interface GrowthPeriod {
  /** Local date the week (a Monday) or the month starts on. */
  start: string;
  active: number;
  /** Seen for the first time. Null in the first period on record, when everyone is. */
  new: number | null;
}

export interface GrowthCohort {
  start: string;
  size: number;
  /** Installs still active each week after, starting with their first: retained[0] is size. */
  retained: number[];
  /** The first week on record holds everyone who was already here, so it is not a real cohort. */
  isBaseline: boolean;
}

export interface InsightsGrowth {
  weekly: GrowthPeriod[];
  monthly: GrowthPeriod[];
  cohorts: GrowthCohort[];
  /** Local date the first install id was recorded, within the last year. */
  since: string | null;
}

interface GrowthRow {
  kind: 'week' | 'month' | 'cohort';
  start: string;
  offset: number | null;
  active: bigint;
  new: bigint | null;
}

const WEEK = 7 * 24 * 60 * 60 * 1000;

const weeksBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / WEEK);

/**
 * Installs over time and how many come back. Counted by install id, not by Umami session, because
 * the same install can own several sessions. Rows from before the apps sent an id are left out.
 *
 * Never reaches back more than a year: after 13 months an install's id is replaced, and beyond that
 * a returning install would look like a new one.
 */
export async function getInsightsGrowth(query: InsightsQuery): Promise<InsightsGrowth> {
  const { ctes, from, where, params } = getScope(query);
  const source = from.includes(' join session ')
    ? from
    : `${from} join session on session.session_id = website_event.session_id`;

  const rows: GrowthRow[] = await prisma.rawQuery(
    `
    ${withSQL([
      ...ctes,
      `days as materialized (
        select distinct session.distinct_id as install,
          date_trunc('day', ${localTime('website_event.created_at')}) as day
        from ${source}
        where ${where} and website_event.event_type = 1 and session.distinct_id is not null
      )`,
      `installs as materialized (select install, min(day) as first_day from days group by install)`,
      `weeks as materialized (
        select distinct days.install, date_trunc('week', day) as week,
          date_trunc('week', first_day) as first_week
        from days join installs on installs.install = days.install
      )`,
    ])}
    select 'week' as kind, to_char(week, 'YYYY-MM-DD') as start, null::int as "offset",
      count(*) as active, count(*) filter (where week = first_week) as new
    from weeks group by week
    union all
    select 'month', to_char(date_trunc('month', day), 'YYYY-MM-DD'), null,
      count(distinct days.install),
      count(distinct days.install) filter (
        where date_trunc('month', day) = date_trunc('month', first_day))
    from days join installs on installs.install = days.install
    group by date_trunc('month', day)
    union all
    select 'cohort', to_char(first_week, 'YYYY-MM-DD'),
      (extract(epoch from week - first_week) / 604800)::int, count(*), null
    from weeks group by first_week, week
    order by kind, start, "offset"
    `,
    params,
    'getInsightsGrowth',
  );

  const periods = (kind: GrowthRow['kind']): GrowthPeriod[] =>
    rows
      .filter(row => row.kind === kind)
      .map((row, index) => ({
        start: row.start,
        active: Number(row.active),
        new: index === 0 ? null : Number(row.new),
      }));

  const weekly = periods('week');
  const lastWeek = weekly.at(-1)?.start;
  const cohorts = new Map<string, GrowthCohort>();

  for (const row of rows) {
    if (row.kind !== 'cohort') {
      continue;
    }

    let cohort = cohorts.get(row.start);

    if (!cohort) {
      cohort = {
        start: row.start,
        size: 0,
        // A week nobody came back in has no row, and must read as zero rather than vanish.
        retained: new Array(weeksBetween(row.start, lastWeek) + 1).fill(0),
        isBaseline: cohorts.size === 0,
      };
      cohorts.set(row.start, cohort);
    }

    cohort.retained[row.offset] = Number(row.active);

    if (row.offset === 0) {
      cohort.size = Number(row.active);
    }
  }

  return {
    weekly,
    monthly: periods('month'),
    cohorts: [...cohorts.values()],
    since: weekly[0]?.start ?? null,
  };
}
