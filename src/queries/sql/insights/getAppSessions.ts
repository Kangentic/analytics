import { INSIGHTS_APPS, type InsightsApp } from '@/lib/insights/apps';
import { eventLabel, valueLabel } from '@/lib/insights/labels';
import prisma from '@/lib/prisma';
import { MOBILE_SESSION_GAP } from './getAppSessionTotals';
import { getScope, type InsightsQuery, VIEW_COLUMNS, withSQL } from './scope';

type AppWithSessions = Exclude<InsightsApp, 'website'>;

export interface AppSession {
  /** The id of the event that opened it. It says nothing about the install. */
  id: string;
  startedAt: string;
  seconds: number;
  /** False when only the last event is known: the app may have stayed open longer. */
  isExact: boolean;
  /** How the run ended, when the next launch said so. */
  ending: 'clean' | 'crashed' | null;
  version: string | null;
  system: string;
  country: string | null;
  region: string | null;
  place: string;
  events: number;
  agentSessions: number;
  tasks: number;
  errors: number;
}

export interface AppSessionEvent {
  at: string;
  name: string | null;
  label: string;
  /** What the event was about, from a short list of harmless properties. */
  details: { label: string; value: string }[];
}

export interface AppSessionTimeline {
  session: AppSession;
  events: AppSessionEvent[];
  /** True when the session holds more than we return. */
  isCut: boolean;
}

/**
 * The first events of a launch are queued while the app starts, and some reach us a moment before
 * the launch itself. They belong to the run that is starting, not to the one before it.
 */
const LAUNCH_BURST = '2 seconds';

const MAX_TIMELINE_EVENTS = 500;

/** Which event marks the work done in a session: agents on the desktop, messages from a phone. */
const WORK: Record<AppWithSessions, { started: string; finished: string }> = {
  desktop: { started: 'session_spawn', finished: 'task_complete' },
  mobile: { started: 'message_sent', finished: 'prompt_answered' },
};

/**
 * Properties worth showing, by key. Error messages, exit codes and paths stay out: this answer goes
 * to agents too.
 */
const DETAILS: Record<string, { label: string; dimension?: string; format?: 'seconds' }> = {
  agent: { label: 'Agent', dimension: 'agent' },
  model: { label: 'Model', dimension: 'model' },
  feature: { label: 'Feature', dimension: 'feature' },
  step: { label: 'Step', dimension: 'onboarding' },
  result: { label: 'Result', dimension: 'update' },
  source: { label: 'Source' },
  reason: { label: 'Reason' },
  kind: { label: 'Kind' },
  category: { label: 'Category' },
  permissionMode: { label: 'Permissions' },
  fromVersion: { label: 'From', dimension: 'version' },
  toVersion: { label: 'To', dimension: 'version' },
  durationSeconds: { label: 'Lasted', format: 'seconds' },
};

interface SessionRow {
  id: string;
  started_at: Date;
  last_at: Date;
  next_at: Date | null;
  uptime: number | null;
  ending: string | null;
  version: string | null;
  os: string | null;
  os_name: string | null;
  os_version: string | null;
  country: string | null;
  region: string | null;
  events: bigint;
  started: bigint;
  finished: bigint;
  errors: bigint;
}

function toSession(app: AppWithSessions, row: SessionRow): AppSession {
  const startedAt = new Date(row.started_at);
  const toLast = Math.max(0, (+new Date(row.last_at) - +startedAt) / 1000);
  const toNext = row.next_at ? (+new Date(row.next_at) - +startedAt) / 1000 : null;
  const uptime = row.uptime === null ? null : Number(row.uptime);
  // A second copy of the app can report a run that is not this one: longer than the time there was.
  const isExact = app === 'mobile' || (uptime !== null && toNext !== null && uptime <= toNext + 60);
  const system =
    app === 'mobile'
      ? [valueLabel('os', row.os), row.os_version].filter(Boolean).join(' ')
      : row.os_name
        ? valueLabel('osVersion', [row.os_name, row.os_version].filter(Boolean).join(' '))
        : valueLabel('os', row.os);

  return {
    id: row.id,
    startedAt: startedAt.toISOString(),
    seconds: Math.round(isExact && uptime !== null ? uptime : toLast),
    isExact,
    ending: row.ending === null ? null : row.ending === 'clean' ? 'clean' : 'crashed',
    version: row.version,
    system,
    country: row.country,
    region: row.region,
    place: row.region ? valueLabel('region', row.region) : valueLabel('country', row.country),
    events: Number(row.events),
    agentSessions: Number(row.started),
    tasks: Number(row.finished),
    errors: Number(row.errors),
  };
}

/**
 * `starts` holds the sessions wanted: id, session_id, started_at, and for a phone ended_at. This
 * adds when each ended and what happened in it, reading only those installs' events.
 */
function describeSessionsSQL(app: AppWithSessions) {
  const { started, finished } = WORK[app];

  return `
    select starts.id, starts.started_at, starts.version,
      session.os, session.country, session.region,
      launch.os_name, launch.os_version,
      next.created_at as next_at, ended.uptime, ended.ending,
      coalesce(activity.last_at, starts.started_at) as last_at,
      activity.events, activity.started, activity.finished, activity.errors
    from starts
    join session on session.session_id = starts.session_id
    left join lateral (
      select event_id, created_at from website_event
      where ${app === 'desktop' ? 'true' : 'false'}
        and website_id = {{websiteId::uuid}} and session_id = starts.session_id
        and event_name = 'app_launch' and created_at > starts.started_at
      order by created_at limit 1
    ) next on true
    left join lateral (
      select max(number_value) filter (where data_key = 'lastRunUptimeSeconds')::float8 as uptime,
        max(string_value) filter (where data_key = 'lastRunExit') as ending
      from event_data where website_event_id = next.event_id
    ) ended on true
    left join lateral (
      select max(string_value) filter (where data_key = 'osName') as os_name,
        max(string_value) filter (where data_key = 'osVersion') as os_version
      from event_data where website_event_id = starts.launch_id
    ) launch on true
    left join lateral (
      select max(created_at) as last_at,
        count(*) filter (where event_type = 2 and event_name <> 'app_heartbeat') as events,
        count(*) filter (where event_name = '${started}') as started,
        count(*) filter (where event_name = '${finished}') as finished,
        count(*) filter (where event_name = 'app_error') as errors
      from website_event
      where website_id = {{websiteId::uuid}} and session_id = starts.session_id
        and event_type in (1, 2)
        and created_at >= starts.started_at - interval '${app === 'desktop' ? LAUNCH_BURST : '0 seconds'}'
        and created_at < coalesce(next.created_at - interval '${LAUNCH_BURST}', starts.ended_at, 'infinity')
    ) activity on true
    order by starts.started_at desc, starts.id`;
}

export async function getAppSessions(
  query: InsightsQuery & { app: AppWithSessions },
  { limit, offset }: { limit: number; offset: number },
): Promise<{ sessions: AppSession[]; hasMore: boolean }> {
  const { app, range } = query;
  const { ctes, from, where, params } = getScope({ ...query, range: { ...range, previous: null } });
  const version = VIEW_COLUMNS[app].version;
  // One more than asked for, which says whether there is another page.
  const paging = `limit ${limit + 1} offset ${offset}`;

  const starts =
    app === 'desktop'
      ? [
          `starts as materialized (
            select website_event.event_id as id, website_event.event_id as launch_id,
              website_event.session_id, website_event.created_at as started_at,
              null::timestamptz as ended_at, ${version} as version
            from ${from}
            where ${where} and website_event.event_name = 'app_launch'
            order by website_event.created_at desc, website_event.event_id
            ${paging}
          )`,
        ]
      : [
          `steps as (
            select website_event.event_id, website_event.session_id, website_event.created_at,
              website_event.event_name, ${version} as version,
              website_event.created_at - lag(website_event.created_at) over (
                partition by website_event.session_id order by website_event.created_at) as pause
            from ${from}
            where ${where}
          )`,
          `numbered as (
            select *, count(*) filter (where pause is null or pause > interval '${MOBILE_SESSION_GAP}')
              over (partition by session_id order by created_at) as number
            from steps
          )`,
          `starts as materialized (
            select (array_agg(event_id order by created_at, event_id))[1] as id,
              (array_agg(event_id order by created_at desc) filter (where event_name = 'app_launch'))[1] as launch_id,
              session_id, min(created_at) as started_at,
              max(created_at) + interval '1 millisecond' as ended_at,
              (array_agg(version order by created_at desc))[1] as version
            from numbered
            group by session_id, number
            order by started_at desc, id
            ${paging}
          )`,
        ];

  const rows: SessionRow[] = await prisma.rawQuery(
    `${withSQL([...ctes, ...starts])} ${describeSessionsSQL(app)}`,
    params,
    'getAppSessions',
  );

  return {
    sessions: rows.slice(0, limit).map(row => toSession(app, row)),
    hasMore: rows.length > limit,
  };
}

/** One session, event by event. Null when no session of this app opens with that event. */
export async function getAppSessionTimeline(
  app: AppWithSessions,
  id: string,
): Promise<AppSessionTimeline | null> {
  const params = { websiteId: INSIGHTS_APPS[app].id, id };
  const version = VIEW_COLUMNS[app].version;

  // For a phone, the end is the last event before the first long break after this one.
  const starts =
    app === 'desktop'
      ? `starts as materialized (
          select event_id as id, event_id as launch_id, session_id, created_at as started_at,
            null::timestamptz as ended_at, ${version} as version
          from website_event
          where event_id = {{id::uuid}} and website_id = {{websiteId::uuid}}
            and event_name = 'app_launch'
        )`
      : `starts as materialized (
          select opening.event_id as id, opening.session_id, opening.created_at as started_at,
            opening.tag as version,
            (select later.event_id from website_event later
              where later.website_id = opening.website_id and later.session_id = opening.session_id
                and later.event_name = 'app_launch' and later.created_at <= opening.created_at + interval '1 minute'
              order by later.created_at desc limit 1) as launch_id,
            (select steps.created_at + interval '1 millisecond' from (
                select later.created_at,
                  lead(later.created_at) over (order by later.created_at) - later.created_at as pause
                from website_event later
                where later.website_id = opening.website_id
                  and later.session_id = opening.session_id
                  and later.created_at >= opening.created_at
              ) steps
              where steps.pause is null or steps.pause > interval '${MOBILE_SESSION_GAP}'
              order by steps.created_at limit 1) as ended_at
          from website_event opening
          where opening.event_id = {{id::uuid}} and opening.website_id = {{websiteId::uuid}}
        )`;

  const [row]: (SessionRow & { session_id: string })[] = await prisma.rawQuery(
    `with ${starts} ${describeSessionsSQL(app)}`,
    params,
    'getAppSessionTimeline',
  );

  if (!row) {
    return null;
  }

  const events = await prisma.rawQuery(
    `
    with opening as (
      select session_id, website_id from website_event
      where event_id = {{id::uuid}} and website_id = {{websiteId::uuid}}
    ),
    steps as materialized (
      select website_event.event_id, website_event.created_at, website_event.event_name,
        website_event.page_title, website_event.url_path
      from website_event
      join opening on opening.session_id = website_event.session_id
        and opening.website_id = website_event.website_id
      where website_event.event_type in (1, 2)
        and website_event.created_at between {{from}} and {{to}}
        ${
          app === 'desktop'
            ? `and website_event.event_type = 2 and website_event.event_name <> 'app_heartbeat'`
            : ''
        }
      order by website_event.created_at, website_event.event_id
      limit ${MAX_TIMELINE_EVENTS + 1}
    )
    select steps.created_at, steps.event_name, steps.page_title, steps.url_path,
      jsonb_object_agg(data.data_key, coalesce(data.number_value::float8::text, data.string_value))
        filter (where data.data_key is not null) as details
    from steps
    left join event_data data on data.website_event_id = steps.event_id
      and data.data_key = any({{keys}})
    group by steps.event_id, steps.created_at, steps.event_name, steps.page_title, steps.url_path
    order by steps.created_at, steps.event_id
    `,
    {
      ...params,
      keys: Object.keys(DETAILS),
      from: new Date(+new Date(row.started_at) - (app === 'desktop' ? 2000 : 0)),
      to: row.last_at,
    },
    'getAppSessionTimelineEvents',
  );

  return {
    session: toSession(app, row),
    isCut: events.length > MAX_TIMELINE_EVENTS,
    events: events.slice(0, MAX_TIMELINE_EVENTS).map(event => ({
      at: new Date(event.created_at).toISOString(),
      name: event.event_name,
      label: event.event_name ? eventLabel(event.event_name) : (event.page_title ?? event.url_path),
      details: Object.entries(DETAILS).flatMap(([key, { label, dimension, format }]) => {
        const value = event.details?.[key];

        return value === undefined || value === null || value === ''
          ? []
          : [
              {
                label,
                value:
                  format === 'seconds'
                    ? formatSeconds(Number(value))
                    : valueLabel(dimension ?? key, value),
              },
            ];
      }),
    })),
  };
}

function formatSeconds(seconds: number) {
  if (seconds < 60) {
    return `${Math.round(seconds)} s`;
  }

  const minutes = Math.round(seconds / 60);

  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
