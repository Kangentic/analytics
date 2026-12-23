import { INSIGHTS_APPS, type InsightsApp } from '@/lib/insights/apps';
import { DIMENSIONS } from '@/lib/insights/dimensions';
import type { InsightsUnit } from '@/lib/insights/periods';
import type { InsightsRange } from '@/lib/insights/range';
import { getChannelSQL } from '../getChannelMetrics';

export interface InsightsQuery {
  app: InsightsApp;
  range: InsightsRange;
  /** Dimension id to the exact value to keep. Already checked against the app's dimensions. */
  filters: Record<string, string>;
}

export interface QueryScope {
  /** `with` entries the conditions refer to, each ready to be joined with commas. */
  ctes: string[];
  /** Everything after `from`: the event table, joined to its session when a filter needs it. */
  from: string;
  /** The app, the date range (and the one it is compared with) and every filter. */
  where: string;
  params: Record<string, unknown>;
}

/** How far back to look for an install's newest launch: some people leave the app open for weeks. */
const LAUNCH_LOOKBACK_DAYS = 90;

export const PAGE_VIEW = 'website_event.event_type = 1';

export const PAID_OR_ORGANIC = `case
    when website_event.utm_medium like 'p%'
      or website_event.utm_medium like '%ppc%'
      or website_event.utm_medium like '%retargeting%'
      or website_event.utm_medium like '%paid%'
    then 'paid' else 'organic' end`;

export const CHANNEL = getChannelSQL(PAID_OR_ORGANIC);

/**
 * Where a visit started and how it arrived, over its page views. The channel is the first page view
 * that says one: later pages in the same visit say nothing.
 */
export const ARRIVAL_COLUMNS = `
  (array_agg(url_path order by created_at, event_id) filter (where event_type = 1))[1] as entry,
  coalesce(
    (array_agg(channel order by created_at, event_id) filter (where event_type = 1 and channel <> ''))[1],
    'direct') as channel`;

/** Columns of website_event that hold one of the app's dimensions. */
export const VIEW_COLUMNS: Record<InsightsApp, Record<string, string>> = {
  website: { page: 'website_event.url_path', referrer: 'website_event.referrer_domain' },
  desktop: { version: `ltrim(website_event.url_path, '/')` },
  mobile: { version: 'website_event.tag', screen: 'website_event.url_path' },
};

/** A value stored empty is not known either, and counts together with one never stored. */
export const knownSQL = (column: string) => `nullif(${column}, '')`;

export const PERSON_COLUMNS = ['country', 'region', 'os', 'device', 'browser'] as const;

/**
 * What a launch says about its install, from the properties of the launch event. macOS is grouped by
 * major version, since every machine is on some minor release of one; Windows keeps its build
 * number, which is what tells 10 from 11.
 */
export const LAUNCH_COLUMNS: Partial<Record<InsightsApp, Record<string, string>>> = {
  desktop: {
    osVersion: `case
      when max(data.string_value) filter (where data.data_key = 'osName') = 'macOS'
        then 'macOS ' || split_part(max(data.string_value) filter (where data.data_key = 'osVersion'), '.', 1)
      else trim(concat(
        max(data.string_value) filter (where data.data_key = 'osName'), ' ',
        max(data.string_value) filter (where data.data_key = 'osVersion')))
      end`,
    chip: `max(data.string_value) filter (where data.data_key = 'arch')`,
  },
  mobile: {
    osVersion: `trim(concat(
      case max(session.os) when 'Android OS' then 'Android' else max(session.os) end, ' ',
      split_part(max(data.string_value) filter (where data.data_key = 'osVersion'), '.', 1)))`,
    paired: `max(data.string_value) filter (where data.data_key = 'paired')`,
    notifications: `max(data.string_value) filter (where data.data_key = 'notifications')`,
  },
};

/** Local time, so buckets fall on the viewer's hours and days. */
export const localTime = (column: string) => `${column} at time zone {{timezone}}`;

/**
 * A timestamp until the last step of a query, where bucketNameSQL turns it into the name the range
 * has for it: text takes longer to group and sort. `unit` is one of our own, never request text.
 */
export const bucketSQL = (local: string, unit: InsightsUnit) => `date_trunc('${unit}', ${local})`;

export const bucketNameSQL = (bucket: string) => `to_char(${bucket}, 'YYYY-MM-DD"T"HH24:MI')`;

export const IS_CURRENT = 'website_event.created_at >= {{startDate}}';

export const withSQL = (ctes: string[]) => (ctes.length ? `with ${ctes.join(',\n')}` : '');

/** The range and the one it is compared with, on any table that has the app and the time. */
export function periodSQL(range: InsightsRange, table = 'website_event') {
  const current = `${table}.created_at between {{startDate}} and {{endDate}}`;

  return range.previous
    ? `(${current} or ${table}.created_at between {{previousStartDate}} and {{previousEndDate}})`
    : current;
}

/**
 * Joins the events of a query to one or more of their properties. The keys are written into the
 * text, and the app and the dates repeated for event_data, so that Postgres can answer from
 * event_data_insights_idx: that index holds only the keys the dashboard reads, and spares it a scan
 * of a table far larger than the memory it has. Keys come from our own lists, never a request.
 */
export function joinPropertiesSQL(range: InsightsRange, keys: string[]) {
  return `join event_data data on data.website_event_id = website_event.event_id
      and data.website_id = {{websiteId::uuid}}
      and data.data_key in (${keys.map(key => `'${key}'`).join(', ')})
      and ${periodSQL(range, 'data')}`;
}

export const launchColumnsSQL = (app: InsightsApp) =>
  Object.entries(LAUNCH_COLUMNS[app] ?? {})
    .map(([id, sql]) => `${sql} as "${id}"`)
    .join(',\n      ');

/** Each install's newest launch and what it says, one row per session, for a filter to pick from. */
function launchesCTE(app: InsightsApp) {
  return `launches as materialized (
    select launch.session_id,
      ${launchColumnsSQL(app)}
    from (
      select distinct on (website_event.session_id) website_event.session_id, website_event.event_id
      from website_event
      where website_event.website_id = {{websiteId::uuid}}
        and website_event.event_name = 'app_launch'
        and website_event.created_at between {{launchStartDate}} and {{endDate}}
      order by website_event.session_id, website_event.created_at desc
    ) launch
    join session on session.session_id = launch.session_id
    join event_data data on data.website_event_id = launch.event_id
    group by launch.session_id
  )`;
}

/**
 * Turns the range and the filters into SQL every dashboard query shares, so a filter means the
 * same thing in every panel. Values are always parameters; only dimension ids, which come from our
 * own list, reach the text.
 */
export function getScope({ app, range, filters }: InsightsQuery): QueryScope {
  const ctes: string[] = [];
  const conditions = [
    'website_event.website_id = {{websiteId::uuid}}',
    'website_event.event_type in (1, 2)',
    periodSQL(range),
  ];
  const site = conditions.join('\n and ');
  const params: Record<string, unknown> = {
    websiteId: INSIGHTS_APPS[app].id,
    timezone: range.timezone,
    startDate: range.startDate,
    endDate: range.endDate,
    previousStartDate: range.previous?.startDate,
    previousEndDate: range.previous?.endDate,
    launchStartDate: new Date(+range.startDate - LAUNCH_LOOKBACK_DAYS * 24 * 60 * 60 * 1000),
  };
  const visitConditions: string[] = [];
  let joinSession = false;
  let needsLaunches = false;

  for (const [id, value] of Object.entries(filters)) {
    const dimension = DIMENSIONS[app][id];
    const param = `filter_${id}`;
    params[param] = value;

    switch (dimension.scope) {
      case 'view':
        conditions.push(`${VIEW_COLUMNS[app][id]} = {{${param}}}`);
        break;

      case 'person':
        joinSession = true;
        conditions.push(`session.${id} = {{${param}}}`);
        break;

      case 'visit':
        visitConditions.push(`${id} = {{${param}}}`);
        break;

      case 'launch':
        needsLaunches = true;
        conditions.push(`website_event.session_id in (
          select session_id from launches where "${id}" = {{${param}}})`);
        break;

      case 'did': {
        const { event, key } = dimension;

        if (event) {
          params[`${param}_event`] = event;
        }

        // Judged in each period on its own: people who did it then, against people who do it now.
        ctes.push(`did_${id} as materialized (
          select distinct website_event.session_id, ${IS_CURRENT} as current
          from website_event
          ${event ? `${joinPropertiesSQL(range, [key])} and data.string_value = {{${param}}}` : ''}
          where ${site}
            and website_event.event_name = {{${event ? `${param}_event` : param}}}
        )`);
        conditions.push(`(website_event.session_id, ${IS_CURRENT}) in (
          select session_id, current from did_${id})`);
        break;
      }
    }
  }

  if (needsLaunches) {
    ctes.unshift(launchesCTE(app));
  }

  if (visitConditions.length) {
    ctes.push(`arrivals as materialized (
      select session_id, visit_id from (
        select session_id, visit_id, ${ARRIVAL_COLUMNS}
        from (
          select website_event.session_id, website_event.visit_id, website_event.created_at,
            website_event.event_id, website_event.event_type, website_event.url_path,
            ${CHANNEL} as channel
          from website_event
          where ${site} and ${PAGE_VIEW}
        ) views
        group by session_id, visit_id
      ) visits
      where ${visitConditions.join(' and ')}
    )`);
    conditions.push(`(website_event.session_id, website_event.visit_id) in (
      select session_id, visit_id from arrivals)`);
  }

  return {
    ctes,
    from: joinSession
      ? 'website_event join session on session.session_id = website_event.session_id'
      : 'website_event',
    where: conditions.join('\n and '),
    params,
  };
}
