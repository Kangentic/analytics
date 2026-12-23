import {
  differenceInCalendarMonths,
  differenceInDays,
  differenceInHours,
  differenceInMinutes,
  endOfDay,
  endOfHour,
  endOfMonth,
  endOfWeek,
  endOfYear,
  isDate,
  isValid,
  max,
  startOfDay,
  startOfHour,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subDays,
  subHours,
  subMonths,
  subWeeks,
  subYears,
} from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { TIMEZONE_LEGACY } from '@/lib/constants';
import { getDateLocale } from '@/lib/lang';
import type { DateRange } from '@/lib/types';

export const TIME_UNIT = {
  minute: 'minute',
  hour: 'hour',
  day: 'day',
  week: 'week',
  month: 'month',
  year: 'year',
};

export const DATE_PERIODS = [
  'today',
  '24h',
  '7d',
  '30d',
  '0day',
  '24hour',
  '0week',
  '7day',
  '0month',
  '30day',
  '90day',
  '0year',
  '6month',
  '12month',
] as const;

export type DatePeriod = (typeof DATE_PERIODS)[number];

export function normalizeTimezone(timezone: string): string {
  return TIMEZONE_LEGACY[timezone] || timezone;
}

export function isValidTimezone(timezone: string) {
  try {
    const normalizedTimezone = normalizeTimezone(timezone);
    Intl.DateTimeFormat(undefined, { timeZone: normalizedTimezone });
    return true;
  } catch {
    return false;
  }
}

export function parseDateValue(value: string) {
  const match = value.match?.(/^(?<num>[0-9-]+)(?<unit>hour|day|week|month|year)$/);

  if (!match) return null;

  const { num, unit } = match.groups;

  return { num: +num, unit };
}

export function getPeriodDateRange(period: DatePeriod, timezone = 'UTC', now = new Date()) {
  switch (period) {
    case '24h':
      return { startDate: subHours(now, 24), endDate: now };
    case '7d':
      return { startDate: subDays(now, 7), endDate: now };
    case '30d':
      return { startDate: subDays(now, 30), endDate: now };
    case 'today': {
      const zonedNow = toZonedTime(now, timezone);

      return {
        startDate: fromZonedTime(startOfDay(zonedNow), timezone),
        endDate: fromZonedTime(endOfDay(zonedNow), timezone),
      };
    }
    default: {
      const dateRange = parseDateRange(period, undefined, 'en-US', timezone, now);

      return {
        startDate: fromZonedTime(dateRange.startDate, timezone),
        endDate: fromZonedTime(dateRange.endDate, timezone),
      };
    }
  }
}

export function parseDateRange(
  value: string,
  unitValue?: string,
  locale = 'en-US',
  timezone?: string,
  nowValue = new Date(),
): DateRange {
  if (typeof value !== 'string') {
    return null;
  }

  if (value.startsWith('range')) {
    const [, startTime, endTime] = value.split(':');

    const startTimestamp = Number(startTime);
    const endTimestamp = Number(endTime);

    if (!startTime || !endTime || Number.isNaN(startTimestamp) || Number.isNaN(endTimestamp)) {
      return null;
    }

    const startDate = new Date(startTimestamp);
    const endDate = new Date(endTimestamp);

    if (!isValid(startDate) || !isValid(endDate)) {
      return null;
    }

    const unit = getMinimumUnit(startDate, endDate, true);

    return {
      startDate,
      endDate,
      value,
      ...parseDateValue(value),
      unit,
    };
  }

  const date = nowValue;
  const now = timezone ? toZonedTime(date, timezone) : date;
  const dateLocale = getDateLocale(locale);
  const dateValue = parseDateValue(value);

  if (!dateValue) {
    return null;
  }

  const { num = 1, unit } = dateValue;

  switch (unit) {
    case 'hour':
      return {
        startDate: num ? subHours(startOfHour(now), num) : startOfHour(now),
        endDate: endOfHour(now),
        offset: 0,
        num: num || 1,
        unit: unitValue || unit,
        value,
      };
    case 'day':
      return {
        startDate: num ? subDays(startOfDay(now), num) : startOfDay(now),
        endDate: endOfDay(now),
        unit: unitValue ? unitValue : num ? 'day' : 'hour',
        offset: 0,
        num: num || 1,
        value,
      };
    case 'week':
      return {
        startDate: num
          ? subWeeks(startOfWeek(now, { locale: dateLocale }), num)
          : startOfWeek(now, { locale: dateLocale }),
        endDate: endOfWeek(now, { locale: dateLocale }),
        unit: unitValue || 'day',
        offset: 0,
        num: num || 1,
        value,
      };
    case 'month':
      return {
        startDate: num ? subMonths(startOfMonth(now), num) : startOfMonth(now),
        endDate: endOfMonth(now),
        unit: unitValue ? unitValue : num ? 'month' : 'day',
        offset: 0,
        num: num || 1,
        value,
      };
    case 'year':
      return {
        startDate: num ? subYears(startOfYear(now), num) : startOfYear(now),
        endDate: endOfYear(now),
        unit: unitValue || 'month',
        offset: 0,
        num: num || 1,
        value,
      };
  }
}

export function getAllowedUnits(startDate: Date, endDate: Date) {
  const units = ['minute', 'hour', 'day', 'month', 'year'];
  const minUnit = getMinimumUnit(startDate, endDate);
  const index = units.indexOf(minUnit === 'year' ? 'month' : minUnit);

  return index >= 0 ? units.splice(index) : [];
}

export function getMinimumUnit(
  startDate: number | Date,
  endDate: number | Date,
  isDateRange: boolean = false,
) {
  if (differenceInMinutes(endDate, startDate) <= 60) {
    return 'minute';
  } else if (
    isDateRange
      ? differenceInHours(endDate, startDate) <= 48
      : differenceInDays(endDate, startDate) <= 30
  ) {
    return 'hour';
  } else if (differenceInCalendarMonths(endDate, startDate) <= 7) {
    return 'day';
  } else if (differenceInCalendarMonths(endDate, startDate) <= 24) {
    return 'month';
  }

  return 'year';
}

export function maxDate(...args: Date[]) {
  return max(args.filter(n => isDate(n)));
}

const HOUR_MS = 60 * 60 * 1000;

export function getCompareDate(compare: string, startDate: Date, endDate: Date, now?: Date) {
  // Ranges include both ends, so a period is one millisecond longer than endDate - startDate.
  const length = +endDate - +startDate + 1;
  // With `now`, compare only the elapsed part, in whole hours so that ClickHouse's hourly
  // rollups and relational raw events cover exactly the same window.
  const compared =
    now && now < endDate
      ? Math.max(0, Math.floor((+now - +startDate) / HOUR_MS) * HOUR_MS)
      : length;

  if (compare === 'yoy') {
    return {
      compare,
      startDate: subYears(startDate, 1),
      endDate: subYears(new Date(+startDate + compared - 1), 1),
    };
  }

  if (compare === 'prev') {
    const compareStartDate = new Date(+startDate - length);

    return {
      compare,
      startDate: compareStartDate,
      endDate: new Date(+compareStartDate + compared - 1),
    };
  }

  return {};
}
