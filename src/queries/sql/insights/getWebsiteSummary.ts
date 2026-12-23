import prisma from '@/lib/prisma';
import {
  addBreakdownRow,
  breakdownSQL,
  createSummaryBuilder,
  percent,
  type SummaryRow,
  sortBreakdowns,
} from './builder';
import {
  ARRIVAL_COLUMNS,
  arrivalsSQL,
  bucketNameSQL,
  bucketSQL,
  CHANNEL,
  getScope,
  type InsightsQuery,
  IS_CURRENT,
  knownSQL,
  localTime,
  PAGE_VIEW,
  personColumns,
} from './scope';
import type { InsightsSummary } from './types';

interface WebsiteRow extends SummaryRow {
  visits: bigint | null;
  bounces: bigint | null;
  seconds: number | null;
}

/**
 * The whole website view in one read of the event table: totals, the chart, and every breakdown,
 * with the period it is compared with. The totals follow getWebsiteStats, so they match Umami's own
 * pages: a visit needs a page view, and it bounced if it had one page view and no tracked click.
 */
export async function getWebsiteSummary(query: InsightsQuery): Promise<InsightsSummary> {
  const { ctes, from, where, whole, match, params } = getScope(query);
  const { unit } = query.range;
  const viewedIn = bucketSQL('local_at', unit);
  const people = personColumns('website');
  const views = 'events where current and event_type = 1';
  const counts = 'count(distinct session_id), count(*), null, null, null';

  const rows: WebsiteRow[] = await prisma.rawQuery(
    `
    with ${[
      ...ctes,
      `events as materialized (
        select ${IS_CURRENT} as current, website_event.session_id, website_event.visit_id,
          website_event.event_id, website_event.created_at,
          ${localTime('website_event.created_at')} as local_at,
          website_event.event_type, website_event.event_name, website_event.url_path,
          nullif(website_event.referrer_domain, regexp_replace(website_event.hostname, '^www.', '')) as referrer,
          case when ${PAGE_VIEW} then ${CHANNEL} end as channel
        from ${from}
        where ${where}
      )`,
      // A filter on a page or a referrer keeps some views of a visit, but how it arrived is a matter
      // of all of them.
      ...(match
        ? [
            `origins as materialized (${arrivalsSQL(
              from,
              `${whole} and (website_event.session_id, website_event.visit_id) in (
                select session_id, visit_id from events)`,
            )}
            )`,
          ]
        : []),
      `visits as materialized (
        select current, session_id, visit_id,
          count(*) filter (where event_type = 1) as views,
          bool_or(event_type = 2) as clicked,
          min(local_at) as started_at,
          floor(extract(epoch from max(created_at) - min(created_at)))::float8 as seconds,
          ${match ? 'max(origins.entry) as entry, max(origins.channel) as channel' : ARRIVAL_COLUMNS}
        from events ${match ? 'join origins using (session_id, visit_id)' : ''}
        group by 1, 2, 3
        having count(*) filter (where event_type = 1) > 0
      )`,
      `people as materialized (
        select ${people.map(id => `session.${id}`).join(', ')}
        from (select distinct session_id from visits where current) seen
        join session on session.session_id = seen.session_id
      )`,
    ].join(',\n')}
    select 'visits' as kind, current, ${bucketNameSQL('bucket')} as a, null::text as b,
      count(distinct session_id) as users, sum(views) as count, count(*) as visits,
      count(*) filter (where views = 1 and not clicked) as bounces, sum(seconds) as seconds
    from (select *, ${bucketSQL('started_at', unit)} as bucket from visits) visits
    group by grouping sets ((current), (current, bucket))
    union all
    select 'views', current, ${bucketNameSQL(viewedIn)}, null,
      count(distinct session_id), count(*), null, null, null
    from events where event_type = 1 group by current, ${viewedIn}
    union all
    select 'hours', true, extract(isodow from local_at)::text, extract(hour from local_at)::text,
      count(distinct session_id), null, null, null, null
    from events where current and event_type = 1 group by 3, 4
    ${[
      breakdownSQL('page', { value: 'url_path', counts, from: views }),
      breakdownSQL('referrer', {
        value: 'referrer',
        counts,
        from: `${views} and referrer <> ''`,
      }),
      breakdownSQL('event', {
        value: 'event_name',
        counts,
        from: 'events where current and event_type = 2',
      }),
      breakdownSQL('entry', { value: 'entry', counts, from: 'visits where current' }),
      breakdownSQL('channel', { value: 'channel', counts, from: 'visits where current' }),
      ...people.map(id =>
        breakdownSQL(id, {
          value: knownSQL(id),
          counts: 'count(*), null::bigint, null, null, null',
          from: 'people',
        }),
      ),
    ]
      .map(breakdown => `union all ${breakdown}`)
      .join('\n')}
    `,
    params,
    'getWebsiteSummary',
  );

  const summary = createSummaryBuilder(query.range);

  for (const row of rows) {
    const users = Number(row.users);
    const count = Number(row.count ?? 0);

    switch (row.kind) {
      case 'visits': {
        const visits = Number(row.visits);
        // The period's own total has no bucket. Visitors and views come from here only for it:
        // a visit that crosses midnight belongs to the day it started, but its views do not.
        if (row.a === null) {
          summary.set('visitors', row, users);
          summary.set('views', row, count);
        }
        summary.set('visits', row, visits);
        summary.set('bounceRate', row, percent(Number(row.bounces), visits));
        summary.set('visitDuration', row, visits ? Math.round(Number(row.seconds) / visits) : null);
        break;
      }

      case 'views':
        summary.set('visitors', row, users);
        summary.set('views', row, count);
        break;

      case 'hours':
        summary.addHour(row, users);
        break;

      default:
        addBreakdownRow(summary.breakdowns, row, users, count);
    }
  }

  return {
    metrics: [
      summary.metric({
        id: 'visitors',
        label: 'Visitors',
        help: 'People who opened a page, each counted once. There are no cookies, so a new address or browser version counts as someone new.',
      }),
      summary.metric({
        id: 'views',
        label: 'Page views',
        help: 'Pages opened, counting every time.',
      }),
      summary.metric({
        id: 'visits',
        label: 'Visits',
        help: 'Times people came by. A visit covers one clock hour.',
      }),
      summary.metric({
        id: 'bounceRate',
        label: 'Bounce rate',
        help: 'Visits that saw one page and clicked nothing we track.',
        unit: 'percent',
        better: 'lower',
      }),
      summary.metric({
        id: 'visitDuration',
        label: 'Visit time',
        help: 'Average time from the first event of a visit to its last. A visit with a single event counts as zero.',
        unit: 'seconds',
      }),
    ],
    breakdowns: sortBreakdowns('website', summary.breakdowns),
    hours: summary.hours,
    versions: null,
  };
}
