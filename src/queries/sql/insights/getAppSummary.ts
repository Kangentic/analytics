import { DESKTOP_IMPORT_ENDED_AT, type InsightsApp } from '@/lib/insights/apps';
import { OTHER_VERSIONS } from '@/lib/insights/dimensions';
import prisma from '@/lib/prisma';
import {
  addBreakdownRow,
  breakdownSQL,
  createSummaryBuilder,
  percent,
  type SummaryRow,
  sortBreakdowns,
} from './builder';
import { getAppSessionTotals } from './getAppSessionTotals';
import {
  bucketNameSQL,
  bucketSQL,
  getScope,
  type InsightsQuery,
  IS_CURRENT,
  knownSQL,
  localTime,
  PAGE_VIEW,
  periodSQL,
  personColumns,
  VIEW_COLUMNS,
  withSQL,
} from './scope';
import type { InsightsMetric, InsightsSummary } from './types';

/** Headline shares: of everyone active in the period, how many did this at least once. */
const SHARES: Record<
  Exclude<InsightsApp, 'website'>,
  Pick<InsightsMetric, 'id' | 'label' | 'help' | 'better'>[]
> = {
  desktop: [
    {
      id: 'session_spawn',
      label: 'Ran an agent',
      help: 'Users who started at least one agent session, out of all active users.',
      better: 'higher',
    },
    {
      id: 'task_complete',
      label: 'Finished a task',
      help: 'Users who finished at least one task, out of all active users.',
      better: 'higher',
    },
    {
      id: 'app_error',
      label: 'Hit an error',
      help: 'Users whose app reported at least one error, out of all active users.',
      better: 'lower',
    },
  ],
  mobile: [
    {
      id: 'message_sent',
      label: 'Sent a message',
      help: 'Users who sent an agent at least one message, out of all active users.',
      better: 'higher',
    },
    {
      id: 'prompt_answered',
      label: 'Answered a prompt',
      help: 'Users who answered at least one agent prompt, out of all active users.',
      better: 'higher',
    },
    {
      id: 'task_created',
      label: 'Created a task',
      help: 'Users who created at least one task, out of all active users.',
      better: 'higher',
    },
  ],
};

/**
 * Versions drawn on their own in the adoption chart, the rest added up as one. Enough to cover a month
 * of frequent releases: the page shades them by age, not one by one.
 */
const CHARTED_VERSIONS = 16;

/**
 * Versions read one by one, the busiest first. More than are charted, since the newer of two as busy
 * is picked by its number, which the database cannot compare. Anyone can send events, so there is no
 * telling how many versions they name.
 */
const READ_VERSIONS = 100;

/** Everyone has one of these, so there is nothing to count but the people. */
const ONE_EACH = 'count(*), null::bigint';

const byVersion = new Intl.Collator('en', { numeric: true }).compare;

/**
 * An app's view in one read of the event table, plus one for its session lengths. The apps send a
 * page view about once an hour while they are open, so a user is a session with a page view, the
 * same as Umami's own count, and views themselves say nothing.
 */
export async function getAppSummary(
  query: InsightsQuery & { app: Exclude<InsightsApp, 'website'> },
): Promise<InsightsSummary> {
  const { app, range } = query;
  const { ctes, from, where, params } = getScope(query);
  const shares = SHARES[app];
  const charted = shares.map(({ id }) => id);
  const localAt = localTime('website_event.created_at');
  const bucket = bucketSQL(localAt, range.unit);
  const people = personColumns(app);

  const [rows, sessions]: [SummaryRow[], Awaited<ReturnType<typeof getAppSessionTotals>>] =
    await Promise.all([
      // The shares are of the people a period or a bucket counts, so 'did' leaves out whoever did
      // it there without a page view: views come about once an hour, and some hours have none.
      prisma.rawQuery(
        `
        ${withSQL([
          ...ctes,
          `views as materialized (
            select ${IS_CURRENT} as current, website_event.session_id, website_event.created_at,
              ${localAt} as local_at, ${bucket} as bucket,
              ${VIEW_COLUMNS[app].version} as version,
              website_event.url_path as screen, website_event.page_title as title
            from ${from}
            where ${where} and ${PAGE_VIEW}
          )`,
          `active as materialized (select distinct current, session_id, bucket from views)`,
          // Down to one row per person and event before anything is counted, and per bucket only for
          // the events that are charted. Grouped together with the page views, the same rows are too
          // many to sort in the memory a query is given, and it takes twice as long.
          `did as materialized (
            select ${IS_CURRENT} as current, website_event.session_id, website_event.event_name,
              case when website_event.event_name = any({{charted}}) then ${bucket} end as bucket,
              count(*) as count
            from ${from}
            where ${where} and website_event.event_type = 2
            group by 1, 2, 3, 4
          )`,
          `people as materialized (
            select newest.version, ${people.map(id => `session.${id}`).join(', ')}
            from (
              select distinct on (session_id) session_id, version
              from views where current
              order by session_id, created_at desc
            ) newest
            join session on session.session_id = newest.session_id
          )`,
          // An install can own several sessions, and is as old as the first of them.
          `installs as materialized (
            select distinct_id, min(created_at) as created_at from session
            where website_id = {{websiteId::uuid}} and distinct_id is not null
            group by distinct_id
          )`,
          // Everyone was new to the first week on record, which is the growth panel's rule as well.
          `known as materialized (
            select date_trunc('week', ${localTime('min(created_at)')}) + interval '7 days' as starts
            from installs
          )`,
          `ran as materialized (
            select distinct on (session_id, bucket) bucket, coalesce(version, '') as version
            from views where current
            order by session_id, bucket, created_at desc
          )`,
          `busiest as (
            select version from ran group by version
            order by count(*) desc, version desc limit ${READ_VERSIONS}
          )`,
        ])}
        select 'users' as kind, current, ${bucketNameSQL('bucket')} as a, null::text as b,
          count(distinct session_id) as users, null::numeric as count
        from active group by grouping sets ((current), (current, bucket))
        union all
        select 'did', current, null, event_name, count(distinct session_id), null
        from did where bucket is not null
          and (current, session_id) in (select current, session_id from active)
        group by current, event_name
        union all
        select 'did', current, ${bucketNameSQL('bucket')}, event_name, count(distinct session_id), null
        from did where bucket is not null
          and (current, session_id, bucket) in (select current, session_id, bucket from active)
        group by current, event_name, bucket
        union all
        select 'known', true, ${bucketNameSQL('starts')}, null, 0, null from known
        union all
        select 'new', current, ${bucketNameSQL('bucket')}, null, count(distinct install), null
        from (
          select installs.distinct_id as install, installs.created_at >= {{startDate}} as current,
            ${bucketSQL(localTime('installs.created_at'), range.unit)} as bucket
          from (select distinct session_id, current from active) active
          join session on session.session_id = active.session_id
          join installs on installs.distinct_id = session.distinct_id
            and (installs.created_at >= {{startDate}}) = active.current
          join known on ${localTime('installs.created_at')} >= known.starts
          where ${periodSQL(range, 'installs')}
        ) firsts
        group by grouping sets ((current), (current, bucket))
        union all
        select 'hours', true, extract(isodow from local_at)::text, extract(hour from local_at)::text,
          count(distinct session_id), null
        from views where current group by 3, 4
        union all
        select 'versions', true, ${bucketNameSQL('ran.bucket')}, busiest.version, count(*), null
        from ran left join busiest on busiest.version = ran.version
        group by ran.bucket, busiest.version
        ${[
          breakdownSQL('event', {
            value: 'event_name',
            counts: 'count(distinct session_id), sum(count)',
            from: 'did where current',
          }),
          ...(app === 'mobile'
            ? [
                breakdownSQL('screen', {
                  value: 'screen',
                  label: 'max(title)',
                  counts: 'count(distinct session_id), count(*)',
                  from: 'views where current',
                }),
              ]
            : []),
          breakdownSQL('version', { value: 'version', counts: ONE_EACH, from: 'people' }),
          ...people.map(id =>
            breakdownSQL(id, { value: knownSQL(id), counts: ONE_EACH, from: 'people' }),
          ),
        ]
          .map(breakdown => `union all ${breakdown}`)
          .join('\n')}
        `,
        { ...params, charted },
        'getAppSummary',
      ),
      getAppSessionTotals(query),
    ]);

  const summary = createSummaryBuilder(range);
  /** Null holds the versions that are not among the busiest, all as one. */
  const versionUsers = new Map<string | null, Map<string, number>>();
  /** Local time from which a new install can be told from one that was already here. */
  let knownFrom: string | null = null;

  for (const row of rows) {
    const users = Number(row.users);
    const count = Number(row.count ?? 0);

    switch (row.kind) {
      case 'users':
        summary.set('users', row, users);
        break;

      case 'new':
        summary.set('new', row, users);
        break;

      case 'known':
        knownFrom = row.a;
        break;

      case 'did':
        // How many people. The shares below divide by everyone active, once every row is in.
        summary.set(`did ${row.b}`, row, users);
        break;

      case 'hours':
        summary.addHour(row, users);
        break;

      case 'versions': {
        const series = versionUsers.get(row.b) ?? new Map<string, number>();
        versionUsers.set(row.b, series.set(row.a, users));
        break;
      }

      default:
        addBreakdownRow(summary.breakdowns, row, users, count);
    }
  }

  for (const current of [true, false]) {
    const buckets = (current ? range.buckets : range.previous?.buckets) ?? [];

    for (const bucketStart of [null, ...buckets]) {
      const at = { current, a: bucketStart };
      const everyone = summary.get('users', current, bucketStart);
      const used = sessions[current ? 'current' : 'previous'].get(bucketStart ?? '');

      // The range counts what is known of it. The period before does so only when all of it is,
      // since a change against half a period would be made up.
      const from = bucketStart ?? (current ? buckets.at(-1) : buckets[0]);
      const isKnown = knownFrom !== null && from >= knownFrom;

      summary.set('newUsers', at, isKnown ? summary.get('new', current, bucketStart) : null);
      summary.set('sessions', at, used?.sessions ?? 0);
      summary.set('sessionLength', at, used?.median ?? null);

      for (const { id } of shares) {
        summary.set(id, at, percent(summary.get(`did ${id}`, current, bucketStart), everyone));
      }
    }
  }

  const breakdowns = sortBreakdowns(app, summary.breakdowns);

  // Users on either side of the import's end are not counted alike, so a change between them would be
  // made up. The series stay, for the chart to draw beside its note.
  const importEnd = new Date(DESKTOP_IMPORT_ENDED_AT);
  const isAcrossImport =
    app === 'desktop' && range.previous?.startDate < importEnd && range.endDate > importEnd;
  const perUser = (metric: InsightsMetric): InsightsMetric =>
    isAcrossImport ? { ...metric, previous: null } : metric;

  return {
    metrics: [
      perUser(
        summary.metric({
          id: 'users',
          label: 'Active users',
          help:
            app === 'desktop'
              ? 'Installs that were open, each counted once. It reads too high up to December 6, 2026, since most of that imported history has no install ids and one install counts many times. A range is not compared across that date.'
              : 'Installs that were open, each counted once.',
        }),
      ),
      summary.metric({
        id: 'newUsers',
        label: 'New users',
        help: 'Installs seen for the first time. Not known before the first full week on record.',
      }),
      summary.metric({
        id: 'sessions',
        label: 'Sessions',
        help:
          app === 'desktop'
            ? 'Times the app was opened.'
            : 'Stretches of use. A break of 30 minutes starts a new one.',
      }),
      summary.metric({
        id: 'sessionLength',
        label: 'Session length',
        help:
          app === 'desktop'
            ? 'Median time the app stayed open. Each launch reports the run before it.'
            : 'Median time from the first event of a session to its last.',
        unit: 'seconds',
      }),
      ...shares.map(share => perUser(summary.metric({ ...share, unit: 'percent' }))),
    ],
    breakdowns,
    hours: summary.hours,
    versions: chartVersions(versionUsers, range.buckets),
  };
}

function chartVersions(versionUsers: Map<string | null, Map<string, number>>, buckets: string[]) {
  const sizes = [...versionUsers]
    .filter(([version]) => version !== null)
    .map(([version, users]) => ({
      version,
      size: [...users.values()].reduce((sum, count) => sum + count, 0),
    }));
  const charted = sizes
    // Between two as busy, the newer one, so that a chart read twice shows the same versions.
    .sort((first, second) => second.size - first.size || byVersion(second.version, first.version))
    .slice(0, CHARTED_VERSIONS)
    .map(({ version }) => version)
    .sort((first, second) => byVersion(second, first));
  const read = (version: string, bucket: string) => versionUsers.get(version)?.get(bucket) ?? 0;
  const others = [...versionUsers.keys()].filter(version => !charted.includes(version));

  return [
    ...charted.map(version => ({
      label: version || 'Not known',
      series: buckets.map(bucket => read(version, bucket)),
    })),
    ...(others.length
      ? [
          {
            label: OTHER_VERSIONS,
            series: buckets.map(bucket =>
              others.reduce((sum, version) => sum + read(version, bucket), 0),
            ),
          },
        ]
      : []),
  ];
}
