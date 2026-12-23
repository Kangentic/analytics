/**
 * The three things the dashboard reports on. Each id is shipped inside its client, so it never
 * changes. kangentic/scripts/setup.mjs declares the same ids to create the apps, and the two never
 * import each other: kangentic/test/insights.test.mjs fails if they drift apart.
 */
export const INSIGHTS_APPS = {
  website: {
    id: 'dd5df302-eeab-4900-a5c8-740900f9556c',
    name: 'Website',
  },
  desktop: {
    id: '7c1d6b0e-3f5a-4e2b-9a61-2d8c4f0b9e37',
    name: 'Desktop',
  },
  mobile: {
    id: 'e19c12ef-3990-42d6-b835-98ea37a5fdec',
    name: 'Mobile',
  },
} as const;

export type InsightsApp = keyof typeof INSIGHTS_APPS;

/**
 * Desktop history up to here was imported from the analytics before this one, which gave an install id
 * only to the stretch of use that began with a launch. Every later stretch counts as one more user, so
 * users read several times too high. Launches have their ids, so sessions and new users are sound.
 */
export const DESKTOP_IMPORT_ENDED_AT = '2026-12-06T15:21:00.000Z';

export const INSIGHTS_APP_KEYS = Object.keys(INSIGHTS_APPS) as [InsightsApp, ...InsightsApp[]];

export const DEFAULT_INSIGHTS_APP: InsightsApp = 'website';

/** Where the browser remembers the view it opened last, for the home page to open again. */
export const LAST_INSIGHTS_APP_KEY = 'insights.last-app';

/** Where the browser keeps the layout an account last had, to draw a page from at once. */
export const getLayoutKey = (app: InsightsApp) => `kangentic.insights.layout.${app}`;

export function isInsightsApp(value: unknown): value is InsightsApp {
  return typeof value === 'string' && Object.hasOwn(INSIGHTS_APPS, value);
}
