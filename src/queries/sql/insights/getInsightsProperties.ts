import { DIMENSIONS } from '@/lib/insights/dimensions';
import prisma from '@/lib/prisma';
import {
  addBreakdownRow,
  breakdownOrderSQL,
  breakdownSQL,
  MAX_BREAKDOWN_ROWS,
  type SummaryRow,
  sortBreakdowns,
} from './builder';
import {
  getScope,
  type InsightsQuery,
  joinPropertiesSQL,
  knownSQL,
  LAUNCH_COLUMNS,
  launchColumnsSQL,
  PAGE_VIEW,
  withSQL,
} from './scope';
import type { BreakdownRows } from './types';

/**
 * Every breakdown that lives in event properties, in one read. Asked for one by one, as Umami's
 * panels do, each repeats the same scan. Properties are the slowest thing the dashboard reads, so
 * they have a request of their own and never hold up the headline numbers.
 */
export async function getInsightsProperties(query: InsightsQuery): Promise<BreakdownRows> {
  const { app, range } = query;
  const launchColumns = Object.keys(LAUNCH_COLUMNS[app] ?? {});
  const properties = Object.entries(DIMENSIONS[app]).flatMap(([id, { scope, event, key }]) =>
    scope === 'did' && event && key ? [{ id, event, key }] : [],
  );
  // Nothing here is compared with the period before.
  const uncompared = { ...range, previous: null };
  const { ctes, from, where, params } = getScope({ ...query, range: uncompared });
  const users = 'count(distinct website_event.session_id)';

  const rows: SummaryRow[] = await prisma.rawQuery(
    `
    ${withSQL([
      ...ctes,
      ...(launchColumns.length
        ? [
            // Each person's newest launch, looked up for them alone. Over a day that reads a few
            // hundred rows, where sorting every launch of the last 90 days reads the whole table.
            // Someone with no launch stays not known, rather than a system without its version.
            `people as materialized (
              select seen.session_id,
                ${launchColumnsSQL(app)}
              from (
                select distinct website_event.session_id
                from ${from}
                where ${where} and ${PAGE_VIEW}
              ) seen
              left join lateral (
                select event_id from website_event
                where website_id = {{websiteId::uuid}} and session_id = seen.session_id
                  and event_name = 'app_launch'
                  and created_at between {{launchStartDate}} and {{endDate}}
                order by created_at desc limit 1
              ) launch on true
              left join session on session.session_id = seen.session_id
                and launch.event_id is not null
              left join event_data data on data.website_event_id = launch.event_id
              group by seen.session_id
            )`,
          ]
        : []),
    ])}
    select kind, true as current, a, null::text as b, users, count from (
    select wanted.id as kind, data.string_value as a, ${users} as users, count(*) as count,
      row_number() over (
        partition by wanted.id
        order by ${breakdownOrderSQL('data.string_value', users, 'count(*)')}) as place
    from ${from}
    ${joinPropertiesSQL(uncompared, [...new Set(properties.map(({ key }) => key))])}
    join (values ${properties
      .map(({ id, event, key }) => `('${id}', '${event}', '${key}')`)
      .join(', ')}) as wanted(id, event, key)
      on wanted.event = website_event.event_name and wanted.key = data.data_key
    where ${where}
      and website_event.event_name = any({{events}})
    group by 1, 2
    ) ranked where place <= ${MAX_BREAKDOWN_ROWS}
    ${launchColumns
      .map(
        id =>
          `union all ${breakdownSQL(id, {
            value: knownSQL(`"${id}"`),
            counts: 'count(*), count(*)',
            from: 'people',
          })}`,
      )
      .join('\n')}
    `,
    {
      ...params,
      events: properties.map(({ event }) => event),
    },
    'getInsightsProperties',
  );

  const breakdowns: BreakdownRows = {};

  for (const row of rows) {
    addBreakdownRow(breakdowns, row, Number(row.users), Number(row.count));
  }

  return sortBreakdowns(app, breakdowns);
}
