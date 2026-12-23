import clickhouse from '@/lib/clickhouse';
import { BREAKDOWN_FIELDS, EVENT_TYPE, FILTER_COLUMNS } from '@/lib/constants';
import { CLICKHOUSE, PRISMA, runQuery } from '@/lib/db';
import prisma from '@/lib/prisma';
import { getWildcardMatch } from '@/lib/search';
import type { QueryFilters } from '@/lib/types';

export interface GoalParameters {
  startDate: Date;
  endDate: Date;
  type: string;
  value: string;
}

export interface GoalResult {
  num: number;
  total: number;
}

export async function getGoal(
  ...args: [websiteId: string, params: GoalParameters, filters: QueryFilters]
): Promise<GoalResult> {
  const finalQuery = `
    select (select count(distinct session_id) from goal_events) as num,
      (select count(distinct session_id) from visits) as total`;

  return runQuery({
    [PRISMA]: () => relationalQuery(...args, finalQuery),
    [CLICKHOUSE]: () => clickhouseQuery(...args, finalQuery),
  }).then(results => results?.[0]);
}

// Visits are every session in range; goal_events are the events that match the goal.
async function relationalQuery(
  websiteId: string,
  parameters: GoalParameters,
  filters: QueryFilters,
  finalQuery: string,
): Promise<any[]> {
  const { startDate, endDate, type, value } = parameters;
  const { rawQuery, parseFilters } = prisma;
  const eventType = type === 'path' ? EVENT_TYPE.pageView : EVENT_TYPE.customEvent;
  const column = type === 'path' ? 'url_path' : 'event_name';

  const { operator, value: paramValue } = getWildcardMatch(value);

  const { filterQuery, dateQuery, joinSessionQuery, cohortQuery, queryParams } = parseFilters({
    ...filters,
    websiteId,
    value: paramValue,
    startDate,
    endDate,
    eventType,
  });

  const excludeEventTypeFilterQuery = filterQuery
    .split('\n')
    .filter(filter => !filter.includes('event_type'))
    .join('\n')
    .trim();

  return rawQuery(
    `
    WITH visits AS (
      select website_event.session_id, website_event.created_at
      from website_event
      ${cohortQuery}
      ${joinSessionQuery}
      where website_event.website_id = {{websiteId::uuid}}
      ${dateQuery}
      ${excludeEventTypeFilterQuery}
    )
    , goal_events AS (
      select website_event.session_id, website_event.created_at
      from website_event
      ${cohortQuery}
      ${joinSessionQuery}
      where website_event.website_id = {{websiteId::uuid}}
        and ${column} ${operator} {{value}}
        ${dateQuery}
        ${filterQuery}
    )
    ${finalQuery}
    `,
    queryParams,
  );
}

async function clickhouseQuery(
  websiteId: string,
  parameters: GoalParameters,
  filters: QueryFilters,
  finalQuery: string,
): Promise<any[]> {
  const { startDate, endDate, type, value } = parameters;
  const { rawQuery, parseFilters } = clickhouse;
  const eventType = type === 'path' ? EVENT_TYPE.pageView : EVENT_TYPE.customEvent;
  const column = type === 'path' ? 'url_path' : 'event_name';

  const { operator, value: paramValue } = getWildcardMatch(value);

  const { filterQuery, dateQuery, cohortQuery, queryParams } = parseFilters({
    ...filters,
    websiteId,
    value: paramValue,
    startDate,
    endDate,
    eventType,
  });

  const excludeEventTypeFilterQuery = filterQuery
    .split('\n')
    .filter(filter => !filter.includes('event_type'))
    .join('\n')
    .trim();

  return rawQuery(
    `
    WITH visits AS (
      select website_event.session_id as session_id, website_event.created_at as created_at,
        ${BREAKDOWN_FIELDS.map(field => `website_event.${FILTER_COLUMNS[field]} as ${FILTER_COLUMNS[field]}`).join(', ')}
      from website_event
      ${cohortQuery}
      where website_id = {websiteId:UUID}
        ${dateQuery}
        ${excludeEventTypeFilterQuery}
    ),
    goal_events AS (
      select website_event.session_id as session_id, website_event.created_at as created_at
      from website_event
      ${cohortQuery}
      where website_id = {websiteId:UUID}
        and ${column} ${operator} {value:String}
        ${dateQuery}
        ${filterQuery}
    )
    ${finalQuery}
    `,
    queryParams,
  );
}
