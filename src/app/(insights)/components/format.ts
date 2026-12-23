import type { InsightsMetricResponse, InsightsRangeResponse } from '@/app/api/insights/schemas';
import { DESKTOP_IMPORT_ENDED_AT, type InsightsApp } from '@/lib/insights/apps';
import { formatDuration } from '@/lib/insights/duration';
import type { InsightsUnit } from '@/lib/insights/periods';
import { getPreferences, getTimezone, type Preferences } from './preferences';

type MetricUnit = InsightsMetricResponse['unit'];

// The page is written in English, so dates and numbers are too, in the reader's own variety of it.
const locale =
  typeof navigator !== 'undefined' && navigator.language?.startsWith('en')
    ? navigator.language
    : 'en-US';

const exact = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });

export function formatExact(value: number) {
  return exact.format(value);
}

/** In full up to 10,000, then 12.9K. */
export function formatCount(value: number) {
  return Math.abs(value) < 10_000 ? exact.format(value) : compact.format(value);
}

export function formatValue(value: number | null, unit: MetricUnit) {
  if (value === null) {
    return '-';
  }

  if (unit === 'percent') {
    return `${value >= 99.95 || value === 0 ? Math.round(value) : value.toFixed(1)}%`;
  }

  return unit === 'seconds' ? formatDuration(value) : formatCount(value);
}

export interface Change {
  text: string;
  tone: 'good' | 'bad' | 'flat';
}

/** How far a number moved. Shares move in points, everything else in percent of what it was. */
export function describeChange(
  value: number | null,
  previous: number | null,
  { unit, better }: Pick<InsightsMetricResponse, 'unit' | 'better'>,
): Change | null {
  if (value === null || previous === null || (unit !== 'percent' && previous === 0)) {
    return null;
  }

  const change = unit === 'percent' ? value - previous : ((value - previous) / previous) * 100;
  const size = Math.abs(change);
  const digits = size < 9.95 ? size.toFixed(1) : exact.format(size);

  if (Number(digits.replace(/\D/g, '')) === 0) {
    return { text: 'No change', tone: 'flat' };
  }

  return {
    text: `${change > 0 ? '+' : '-'}${digits}${unit === 'percent' ? ' pts' : '%'}`,
    tone: change > 0 === (better === 'higher') ? 'good' : 'bad',
  };
}

/** A bucket is a local time already, so it is read and written as UTC to leave it as it is. */
const bucketDate = (bucket: string) => new Date(`${bucket.slice(0, 16).padEnd(16, 'T00:00')}Z`);

const bucketFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });

/** An hour alone reads as a time only with its minutes when there is no AM or PM beside it. */
const HOURS: Record<Preferences['timeFormat'], Intl.DateTimeFormatOptions> = {
  auto: { hour: 'numeric' },
  '12h': { hour: 'numeric', hour12: true },
  '24h': { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
};

function makeFormats({ timeFormat }: Preferences) {
  const hour = HOURS[timeFormat];
  const local = { ...hour, minute: '2-digit', timeZone: getTimezone() } as const;

  return {
    hour,
    ticks: {
      hour: bucketFormat(hour),
      day: bucketFormat({ day: 'numeric', month: 'short' }),
      week: bucketFormat({ day: 'numeric', month: 'short' }),
      month: bucketFormat({ month: 'short', year: '2-digit' }),
    } satisfies Record<InsightsUnit, Intl.DateTimeFormat>,
    names: {
      hour: bucketFormat({ weekday: 'short', day: 'numeric', month: 'short', ...hour }),
      day: bucketFormat({ weekday: 'short', day: 'numeric', month: 'short' }),
      week: bucketFormat({ day: 'numeric', month: 'short', year: 'numeric' }),
      month: bucketFormat({ month: 'long', year: 'numeric' }),
    } satisfies Record<InsightsUnit, Intl.DateTimeFormat>,
    moment: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', ...local }),
    clock: new Intl.DateTimeFormat(locale, { ...local, second: '2-digit' }),
  };
}

let made: { for: Preferences; formats: ReturnType<typeof makeFormats> };

/**
 * Made once, and again when the reader's preferences change: a list formats hundreds of times, and
 * making a format costs far more than using it.
 */
function getFormats() {
  const preferences = getPreferences();

  if (made?.for !== preferences) {
    made = { for: preferences, formats: makeFormats(preferences) };
  }

  return made.formats;
}

export function formatTick(bucket: string, unit: InsightsUnit) {
  return getFormats().ticks[unit].format(bucketDate(bucket));
}

export function nameBucket(bucket: string, unit: InsightsUnit) {
  const name = getFormats().names[unit].format(bucketDate(bucket));

  return unit === 'week' ? `Week of ${name}` : name;
}

export function formatHour(hour: number) {
  return getFormats().ticks.hour.format(new Date(Date.UTC(2026, 0, 1, hour)));
}

export function formatRange({ startAt, endAt, timezone }: Omit<InsightsRangeResponse, 'previous'>) {
  const start = new Date(startAt);
  const end = new Date(endAt);
  const isShort = +end - +start < 2 * 86400000;
  const format = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(isShort ? getFormats().hour : { year: 'numeric' }),
    timeZone: timezone,
  });

  return format.formatRange(start, end);
}

/** A day and time where the reader is, or where they asked for. */
export function formatMoment(at: string) {
  return getFormats().moment.format(new Date(at));
}

export function formatClock(at: string) {
  return getFormats().clock.format(new Date(at));
}

/** A day with its year, for something that may be long ago. */
export function formatDay(at: string) {
  return new Date(at).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: getTimezone() });
}

export function formatAgo(at: string, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - Date.parse(at)) / 1000));

  return seconds < 60
    ? 'Just now'
    : `${formatDuration(seconds - (seconds % 60)).split(' ')[0]} ago`;
}

/** Whether the last bucket is still being filled, so its number will grow and is not a drop. */
export function isStillFilling({
  buckets,
  endAt,
  timezone,
  unit,
}: Pick<InsightsRangeResponse, 'buckets' | 'endAt' | 'timezone' | 'unit'>) {
  const next = bucketDate(buckets.at(-1));

  if (unit === 'month') {
    next.setUTCMonth(next.getUTCMonth() + 1);
  } else {
    next.setTime(+next + { hour: 1, day: 24, week: 168 }[unit] * 3600000);
  }

  // Swedish dates are written YYYY-MM-DD HH:mm, which compares as text.
  const localEnd = new Intl.DateTimeFormat('sv-SE', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: timezone,
  }).format(new Date(Date.parse(endAt) + 60000));

  return localEnd < next.toISOString().slice(0, 16).replace('T', ' ');
}

function formatDate(date: string, timezone: string) {
  return new Date(date).toLocaleDateString(locale, { dateStyle: 'long', timeZone: timezone });
}

/** What a reader has to know about the history a range reaches into, or null when it is all alike. */
export function describeHistory(
  app: InsightsApp,
  range: InsightsRangeResponse,
  since: string | null,
) {
  const { startAt, previous, timezone } = range;
  const notes = [];

  if (app === 'desktop' && (previous?.startAt ?? startAt) < DESKTOP_IMPORT_ENDED_AT) {
    const day = formatDate(DESKTOP_IMPORT_ENDED_AT, timezone);

    notes.push(
      `Active users read too high up to ${day}, and skew the percentages and lists with them. Most of that imported history has no install ids, so one install counts many times. New users and sessions are right.`,
    );
  }

  if (since && since > startAt) {
    notes.push(`Counting began on ${formatDate(since, timezone)}.`);
  }

  return notes.join(' ') || null;
}
