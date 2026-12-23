import prisma from '@/lib/prisma';
import {
  bucketNameSQL,
  bucketSQL,
  getScope,
  type InsightsQuery,
  IS_CURRENT,
  joinPropertiesSQL,
  localTime,
  periodSQL,
  type QueryScope,
} from './scope';

export interface AppSessionTotals {
  /** Buckets keyed by local start. The empty key is the whole period. */
  current: Map<string, { sessions: number; median: number | null }>;
  previous: Map<string, { sessions: number; median: number | null }>;
}

/** On a phone, a break this long ends a session: the app is rarely closed, only left. */
export const MOBILE_SESSION_GAP = '30 minutes';

/**
 * Every event from a phone, numbered by the stretch of use it belongs to. A filter on a screen or a
 * version would cut one stretch into several, so here it only marks the events it keeps. A stretch
 * counts when it has one of them: `having bool_or(is_match)`.
 */
export const stretchesSQL = ({ from, whole, match }: QueryScope, columns: string[] = []) => `
        steps as (
          select ${[
            ...columns,
            'website_event.session_id',
            'website_event.created_at',
            `${IS_CURRENT} as current`,
            `${match ?? 'true'} as is_match`,
          ].join(', ')},
            website_event.created_at - lag(website_event.created_at) over (
              partition by website_event.session_id, ${IS_CURRENT}
              order by website_event.created_at) as pause
          from ${from}
          where ${whole}
        ),
        numbered as (
          select *, count(*) filter (where pause is null or pause > interval '${MOBILE_SESSION_GAP}')
            over (partition by session_id, current order by created_at) as number
          from steps
        )`;

/**
 * How many times the app was used, and for how long.
 *
 * Desktop: every launch is a session, and each launch reports how long the run before it lasted.
 * Mobile sends no such figure and stays open in the background for days, so a session is a stretch
 * of use without a 30 minute break, from its first event to its last.
 */
export async function getAppSessionTotals(query: InsightsQuery): Promise<AppSessionTotals> {
  const scope = getScope(query);
  const { ctes, from, where, params } = scope;
  const { unit } = query.range;

  // The filters sit in a `case`, which Postgres cannot see into, so that they do not decide how
  // launches and their properties are joined. It often expects a filter to leave a single launch,
  // and would then read both periods' properties again for every launch there really is.
  const sessions =
    query.app === 'desktop'
      ? `sessions as materialized (
          select ${IS_CURRENT} as current,
            ${bucketSQL(localTime('website_event.created_at'), unit)} as bucket,
            data.number_value::float8 as seconds
          from ${from}
          left ${joinPropertiesSQL(query.range, ['lastRunUptimeSeconds'])}
          where website_event.website_id = {{websiteId::uuid}}
            and website_event.event_name = 'app_launch'
            and ${periodSQL(query.range)}
            and case when ${where} then true end
        )`
      : `${stretchesSQL(scope)},
        sessions as materialized (
          select current,
            ${bucketSQL(localTime('min(created_at)'), unit)} as bucket,
            extract(epoch from max(created_at) - min(created_at))::float8 as seconds
          from numbered
          group by session_id, current, number
          having bool_or(is_match)
        )`;

  const rows: {
    current: boolean;
    bucket: string | null;
    sessions: bigint;
    median: number | null;
  }[] = await prisma.rawQuery(
    `
    with ${[...ctes, sessions].join(',\n')}
    select current, ${bucketNameSQL('bucket')} as bucket, count(*) as sessions,
      percentile_cont(0.5) within group (order by seconds) as median
    from sessions
    group by grouping sets ((current), (current, sessions.bucket))
    `,
    params,
    'getAppSessionTotals',
  );

  const result: AppSessionTotals = { current: new Map(), previous: new Map() };

  for (const row of rows) {
    result[row.current ? 'current' : 'previous'].set(row.bucket ?? '', {
      sessions: Number(row.sessions),
      median: row.median === null ? null : Math.round(Number(row.median)),
    });
  }

  return result;
}
