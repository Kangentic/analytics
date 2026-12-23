import { INSIGHTS_APPS, type InsightsApp } from '@/lib/insights/apps';
import { DIMENSIONS } from '@/lib/insights/dimensions';
import type { InsightsUnit } from '@/lib/insights/periods';
import type { InsightsRange } from '@/lib/insights/range';
import { getChannelSQL, PAID_OR_ORGANIC_SQL } from '../getChannelMetrics';

export interface InsightsQuery {
  app: InsightsApp;
  range: InsightsRange;
  /** Dimension id to the exact value to keep. Already checked against the app's dimensions. */
  filters: Record<string, string>;
}

export interface QueryScope {
  /** `with` entries the conditions refer to, each ready to be joined with commas. */
  ctes: string[];
  /** Everything after `from`: the event table, joined to its session when that is needed. */
  from: string;
  /** The app, the date range (and the one it is compared with) and every filter. */
  where: string;
  /**
   * The same, with every filter in a `case`, which Postgres cannot see into. For a query that joins
   * events to their properties: Postgres often expects a filter to leave a single person or event,
   * and then looks up the properties of each one there really is on its own, or reads whole periods
   * of them again for each. This way it joins them all at once, as it does with no filter. A rare
   * filter gains nothing from being rare, which costs far less than the other mistake.
   */
  guarded: string;
  /**
   * The same as `where` without the filters on a view, for a question about the whole visit or
   * session that the views they keep are part of.
   */
  whole: string;
  /** The filters on a view alone, or null when there are none. */
  match: string | null;
  params: Record<string, unknown>;
}

/** How far back to look for an install's newest launch: some people leave the app open for weeks. */
const LAUNCH_LOOKBACK_DAYS = 90;

export const PAGE_VIEW = 'website_event.event_type = 1';

export const CHANNEL = getChannelSQL(PAID_OR_ORGANIC_SQL);

const inOrder = (value: string) =>
  `array[to_char(created_at at time zone 'utc', 'YYYYMMDDHH24MISSUS'), event_id::text, ${value}]`;

/**
 * What a column holds on the first event of a group, or on the last, as text. Taking the first of an
 * array_agg reads the same, but keeps the whole group in memory, and a stranger decides how many
 * events one visit has.
 */
export const firstSQL = (value: string, filter = 'true') =>
  `(min(${inOrder(value)}) filter (where ${filter}))[3]`;
export const lastSQL = (value: string, filter = 'true') =>
  `(max(${inOrder(value)}) filter (where ${filter}))[3]`;

/**
 * Where a visit started and how it arrived, over its page views. The channel is the first page view
 * that says one: later pages in the same visit say nothing.
 */
export const ARRIVAL_COLUMNS = `
  ${firstSQL('url_path', 'event_type = 1')} as entry,
  coalesce(${firstSQL('channel', "event_type = 1 and channel <> ''")}, 'direct') as channel`;

/** Those columns for each visit, from every page view of it that the conditions keep. */
export const arrivalsSQL = (from: string, where: string) => `
      select session_id, visit_id, ${ARRIVAL_COLUMNS}
      from (
        select website_event.session_id, website_event.visit_id, website_event.created_at,
          website_event.event_id, website_event.event_type, website_event.url_path,
          ${CHANNEL} as channel
        from ${from}
        where ${where} and ${PAGE_VIEW}
      ) views
      group by session_id, visit_id`;

/** Columns of website_event that hold one of the app's dimensions. */
export const VIEW_COLUMNS: Record<InsightsApp, Record<string, string>> = {
  website: { page: 'website_event.url_path', referrer: 'website_event.referrer_domain' },
  desktop: { version: `ltrim(website_event.url_path, '/')` },
  mobile: { version: 'website_event.tag', screen: 'website_event.url_path' },
};

/** A value stored empty is not known either, and counts together with one never stored. */
export const knownSQL = (column: string) => `nullif(${column}, '')`;

/** The dimensions a person has one of: columns of session, each under its dimension's own id. */
export const personColumns = (app: InsightsApp) =>
  Object.keys(DIMENSIONS[app]).filter(id => DIMENSIONS[app][id].scope === 'person');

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
 *
 * Each period is read on its own. With an `or` between the two, Postgres looks neither up by its
 * dates in that index, and reads all the app ever sent. One range around both is no better once it
 * is long. The price is that Postgres can no longer look up one event's properties here, so it must
 * not take the events for a handful: it would read both periods again for each. A query that filters
 * the events it joins does so with `guarded`.
 */
export function joinPropertiesSQL(range: InsightsRange, keys: string[]) {
  const periods = ['created_at between {{startDate}} and {{endDate}}'];

  if (range.previous) {
    // The two can meet in an instant, and an event sent in it would be joined twice.
    periods.push(`created_at between {{previousStartDate}} and {{previousEndDate}}
          and created_at < {{startDate}}`);
  }

  return `join (${periods
    .map(
      period => `
        select website_event_id, data_key, string_value, number_value
        from event_data
        where website_id = {{websiteId::uuid}}
          and data_key in (${keys.map(key => `'${key}'`).join(', ')})
          and ${period}`,
    )
    .join('\n        union all')}
      ) data on data.website_event_id = website_event.event_id`;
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
export function getScope(
  { app, range, filters }: InsightsQuery,
  { withSession = false }: { withSession?: boolean } = {},
): QueryScope {
  const ctes: string[] = [];
  const conditions = [
    'website_event.website_id = {{websiteId::uuid}}',
    'website_event.event_type in (1, 2)',
    periodSQL(range),
  ];
  const site = conditions.join('\n and ');
  const siteConditions = conditions.length;
  // People in the period before may not have launched the app since, so their newest launch is
  // looked for from there.
  const earliest = range.previous?.startDate ?? range.startDate;
  const params: Record<string, unknown> = {
    websiteId: INSIGHTS_APPS[app].id,
    timezone: range.timezone,
    startDate: range.startDate,
    endDate: range.endDate,
    previousStartDate: range.previous?.startDate,
    previousEndDate: range.previous?.endDate,
    launchStartDate: new Date(+earliest - LAUNCH_LOOKBACK_DAYS * 24 * 60 * 60 * 1000),
  };
  const viewConditions: string[] = [];
  const visitConditions: string[] = [];
  let joinSession = withSession;
  let needsLaunches = false;

  for (const [id, value] of Object.entries(filters)) {
    const dimension = DIMENSIONS[app][id];
    const param = `filter_${id}`;
    params[param] = value;

    switch (dimension.scope) {
      case 'view':
        viewConditions.push(`${VIEW_COLUMNS[app][id]} = {{${param}}}`);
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
      select session_id, visit_id from (${arrivalsSQL('website_event', site)}
      ) visits
      where ${visitConditions.join(' and ')}
    )`);
    conditions.push(`(website_event.session_id, website_event.visit_id) in (
      select session_id, visit_id from arrivals)`);
  }

  const filtering = [...conditions.slice(siteConditions), ...viewConditions].join('\n and ');

  return {
    ctes,
    from: joinSession
      ? 'website_event join session on session.session_id = website_event.session_id'
      : 'website_event',
    where: [...conditions, ...viewConditions].join('\n and '),
    guarded: filtering ? `${site}\n and case when ${filtering} then true end` : site,
    whole: conditions.join('\n and '),
    match: viewConditions.length ? viewConditions.join(' and ') : null,
    params,
  };
}
