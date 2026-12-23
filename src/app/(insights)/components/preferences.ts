import { useSyncExternalStore } from 'react';
import {
  DEFAULT_INSIGHTS_PERIOD,
  INSIGHTS_PERIODS,
  type InsightsPeriod,
} from '@/lib/insights/periods';
import { getItem, setItem } from '@/lib/storage';

const KEY = 'kangentic.preferences';

export const TIME_FORMATS = ['auto', '12h', '24h'] as const;

/** What this browser remembers about its reader. The theme has a key of its own (theme.ts). */
export interface Preferences {
  /** The range a page opens on when its address says nothing. */
  period: InsightsPeriod;
  /** A name such as Europe/Berlin, or null for wherever the device is. */
  timezone: string | null;
  /** Auto is whatever the reader's language does. */
  timeFormat: (typeof TIME_FORMATS)[number];
}

const DEFAULTS: Preferences = {
  period: DEFAULT_INSIGHTS_PERIOD,
  timezone: null,
  timeFormat: 'auto',
};

/** By name. The browser also takes an offset such as +05:30, which the API refuses. */
function isTimezone(value: unknown): value is string {
  try {
    return (
      typeof value === 'string' &&
      !/^[+-]/.test(value) &&
      Boolean(Intl.DateTimeFormat('en', { timeZone: value }))
    );
  } catch {
    return false;
  }
}

/** Checked one by one: what is stored may be from another release, or from anyone's hand. */
function read(): Preferences {
  const { period, timezone, timeFormat } = Object(getItem(KEY));

  return {
    period: INSIGHTS_PERIODS.includes(period) ? period : DEFAULTS.period,
    timezone: isTimezone(timezone) ? timezone : null,
    timeFormat: TIME_FORMATS.includes(timeFormat) ? timeFormat : 'auto',
  };
}

let last: { text: string | null; preferences: Preferences } = { text: null, preferences: DEFAULTS };

/** The same object until something changes, so it can be compared. */
export function getPreferences(): Preferences {
  const text = typeof window === 'undefined' ? null : localStorage.getItem(KEY);

  if (text !== last.text) {
    last = { text, preferences: read() };
  }

  return last.preferences;
}

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab of the same browser.
  window.addEventListener('storage', listener);

  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function setPreferences(changes: Partial<Preferences>) {
  setItem(KEY, { ...getPreferences(), ...changes });

  for (const listener of listeners) {
    listener();
  }
}

export const usePreferences = () => useSyncExternalStore(subscribe, getPreferences, () => DEFAULTS);

export const getDeviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** The timezone every day and hour on the page is in. */
export const getTimezone = () => getPreferences().timezone ?? getDeviceTimezone();

/** The day it is somewhere, YYYY-MM-DD, which is how Swedish writes a date. */
export function getDay(at: Date | number, timezone = getTimezone()) {
  return new Date(at).toLocaleDateString('sv-SE', { timeZone: timezone });
}

const DAY = 86400000;

/** How far a timezone's clocks are ahead of UTC at one moment, in milliseconds. */
function getOffset(at: number, timezone: string) {
  const clock = new Date(at).toLocaleString('sv-SE', { timeZone: timezone });

  return Date.parse(`${clock.replace(' ', 'T')}Z`) - at;
}

/**
 * The moment a day begins in a timezone. Clocks may change around that midnight, or skip it, so it
 * is the first of the two moments the offsets on either side give that falls on the day.
 */
export function getDayStart(day: string, timezone = getTimezone()) {
  const midnight = Date.parse(`${day}T00:00:00Z`);

  return Math.min(
    ...[midnight - DAY, midnight + DAY]
      .map(near => midnight - getOffset(near, timezone))
      .filter(at => getDay(at, timezone) === day),
  );
}

/** The last millisecond of a day in a timezone. */
export function getDayEnd(day: string, timezone = getTimezone()) {
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10);

  return getDayStart(next, timezone) - 1;
}
