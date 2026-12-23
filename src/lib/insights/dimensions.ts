import type { InsightsApp } from './apps';

/**
 * What the dashboard can break an app down by, and filter it by. One list for the queries, the
 * API, the agent tools and the page, so all four use the same names. No imports with side effects:
 * the page ships this file.
 *
 * `scope` says what a filter keeps:
 * - `view`: the page views (and events) that carry the value, as Umami's own filters do.
 * - `person`: everything from people with the value, which each has once (country, OS).
 * - `visit`: whole visits (how they arrived, where they started).
 * - `did`: everything from people who sent the event, with the value, in the range.
 * - `launch`: everything from installs whose newest launch carries the value.
 */
export type DimensionScope = 'view' | 'person' | 'visit' | 'did' | 'launch';

export interface Dimension {
  label: string;
  /** What the rows are, as the table's first column heading. */
  heading: string;
  scope: DimensionScope;
  /**
   * For `did`: the event, and the property whose values are the rows. Without them, the rows are
   * the event names themselves.
   */
  event?: string;
  key?: string;
  /** What `count` counts. Left out when only people are worth counting. */
  counts?: string;
  /** The rows are steps that follow each other, so they keep that order whatever their size. */
  isSequence?: boolean;
  help: string;
}

const COUNTRY: Dimension = {
  label: 'Countries',
  heading: 'Country',
  scope: 'person',
  help: 'From Cloudflare. Each person counts once.',
};

const REGION: Dimension = {
  label: 'Regions',
  heading: 'Region',
  scope: 'person',
  help: 'State or province, from Cloudflare. Each person counts once.',
};

const website: Record<string, Dimension> = {
  page: {
    label: 'Pages',
    heading: 'Page',
    scope: 'view',
    counts: 'Views',
    help: 'A visitor who reads several pages counts on each.',
  },
  entry: {
    label: 'Entry pages',
    heading: 'Page',
    scope: 'visit',
    counts: 'Visits',
    help: 'The first page of each visit.',
  },
  referrer: {
    label: 'Referrers',
    heading: 'Site',
    scope: 'view',
    counts: 'Views',
    help: 'Other sites that sent visitors.',
  },
  channel: {
    label: 'Channels',
    heading: 'Channel',
    scope: 'visit',
    counts: 'Visits',
    help: 'How each visit arrived: search, social, AI assistants, a link or directly.',
  },
  country: COUNTRY,
  region: REGION,
  device: {
    label: 'Devices',
    heading: 'Device',
    scope: 'person',
    help: 'Judged from the browser and the screen size.',
  },
  browser: {
    label: 'Browsers',
    heading: 'Browser',
    scope: 'person',
    help: 'What the browser says it is.',
  },
  os: {
    label: 'Operating systems',
    heading: 'System',
    scope: 'person',
    help: 'What the browser says it runs on. Windows means 10 or 11, which browsers do not tell apart.',
  },
  event: {
    label: 'Clicks',
    heading: 'Button or link',
    scope: 'did',
    counts: 'Clicks',
    help: 'Every tracked button and link.',
  },
  downloadPlacement: {
    label: 'Downloads by placement',
    heading: 'Placement',
    scope: 'did',
    event: 'download',
    key: 'placement',
    counts: 'Clicks',
    help: 'Where on the site people start a download.',
  },
  downloadOs: {
    label: 'Downloads by system',
    heading: 'System',
    scope: 'did',
    event: 'download',
    key: 'os',
    counts: 'Clicks',
    help: 'Which installer people pick.',
  },
  starPlacement: {
    label: 'Stars by placement',
    heading: 'Placement',
    scope: 'did',
    event: 'star-cta',
    key: 'placement',
    counts: 'Clicks',
    help: 'Where on the site people open the repository to star it.',
  },
};

const desktop: Record<string, Dimension> = {
  version: {
    label: 'Versions',
    heading: 'Version',
    scope: 'view',
    help: 'Each user counts once, on the newest version they ran in the range.',
  },
  osVersion: {
    label: 'OS versions',
    heading: 'System',
    scope: 'launch',
    help: "From each user's newest launch. Not known when the app has not restarted in 90 days.",
  },
  chip: {
    label: 'Chips',
    heading: 'Chip',
    scope: 'launch',
    help: "From each user's newest launch.",
  },
  os: {
    label: 'Operating systems',
    heading: 'System',
    scope: 'person',
    help: 'Each user counts once.',
  },
  country: COUNTRY,
  region: REGION,
  agent: {
    label: 'Agents',
    heading: 'Agent',
    scope: 'did',
    event: 'session_spawn',
    key: 'agent',
    counts: 'Sessions',
    help: 'Agent sessions started. One busy user can lead the count, so compare it with users.',
  },
  model: {
    label: 'Models',
    heading: 'Model',
    scope: 'did',
    event: 'session_exit',
    key: 'model',
    counts: 'Sessions',
    help: 'Agent sessions that ended, by the model they ran.',
  },
  feature: {
    label: 'Features',
    heading: 'Feature',
    scope: 'did',
    event: 'feature_used',
    key: 'feature',
    counts: 'Days',
    help: 'Counted at most once per user per day, so the count is days of use.',
  },
  onboarding: {
    label: 'Onboarding',
    heading: 'Step',
    scope: 'did',
    event: 'onboarding_milestone',
    key: 'step',
    isSequence: true,
    help: 'New users who reached each first.',
  },
  update: {
    label: 'Updates',
    heading: 'Result',
    scope: 'did',
    event: 'update_outcome',
    key: 'result',
    counts: 'Updates',
    help: 'Updates that were applied, or rolled back.',
  },
  error: {
    label: 'Errors',
    heading: 'Source',
    scope: 'did',
    event: 'app_error',
    key: 'source',
    counts: 'Errors',
    help: 'Reported errors, by the part of the app they came from.',
  },
  event: {
    label: 'All events',
    heading: 'Event',
    scope: 'did',
    counts: 'Events',
    help: 'Everything the app reports.',
  },
};

const mobile: Record<string, Dimension> = {
  version: {
    label: 'Versions',
    heading: 'Version',
    scope: 'view',
    help: 'Each user counts once, on the newest version they ran in the range.',
  },
  screen: {
    label: 'Screens',
    heading: 'Screen',
    scope: 'view',
    counts: 'Views',
    help: 'A user who opens several screens counts on each.',
  },
  osVersion: {
    label: 'OS versions',
    heading: 'System',
    scope: 'launch',
    help: "From each user's newest launch.",
  },
  os: {
    label: 'Operating systems',
    heading: 'System',
    scope: 'person',
    help: 'iPhone and iPad both read as iOS.',
  },
  device: {
    label: 'Devices',
    heading: 'Device',
    scope: 'person',
    help: 'Phone or tablet, from the screen size.',
  },
  country: COUNTRY,
  region: REGION,
  paired: {
    label: 'Paired to a desktop',
    heading: 'State',
    scope: 'launch',
    help: "Whether the phone was paired at each user's newest launch.",
  },
  notifications: {
    label: 'Background notifications',
    heading: 'Setting',
    scope: 'launch',
    help: "How the phone hears from the desktop, at each user's newest launch.",
  },
  relay: {
    label: 'Relay',
    heading: 'Relay',
    scope: 'did',
    event: 'paired',
    key: 'relay',
    counts: 'Pairings',
    help: 'Our relay, or one people host themselves.',
  },
  prompt: {
    label: 'Prompts answered',
    heading: 'Kind',
    scope: 'did',
    event: 'prompt_answered',
    key: 'kind',
    counts: 'Prompts',
    help: 'Agent prompts answered from the phone.',
  },
  attachment: {
    label: 'Attachments',
    heading: 'Source',
    scope: 'did',
    event: 'attachment_sent',
    key: 'source',
    counts: 'Attachments',
    help: 'Where an attachment came from.',
  },
  notification: {
    label: 'Notifications opened',
    heading: 'Category',
    scope: 'did',
    event: 'notification_opened',
    key: 'category',
    counts: 'Opened',
    help: 'Notifications people tapped.',
  },
  event: {
    label: 'Actions',
    heading: 'Action',
    scope: 'did',
    counts: 'Times',
    help: 'Everything people do from the phone.',
  },
};

export const DIMENSIONS: Record<InsightsApp, Record<string, Dimension>> = {
  website,
  desktop,
  mobile,
};

/** Rows kept per breakdown, the largest. Nobody reads past this, and anyone can make up more. */
export const MAX_BREAKDOWN_ROWS = 500;

/** What the versions a chart does not draw apart are called together. */
export const OTHER_VERSIONS = 'Other versions';

/** Every dimension id in any app: the filters a request may carry. */
export const DIMENSION_IDS = [
  ...new Set(Object.values(DIMENSIONS).flatMap(dimensions => Object.keys(dimensions))),
];

/** Read from event properties, so /properties answers them. The rest come with /summary. */
export function isPropertyDimension({ scope, key }: Dimension) {
  return scope === 'launch' || (scope === 'did' && Boolean(key));
}
