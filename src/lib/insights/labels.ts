import { BROWSERS } from '@/lib/constants';
import regionNames from '../../../public/iso-3166-2.json';

/**
 * The words for stored values. Named on the server, so the page and an agent read the same ones
 * and the page carries no lookup tables. A value with no entry here is tidied up, never hidden:
 * the apps add events and features without asking us.
 */
const EVENTS: Record<string, string> = {
  app_close: 'Closed the app',
  app_error: 'Hit an error',
  app_heartbeat: 'Still running',
  app_launch: 'Opened the app',
  attachment_sent: 'Sent an attachment',
  board_snapshot: 'Board size',
  browser_capture_unavailable: 'Browser capture unavailable',
  'demo-back': 'Left the demo',
  'demo-open-full': 'Opened the demo full size',
  'demo-take-control': 'Took control of the demo',
  'appstore-badge': 'App Store badge',
  'playstore-badge': 'Play Store badge',
  'star-cta': 'Star button',
  download: 'Download',
  feature_first_use: 'First use of a feature',
  feature_used: 'Used a feature',
  first_launch: 'First launch',
  foreign_minidump_dropped: 'Dropped a crash report from another app',
  gpu_process_gone: 'Graphics process stopped',
  leftover_processes: 'Cleaned up leftover processes',
  message_sent: 'Sent a message',
  mobile_bridge_forced_redial: 'Phone bridge reconnected',
  notification_opened: 'Opened a notification',
  onboarding_milestone: 'Reached an onboarding step',
  paired: 'Paired a desktop',
  project_create: 'Created a project',
  project_move: 'Moved a project',
  project_relocate: 'Relocated a project',
  prompt_answered: 'Answered a prompt',
  session_exit: 'Agent session ended',
  session_spawn: 'Started an agent session',
  settings_snapshot: 'Settings in use',
  spawn_failed: 'Agent failed to start',
  task_complete: 'Finished a task',
  task_created: 'Created a task',
  task_moved: 'Moved a task',
  transient_session_spawn: 'Opened a command terminal',
  update_outcome: 'Updated the app',
  utility_worker_crashed: 'Background worker crashed',
};

const AGENTS: Record<string, string> = {
  aider: 'Aider',
  antigravity: 'Antigravity CLI',
  claude: 'Claude Code',
  codex: 'Codex CLI',
  copilot: 'GitHub Copilot CLI',
  cursor: 'Cursor CLI',
  droid: 'Droid',
  gemini: 'Gemini CLI',
  goose: 'Goose CLI',
  grok: 'Grok Build',
  kilo: 'Kilo CLI',
  kimi: 'Kimi Code',
  ollama: 'Ollama',
  opencode: 'OpenCode',
  qwen: 'Qwen Code',
  warp: 'Oz CLI',
};

const CHANNELS: Record<string, string> = {
  affiliate: 'Affiliate',
  direct: 'Direct',
  email: 'Email',
  llm: 'AI assistants',
  organicSearch: 'Search',
  organicShopping: 'Shopping',
  organicSocial: 'Social',
  organicVideo: 'Video',
  paidAds: 'Paid ads',
  paidSearch: 'Paid search',
  paidShopping: 'Paid shopping',
  paidSocial: 'Paid social',
  paidVideo: 'Paid video',
  referral: 'Links from other sites',
  sms: 'Text message',
};

const VALUES: Record<string, Record<string, string>> = {
  event: EVENTS,
  agent: AGENTS,
  browser: { ...BROWSERS, ios: 'Safari (iOS)' },
  channel: CHANNELS,
  chip: { arm64: 'ARM (arm64)', x64: 'Intel or AMD (x64)' },
  device: { desktop: 'Desktop', laptop: 'Laptop', mobile: 'Phone', tablet: 'Tablet' },
  downloadOs: { mac: 'macOS', macos: 'macOS', windows: 'Windows', linux: 'Linux' },
  feature: {
    mcp_server: 'MCP server',
    mobile_bridge: 'Phone bridge',
    popout_window: 'Pop-out window',
  },
  notifications: {
    'foreground-service': 'Always connected',
    off: 'Off',
    'push-only': 'Push only',
  },
  onboarding: {
    first_project: '1. First project',
    first_task: '2. First task',
    first_spawn: '3. First agent session',
    first_task_complete: '4. First finished task',
  },
  os: {
    iOS: 'iOS',
    'Android OS': 'Android',
    'Mac OS': 'macOS',
    'Windows 10': 'Windows',
  },
  paired: { desktop: 'Paired', none: 'Not paired' },
  relay: { hosted: 'Our relay', 'self-hosted': 'Self-hosted' },
  update: { applied: 'Applied', rolled_back: 'Rolled back' },
};

const WINDOWS_BUILDS: [build: number, name: string][] = [
  [26200, 'Windows 11 25H2'],
  [26100, 'Windows 11 24H2'],
  [22631, 'Windows 11 23H2'],
  [22621, 'Windows 11 22H2'],
  [22000, 'Windows 11 21H2'],
  [19045, 'Windows 10 22H2'],
];

const VERBATIM = new Set(['page', 'entry', 'referrer', 'version', 'model', 'screen']);

let countryNames: Intl.DisplayNames | undefined;

export function countryLabel(code: string) {
  countryNames ??= new Intl.DisplayNames(['en'], { type: 'region' });

  try {
    return countryNames.of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * Only what the table itself holds. The names are whatever a stranger sent, and one like
 * "constructor" would otherwise find a function every object has, and break whatever shows it.
 */
const find = <T>(table: Record<string, T>, name: string): T | undefined =>
  Object.hasOwn(table, name) ? table[name] : undefined;

function regionLabel(code: string) {
  const name = find<string>(regionNames, code);

  return name ? `${name}, ${code.split('-')[0]}` : code;
}

function osVersionLabel(value: string) {
  const build = Number(/^Windows .*?(\d{5,})$/.exec(value)?.[1]);

  if (!build) {
    return value;
  }

  const match = WINDOWS_BUILDS.find(([first]) => build >= first);

  if (!match) {
    return `Windows 10 (build ${build})`;
  }

  // Between two known releases is a preview build of the next one.
  return match[0] === build ? match[1] : `Windows ${build >= 22000 ? 11 : 10} (build ${build})`;
}

function tidy(value: string) {
  const words = value
    .replace(/([a-z])([A-Z])/g, (_, end, start) => `${end} ${start.toLowerCase()}`)
    .replace(/[_-]+/g, ' ')
    .replace(/\bpty\b/gi, 'PTY')
    .trim();

  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function eventLabel(name: string) {
  return find(EVENTS, name) ?? tidy(name);
}

export function valueLabel(dimension: string, value: string | null): string {
  if (value === null || value === '') {
    return 'Not known';
  }

  switch (dimension) {
    case 'country':
      return countryLabel(value);
    case 'region':
      return regionLabel(value);
    case 'osVersion':
      return osVersionLabel(value);
  }

  return (
    find(find(VALUES, dimension) ?? {}, value) ?? (VERBATIM.has(dimension) ? value : tidy(value))
  );
}
