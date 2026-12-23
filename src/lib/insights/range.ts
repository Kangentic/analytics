import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import {
  DEFAULT_INSIGHTS_PERIOD,
  type InsightsCompare,
  type InsightsPeriod,
  type InsightsUnit,
} from './periods';

/**
 * Date math on the viewer's clock. A "wall" date holds local time in its UTC fields, so adding a
 * day is adding 24 hours whatever daylight saving does, and the server's own timezone never
 * matters.
 */
export interface InsightsWindow {
  startDate: Date;
  endDate: Date;
  /** Local start of every bucket in the window, `YYYY-MM-DDTHH:mm`, empty ones included. */
  buckets: string[];
}

export interface InsightsRange extends InsightsWindow {
  unit: InsightsUnit;
  timezone: string;
  previous: InsightsWindow | null;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const toWall = (date: Date, timezone: string) =>
  new Date(`${formatInTimeZone(date, timezone, "yyyy-MM-dd'T'HH:mm:ss.SSS")}Z`);

const fromWall = (wall: Date, timezone: string) =>
  fromZonedTime(wall.toISOString().slice(0, -1), timezone);

function addMonths(wall: Date, months: number) {
  const first = new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth() + months, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();

  return new Date(
    +first + (Math.min(wall.getUTCDate(), lastDay) - 1) * DAY + (+wall - +truncate(wall, 'day')),
  );
}

/** The same truncation as Postgres's date_trunc: weeks start on Monday. */
export function truncate(wall: Date, unit: InsightsUnit) {
  const day = Math.floor(+wall / DAY) * DAY;

  switch (unit) {
    case 'hour':
      return new Date(Math.floor(+wall / HOUR) * HOUR);
    case 'day':
      return new Date(day);
    case 'week':
      return new Date(day - ((new Date(day).getUTCDay() + 6) % 7) * DAY);
    case 'month':
      return new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), 1));
  }
}

function step(wall: Date, unit: InsightsUnit, amount = 1) {
  switch (unit) {
    case 'hour':
      return new Date(+wall + amount * HOUR);
    case 'day':
      return new Date(+wall + amount * DAY);
    case 'week':
      return new Date(+wall + amount * 7 * DAY);
    case 'month':
      return addMonths(wall, amount);
  }
}

function getBuckets(startWall: Date, endWall: Date, unit: InsightsUnit) {
  const buckets: string[] = [];

  for (let wall = truncate(startWall, unit); wall <= endWall; wall = step(wall, unit)) {
    buckets.push(wall.toISOString().slice(0, 16));
  }

  return buckets;
}

function getUnit(length: number): InsightsUnit {
  if (length <= 2 * DAY + HOUR) return 'hour';
  if (length <= 100 * DAY) return 'day';
  if (length <= 400 * DAY) return 'week';

  return 'month';
}

const PERIODS: Record<InsightsPeriod, { unit: InsightsUnit; count: number }> = {
  '24h': { unit: 'hour', count: 24 },
  '7d': { unit: 'day', count: 7 },
  '30d': { unit: 'day', count: 30 },
  '90d': { unit: 'day', count: 90 },
  '12mo': { unit: 'week', count: 52 },
};

export interface RangeInput {
  period?: InsightsPeriod;
  startAt?: number;
  endAt?: number;
  timezone: string;
  compare?: InsightsCompare;
}

/**
 * A period covers whole days (or hours, or weeks) up to now, so the last bucket is part-filled. The
 * comparison covers the same part of the period before it, so an unfinished day is never set
 * against a finished one. The end is rounded down to the minute, so requests a few seconds apart
 * share a cached answer.
 */
export function resolveRange(
  { period = DEFAULT_INSIGHTS_PERIOD, startAt, endAt, timezone, compare = 'prev' }: RangeInput,
  now = new Date(),
): InsightsRange {
  const latest = Math.floor(+now / MINUTE) * MINUTE;
  let startWall: Date;
  let endWall: Date;
  let unit: InsightsUnit;
  let back: (wall: Date) => Date;

  if (startAt != null && endAt != null) {
    startWall = toWall(new Date(startAt), timezone);
    endWall = toWall(new Date(Math.max(Math.min(endAt, latest), startAt)), timezone);
    unit = getUnit(endAt - startAt);
    // A range is picked in whole days, but its end is the last millisecond of one. Measured on the
    // viewer's clock: a week the clocks change in is still seven days, not an hour more or less.
    const picked = +toWall(new Date(endAt), timezone) - +startWall;
    const length = Math.ceil(picked / MINUTE) * MINUTE;
    back = wall => new Date(+wall - length);
  } else {
    const { count } = PERIODS[period];
    unit = PERIODS[period].unit;
    endWall = toWall(new Date(latest), timezone);
    startWall = step(truncate(endWall, unit), unit, 1 - count);
    back = wall => step(wall, unit, -count);
  }

  if (compare === 'yoy') {
    // Weeks go back whole ones, so that each is set against one that starts on the same day.
    const yearBack = (wall: Date) =>
      unit === 'week' ? step(wall, unit, -52) : addMonths(wall, -12);

    // A year before a longer range is partly that range itself, so it is compared with the period
    // before it.
    if (yearBack(endWall) < startWall) {
      back = yearBack;
    }
  }

  const toWindow = (start: Date, end: Date): InsightsWindow => ({
    startDate: fromWall(start, timezone),
    endDate: fromWall(end, timezone),
    buckets: getBuckets(start, end, unit),
  });

  return {
    ...toWindow(startWall, endWall),
    unit,
    timezone,
    previous: compare === 'none' ? null : toWindow(back(startWall), back(endWall)),
  };
}
