import type { InsightsApp } from './apps';
import { DIMENSIONS } from './dimensions';
import { LIVE_MINUTES } from './periods';

/**
 * Every panel a view can show, in its default order and size. The page draws from this list and the
 * layout route checks against it. Panels named after a dimension list that dimension; the rest are
 * drawn by a component of their own.
 */
export const PANEL_SIZES = ['third', 'half', 'twoThirds', 'full'] as const;

export type PanelSize = (typeof PANEL_SIZES)[number];

export interface PanelDefinition {
  id: string;
  title: string;
  help: string;
  size: PanelSize;
  sizes: readonly PanelSize[];
}

export interface PanelPlacement {
  id: string;
  size: PanelSize;
  hidden: boolean;
}

const WIDE: readonly PanelSize[] = ['half', 'twoThirds', 'full'];

const SPECIAL = {
  versionHistory: {
    title: 'Version adoption',
    help: 'Users on each version over time. Each counts once per day, week or month, on the newest version they ran in it.',
    sizes: WIDE,
  },
  growth: {
    title: 'New and returning',
    help: 'Installs active each week or month of the last year. New means seen for the first time.',
    sizes: WIDE,
  },
  retention: {
    title: 'Retention',
    help: 'Of the installs first seen in a week, how many were active in each week after it.',
    sizes: ['twoThirds', 'full'],
  },
  hours: {
    title: 'When people are active',
    help: 'People active in each hour of the week, added up over the range, in your timezone.',
    sizes: WIDE,
  },
  live: {
    title: 'Latest activity',
    help: `What happened last, whatever the range and filters. Active now means seen in the last ${LIVE_MINUTES.website} minutes, or in the last ${LIVE_MINUTES.desktop} on the desktop, which reports once an hour.`,
    sizes: ['third', 'half', 'twoThirds'],
  },
  sessions: {
    title: 'Sessions',
    help: 'Newest first. Open one to see what happened in it, step by step.',
    sizes: ['twoThirds', 'full'],
  },
} satisfies Record<string, Omit<PanelDefinition, 'id' | 'size'>>;

/** The page has a component for each of these. */
export type SpecialPanelId = keyof typeof SPECIAL;

const DEFAULTS: Record<InsightsApp, [size: PanelSize, ...ids: string[]][]> = {
  website: [
    ['half', 'page', 'referrer'],
    ['third', 'channel', 'entry', 'event'],
    ['half', 'country', 'region'],
    ['third', 'device', 'browser', 'os'],
    ['twoThirds', 'hours'],
    ['third', 'live'],
    ['third', 'downloadPlacement', 'downloadOs', 'starPlacement'],
  ],
  desktop: [
    ['twoThirds', 'versionHistory'],
    ['third', 'version'],
    ['half', 'country', 'region'],
    ['third', 'agent', 'model', 'feature'],
    ['half', 'growth', 'hours'],
    ['third', 'os', 'osVersion', 'chip'],
    ['third', 'onboarding', 'update', 'error'],
    ['full', 'retention'],
    ['full', 'sessions'],
    ['half', 'event', 'live'],
  ],
  mobile: [
    ['twoThirds', 'versionHistory'],
    ['third', 'version'],
    ['half', 'country', 'region'],
    ['third', 'event', 'screen', 'prompt'],
    ['half', 'growth', 'hours'],
    ['third', 'os', 'osVersion', 'device'],
    ['third', 'paired', 'relay', 'notifications'],
    ['third', 'notification', 'attachment', 'live'],
    ['full', 'retention'],
    ['full', 'sessions'],
  ],
};

function definePanel(app: InsightsApp, id: string, size: PanelSize): PanelDefinition {
  if (Object.hasOwn(SPECIAL, id)) {
    return { id, size, ...SPECIAL[id as SpecialPanelId] };
  }

  const { label, help } = DIMENSIONS[app][id];

  return { id, size, title: label, help, sizes: PANEL_SIZES };
}

export const PANELS = Object.fromEntries(
  Object.entries(DEFAULTS).map(([app, rows]) => [
    app,
    rows.flatMap(([size, ...ids]) => ids.map(id => definePanel(app as InsightsApp, id, size))),
  ]),
) as Record<InsightsApp, PanelDefinition[]>;

export const getPanelsById = (app: InsightsApp) =>
  new Map(PANELS[app].map(panel => [panel.id, panel]));

/**
 * A saved layout as it applies today. A release can add, drop or resize panels without touching
 * what anyone saved: a panel that is gone is left out, one that is new takes its default place
 * after its default neighbor, and a size it no longer has falls back to the default.
 */
export function resolveLayout(app: InsightsApp, saved?: PanelPlacement[] | null): PanelPlacement[] {
  const panels = PANELS[app];
  const byId = getPanelsById(app);
  const seen = new Set<string>();
  const layout: PanelPlacement[] = [];

  for (const { id, size, hidden } of saved ?? []) {
    const panel = byId.get(id);

    if (panel && !seen.has(id)) {
      seen.add(id);
      layout.push({ id, size: panel.sizes.includes(size) ? size : panel.size, hidden });
    }
  }

  panels.forEach(({ id, size }, index) => {
    if (!seen.has(id)) {
      const before = layout.findIndex(placed => placed.id === panels[index - 1]?.id);

      seen.add(id);
      layout.splice(before + 1, 0, { id, size, hidden: false });
    }
  });

  return layout;
}
