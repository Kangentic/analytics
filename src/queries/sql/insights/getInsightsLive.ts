import { INSIGHTS_APPS, type InsightsApp } from '@/lib/insights/apps';
import { countryLabel, eventLabel, valueLabel } from '@/lib/insights/labels';
import prisma from '@/lib/prisma';
import { VIEW_COLUMNS } from './scope';

/**
 * How recently someone must have been seen to count as here now. The desktop app reports about once
 * an hour while it runs, so five minutes would miss nearly everyone who has it open.
 */
export const LIVE_MINUTES: Record<InsightsApp, number> = { website: 5, desktop: 60, mobile: 5 };

const LATEST_EVENTS = 30;
const ROWS = 10;

export interface LiveRow {
  value: string | null;
  label: string;
  users: number;
}

export interface LiveEvent {
  at: string;
  /** The event's name, or null for a page or a screen. */
  name: string | null;
  label: string;
  /** The page, the screen, or the version the app was on. */
  where: string;
  /** The code, as everywhere else, and the name to read. */
  country: string | null;
  countryName: string | null;
}

export interface InsightsLive {
  minutes: number;
  users: number;
  countries: LiveRow[];
  /** Pages, screens or versions: whatever says most about where people are. */
  places: LiveRow[];
  events: LiveEvent[];
}

const PLACES: Record<InsightsApp, { dimension: string; column: string }> = {
  website: { dimension: 'page', column: VIEW_COLUMNS.website.page },
  desktop: { dimension: 'version', column: VIEW_COLUMNS.desktop.version },
  mobile: {
    dimension: 'screen',
    column: 'coalesce(website_event.page_title, website_event.url_path)',
  },
};

export async function getInsightsLive(app: InsightsApp, now = new Date()): Promise<InsightsLive> {
  const minutes = LIVE_MINUTES[app];
  const { dimension, column } = PLACES[app];
  const params = {
    websiteId: INSIGHTS_APPS[app].id,
    since: new Date(+now - minutes * 60 * 1000),
    // An event can carry a time of its own, and one from the future would stay the latest for years.
    now,
  };

  // The desktop's page views and heartbeats only say the app is still open. Leaving them out of the
  // latest events also drops page views, whose event_name is null.
  const [counts, events] = await Promise.all([
    prisma.rawQuery(
      `
      with newest as materialized (
        select distinct on (website_event.session_id) session.country,
          ${column} as place
        from website_event
        join session on session.session_id = website_event.session_id
        where website_event.website_id = {{websiteId::uuid}}
          and website_event.created_at between {{since}} and {{now}}
          and website_event.event_type in (1, 2)
        order by website_event.session_id, website_event.created_at desc
      )
      select 'users' as kind, null::text as value, count(*) as users from newest
      union all
      (select 'country', country, count(*) from newest group by country order by 3 desc, 2 limit ${ROWS})
      union all
      (select 'place', place, count(*) from newest group by place order by 3 desc, 2 limit ${ROWS})
      order by users desc, value
      `,
      params,
      'getInsightsLive',
    ),
    prisma.rawQuery(
      `
      select website_event.created_at, website_event.event_name, ${column} as place,
        session.country
      from (
        select session_id, created_at, event_name, url_path, page_title
        from website_event
        where website_id = {{websiteId::uuid}}
          and event_type in (1, 2)
          and created_at <= {{now}}
          ${app === 'desktop' ? `and event_name <> 'app_heartbeat'` : ''}
        order by created_at desc
        limit ${LATEST_EVENTS}
      ) website_event
      join session on session.session_id = website_event.session_id
      order by website_event.created_at desc
      `,
      params,
      'getInsightsLiveEvents',
    ),
  ]);

  const rows = (kind: string, id: string): LiveRow[] =>
    counts
      .filter(row => row.kind === kind)
      .map(({ value, users }) => ({ value, label: valueLabel(id, value), users: Number(users) }));

  return {
    minutes,
    users: Number(counts.find(row => row.kind === 'users')?.users ?? 0),
    countries: rows('country', 'country'),
    places: rows('place', dimension),
    events: events.map(({ created_at, event_name, place, country }) => ({
      at: new Date(created_at).toISOString(),
      name: event_name,
      label: event_name
        ? eventLabel(event_name)
        : app === 'mobile'
          ? 'Opened a screen'
          : 'Opened a page',
      where: place,
      country: country || null,
      countryName: country ? countryLabel(country) : null,
    })),
  };
}
