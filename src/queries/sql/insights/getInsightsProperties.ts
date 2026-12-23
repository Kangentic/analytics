import { DIMENSIONS } from '@/lib/insights/dimensions';
import prisma from '@/lib/prisma';
import { addBreakdownRow, type SummaryRow, sortBreakdowns } from './builder';
import {
  getScope,
  type InsightsQuery,
  joinPropertiesSQL,
  knownSQL,
  LAUNCH_COLUMNS,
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
  const { ctes, from, where, params } = getScope(
    { ...query, range: uncompared },
    { withLaunches: launchColumns.length > 0 },
  );

  const rows: SummaryRow[] = await prisma.rawQuery(
    `
    ${withSQL([
      ...ctes,
      ...(launchColumns.length
        ? [
            `people as materialized (
              select seen.session_id, ${launchColumns.map(id => `"${id}"`).join(', ')}
              from (
                select distinct website_event.session_id
                from ${from}
                where ${where} and website_event.event_type = 1
              ) seen
              left join launches on launches.session_id = seen.session_id
            )`,
          ]
        : []),
    ])}
    select wanted.id as kind, true as current, data.string_value as a, null::text as b,
      count(distinct website_event.session_id) as users, count(*) as count
    from ${from}
    ${joinPropertiesSQL(uncompared, [...new Set(properties.map(({ key }) => key))])}
    join (values ${properties
      .map(({ id, event, key }) => `('${id}', '${event}', '${key}')`)
      .join(', ')}) as wanted(id, event, key)
      on wanted.event = website_event.event_name and wanted.key = data.data_key
    where ${where}
      and website_event.event_name = any({{events}})
    group by 1, 3
    ${launchColumns
      .map(
        id => `union all
    select '${id}', true, ${knownSQL(`"${id}"`)}, null, count(*), count(*) from people group by 3`,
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
