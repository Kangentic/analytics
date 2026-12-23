import prisma from '@/lib/prisma';
import {
  addBreakdownRow,
  createSummaryBuilder,
  percent,
  type SummaryRow,
  sortBreakdowns,
} from './builder';
import {
  ARRIVAL_COLUMNS,
  bucketNameSQL,
  bucketSQL,
  CHANNEL,
  getScope,
  type InsightsQuery,
  IS_CURRENT,
  knownSQL,
  localTime,
  PAGE_VIEW,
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
  const { ctes, from, where, params } = getScope(query);
  const { unit } = query.range;
  const viewedIn = bucketSQL('local_at', unit);
  const person = (id: string) =>
    `select '${id}', true, ${knownSQL(id)}, null, count(*), null, null, null, null from people group by 3`;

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
      `visits as materialized (
        select current, session_id, visit_id,
          count(*) filter (where event_type = 1) as views,
          bool_or(event_type = 2) as clicked,
          min(local_at) as started_at,
          floor(extract(epoch from max(created_at) - min(created_at)))::float8 as seconds,
          ${ARRIVAL_COLUMNS}
        from events
        group by 1, 2, 3
        having count(*) filter (where event_type = 1) > 0
      )`,
      `people as materialized (
        select session.session_id, session.country, session.region, session.device,
          session.browser, session.os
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
    union all
    select 'page', true, url_path, null, count(distinct session_id), count(*), null, null, null
    from events where current and event_type = 1 group by url_path
    union all
    select 'referrer', true, referrer, null, count(distinct session_id), count(*), null, null, null
    from events where current and event_type = 1 and referrer <> '' group by referrer
    union all
    select 'event', true, event_name, null, count(distinct session_id), count(*), null, null, null
    from events where current and event_type = 2 group by event_name
    union all
    select 'entry', true, entry, null, count(distinct session_id), count(*), null, null, null
    from visits where current group by entry
    union all
    select 'channel', true, channel, null, count(distinct session_id), count(*), null, null, null
    from visits where current group by channel
    union all ${['country', 'region', 'device', 'browser', 'os'].map(person).join('\nunion all ')}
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
        help: 'Average time from the first event of a visit to its last. A visit of one page counts as zero.',
        unit: 'seconds',
      }),
    ],
    breakdowns: sortBreakdowns('website', summary.breakdowns),
    hours: summary.hours,
    versions: null,
  };
}
