import {
  addDays,
  endOfDay,
  endOfHour,
  endOfMonth,
  endOfWeek,
  endOfYear,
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
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  getAllowedUnits,
  getCompareDate,
  getMinimumUnit,
  getPeriodDateRange,
  isValidTimezone,
  maxDate,
  normalizeTimezone,
  parseDateRange,
  parseDateValue,
} from './date';

// A fixed instant used across timezone-sensitive tests. All expected date
// values are recomputed with the same date-fns helpers the implementation
// uses, so assertions stay robust regardless of the host timezone.
const NOW = new Date('2026-07-24T12:00:00');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('parseDateValue', () => {
  test.each([
    ['1hour', { num: 1, unit: 'hour' }],
    ['24hour', { num: 24, unit: 'hour' }],
    ['1day', { num: 1, unit: 'day' }],
    ['7day', { num: 7, unit: 'day' }],
    ['1week', { num: 1, unit: 'week' }],
    ['1month', { num: 1, unit: 'month' }],
    ['12month', { num: 12, unit: 'month' }],
    ['1year', { num: 1, unit: 'year' }],
    ['0day', { num: 0, unit: 'day' }],
  ])('parses %s', (input, expected) => {
    expect(parseDateValue(input)).toEqual(expected);
  });

  test('returns null for unsupported units', () => {
    expect(parseDateValue('1minute')).toBeNull();
    expect(parseDateValue('1decade')).toBeNull();
    expect(parseDateValue('range:1:2')).toBeNull();
    expect(parseDateValue('')).toBeNull();
    expect(parseDateValue('day')).toBeNull();
  });

  test('returns null when value lacks a matching pattern (has match method)', () => {
    // Non-string values that still expose (an absent) `.match` are guarded by
    // optional chaining and yield null.
    expect(parseDateValue(123 as any)).toBeNull();
    expect(parseDateValue({} as any)).toBeNull();
  });
});

describe('getPeriodDateRange', () => {
  test('resolves rolling periods from the request time', () => {
    const range = getPeriodDateRange('24h', 'UTC', NOW);

    expect(range).toEqual({
      startDate: subHours(NOW, 24),
      endDate: NOW,
    });
  });

  test('resolves today using the supplied timezone before converting to UTC', () => {
    const range = getPeriodDateRange('today', 'America/Los_Angeles', NOW);

    expect(range).toEqual({
      startDate: new Date('2026-07-24T07:00:00.000Z'),
      endDate: new Date('2026-07-25T06:59:59.999Z'),
    });
  });

  test('uses the same calendar boundaries as the date picker presets', () => {
    const range = getPeriodDateRange('0month', 'America/Los_Angeles', NOW);

    expect(range).toEqual({
      startDate: new Date('2026-07-01T07:00:00.000Z'),
      endDate: new Date('2026-08-01T06:59:59.999Z'),
    });
  });
});

describe('parseDateRange', () => {
  test('returns null for non-string input', () => {
    expect(parseDateRange(null as any)).toBeNull();
    expect(parseDateRange(123 as any)).toBeNull();
    expect(parseDateRange(undefined as any)).toBeNull();
  });

  test('returns null for invalid or corrupted range strings', () => {
    expect(parseDateRange('range:')).toBeNull();
    expect(parseDateRange('range:NaN:NaN')).toBeNull();
    expect(parseDateRange('range:undefined:undefined')).toBeNull();
    expect(parseDateRange('range:12345:NaN')).toBeNull();
    expect(parseDateRange('range:NaN:12345')).toBeNull();
    expect(parseDateRange('range:abc:def')).toBeNull();
    expect(parseDateRange('range:100000000000000000000000:0')).toBeNull();
  });

  test('returns null for unknown date values', () => {
    expect(parseDateRange('invalid')).toBeNull();
    expect(parseDateRange('7days')).toBeNull();
  });

  test('parses hour ranges', () => {
    const result = parseDateRange('24hour');
    expect(result).toMatchObject({
      unit: 'hour',
      num: 24,
      offset: 0,
      value: '24hour',
    });
    expect(result.startDate).toEqual(subHours(startOfHour(NOW), 24));
    expect(result.endDate).toEqual(endOfHour(NOW));
  });

  test('parses day ranges', () => {
    const result = parseDateRange('7day');
    expect(result).toMatchObject({
      unit: 'day',
      num: 7,
      offset: 0,
      value: '7day',
    });
    expect(result.startDate).toEqual(subDays(startOfDay(NOW), 7));
    expect(result.endDate).toEqual(endOfDay(NOW));
  });

  test('parses week ranges', () => {
    const result = parseDateRange('4week');
    expect(result).toMatchObject({
      unit: 'day',
      num: 4,
      offset: 0,
      value: '4week',
    });
    expect(result.startDate).toEqual(subWeeks(startOfWeek(NOW), 4));
    expect(result.endDate).toEqual(endOfWeek(NOW));
  });

  test('parses month ranges', () => {
    const result = parseDateRange('6month');
    expect(result).toMatchObject({
      unit: 'month',
      num: 6,
      offset: 0,
      value: '6month',
    });
    expect(result.startDate).toEqual(subMonths(startOfMonth(NOW), 6));
    expect(result.endDate).toEqual(endOfMonth(NOW));
  });

  test('parses year ranges', () => {
    const result = parseDateRange('1year');
    expect(result).toMatchObject({
      unit: 'month',
      num: 1,
      offset: 0,
      value: '1year',
    });
    expect(result.startDate).toEqual(subYears(startOfYear(NOW), 1));
    expect(result.endDate).toEqual(endOfYear(NOW));
  });

  test('handles zero-num keyword variants ("this period")', () => {
    // 0day => the current day only, unit collapses to hour
    const day = parseDateRange('0day');
    expect(day).toMatchObject({ unit: 'hour', num: 1, offset: 0 });
    expect(day.startDate).toEqual(startOfDay(NOW));
    expect(day.endDate).toEqual(endOfDay(NOW));

    // 0month => the current month only, unit collapses to day
    const month = parseDateRange('0month');
    expect(month).toMatchObject({ unit: 'day', num: 1 });
    expect(month.startDate).toEqual(startOfMonth(NOW));

    // 0hour => still one hour, unit stays hour
    const hour = parseDateRange('0hour');
    expect(hour).toMatchObject({ unit: 'hour', num: 1 });
    expect(hour.startDate).toEqual(startOfHour(NOW));
  });

  test('honors the unitValue override', () => {
    const result = parseDateRange('7day', 'week');
    expect(result.unit).toBe('week');
    expect(result.num).toBe(7);
  });

  test('parses explicit range values', () => {
    const start = new Date('2026-01-01T00:00:00Z');
    const end = new Date('2026-01-11T00:00:00Z'); // 10 days -> day unit
    const value = `range:${start.getTime()}:${end.getTime()}`;

    const result = parseDateRange(value);
    expect(result.startDate).toEqual(start);
    expect(result.endDate).toEqual(end);
    expect(result.value).toBe(value);
    expect(result.unit).toBe('day');
  });

  test('range unit reflects minimum unit of the span', () => {
    const start = new Date('2026-01-01T00:00:00Z');
    const end = new Date('2026-01-01T00:30:00Z'); // 30 minutes

    expect(parseDateRange(`range:${start.getTime()}:${end.getTime()}`).unit).toBe('minute');
  });

  test('applies timezone conversion without throwing and preserves metadata', () => {
    const result = parseDateRange('1day', undefined, 'en-US', 'America/New_York');
    expect(result.startDate).toBeInstanceOf(Date);
    expect(result.endDate).toBeInstanceOf(Date);
    expect(result).toMatchObject({ unit: 'day', num: 1, value: '1day' });
  });
});

describe('getMinimumUnit', () => {
  const base = new Date('2026-01-01T00:00:00Z');

  test('returns minute for spans up to 60 minutes', () => {
    expect(getMinimumUnit(base, new Date('2026-01-01T00:59:00Z'))).toBe('minute');
    expect(getMinimumUnit(base, new Date('2026-01-01T01:00:00Z'))).toBe('minute');
  });

  test('returns hour for spans up to 30 days (non date-range)', () => {
    expect(getMinimumUnit(base, new Date('2026-01-15T00:00:00Z'))).toBe('hour');
  });

  test('date-range mode caps hour at 48 hours', () => {
    const within = new Date('2026-01-02T23:00:00Z'); // ~47h
    const beyond = new Date('2026-01-05T00:00:00Z'); // >48h
    expect(getMinimumUnit(base, within, true)).toBe('hour');
    expect(getMinimumUnit(base, beyond, true)).toBe('day');
  });

  test('returns day for spans up to 7 calendar months', () => {
    expect(getMinimumUnit(base, new Date('2026-06-01T00:00:00Z'))).toBe('day');
  });

  test('returns month for spans up to 24 calendar months', () => {
    expect(getMinimumUnit(base, new Date('2027-06-01T00:00:00Z'))).toBe('month');
  });

  test('returns year for spans beyond 24 calendar months', () => {
    expect(getMinimumUnit(base, new Date('2029-01-01T00:00:00Z'))).toBe('year');
  });
});

describe('getAllowedUnits', () => {
  const base = new Date('2026-01-01T00:00:00Z');

  test('includes all units for minute-level spans', () => {
    expect(getAllowedUnits(base, new Date('2026-01-01T00:30:00Z'))).toEqual([
      'minute',
      'hour',
      'day',
      'month',
      'year',
    ]);
  });

  test('drops finer units for day-level spans', () => {
    // ~4 months -> minimum unit day
    expect(getAllowedUnits(base, new Date('2026-05-01T00:00:00Z'))).toEqual([
      'day',
      'month',
      'year',
    ]);
  });

  test('maps year minimum down to month as the finest allowed unit', () => {
    expect(getAllowedUnits(base, new Date('2030-01-01T00:00:00Z'))).toEqual(['month', 'year']);
  });
});

describe('getCompareDate', () => {
  const startDate = new Date('2026-07-01T00:00:00Z');
  const endDate = new Date('2026-07-08T00:00:00Z');

  test('year over year shifts both bounds back one year', () => {
    expect(getCompareDate('yoy', startDate, endDate)).toEqual({
      compare: 'yoy',
      startDate: subYears(startDate, 1),
      endDate: subYears(endDate, 1),
    });
  });

  // Ranges include both ends (presets end at endOfHour/endOfDay and queries use `between`), so
  // the previous period must end one millisecond before the current one starts.
  test('previous period has the same length and ends just before the current one', () => {
    expect(
      getCompareDate(
        'prev',
        new Date('2026-07-01T00:00:00.000Z'),
        new Date('2026-07-07T23:59:59.999Z'),
      ),
    ).toEqual({
      compare: 'prev',
      startDate: new Date('2026-06-24T00:00:00.000Z'),
      endDate: new Date('2026-06-30T23:59:59.999Z'),
    });
  });

  // ClickHouse reads hourly rollup rows stamped at the start of each hour. A previous period that
  // started even 1 ms after midnight dropped the whole 12 AM hour on ClickHouse but not Postgres.
  test('previous period of a preset starts exactly on the bucket boundary', () => {
    const { startDate: start, endDate: end } = parseDateRange('0day');

    expect(getCompareDate('prev', start, end).startDate).toEqual(addDays(start, -1));
  });

  describe('when limited to the elapsed part of the current range', () => {
    const now = new Date('2026-07-24T19:07:00');
    const HOUR = 60 * 60 * 1000;

    // Whole hours, so hourly rollups and raw events cover exactly the same window.
    test.each(['24hour', '0day', '7day', '30day', '0week', '0month', '6month', '0year'])(
      '%s compares the elapsed whole hours from the start of the previous period',
      value => {
        const { startDate: start, endDate: end } = parseDateRange(
          value,
          undefined,
          'en-US',
          undefined,
          now,
        );
        const full = getCompareDate('prev', start, end);
        const elapsed = getCompareDate('prev', start, end, now);

        expect(elapsed.startDate).toEqual(full.startDate);
        expect(+elapsed.endDate - +elapsed.startDate + 1).toBe(
          Math.floor((+now - +start) / HOUR) * HOUR,
        );
      },
    );

    test('year over year stops at the same whole hour last year', () => {
      const { startDate: start, endDate: end } = parseDateRange(
        '0month',
        undefined,
        'en-US',
        undefined,
        now,
      );

      expect(getCompareDate('yoy', start, end, now)).toEqual({
        compare: 'yoy',
        startDate: subYears(start, 1),
        endDate: subYears(new Date('2026-07-24T18:59:59.999'), 1),
      });
    });

    test('ranges that already ended are compared in full', () => {
      expect(getCompareDate('prev', startDate, endDate, now)).toEqual(
        getCompareDate('prev', startDate, endDate),
      );
    });

    test('ranges that have not started yet compare an empty window', () => {
      const result = getCompareDate(
        'prev',
        new Date('2026-08-01T00:00:00'),
        new Date('2026-08-08T00:00:00'),
        now,
      );

      expect(+result.endDate).toBeLessThan(+result.startDate);
    });
  });

  test('returns empty object for unknown compare modes', () => {
    expect(getCompareDate('unknown', startDate, endDate)).toEqual({});
  });
});

describe('maxDate', () => {
  const a = new Date('2026-01-01T00:00:00Z');
  const b = new Date('2026-06-01T00:00:00Z');
  const c = new Date('2026-12-01T00:00:00Z');

  test('maxDate returns the latest valid date, ignoring non-dates', () => {
    expect(maxDate(a, b, c)).toEqual(c);
    expect(maxDate(a, null as any, c, undefined as any)).toEqual(c);
  });
});

describe('timezone helpers', () => {
  test('normalizeTimezone maps deprecated aliases', () => {
    expect(normalizeTimezone('Asia/Calcutta')).toBe('Asia/Kolkata');
    expect(normalizeTimezone('America/Buenos_Aires')).toBe('America/Argentina/Buenos_Aires');
    expect(normalizeTimezone('America/Cordoba')).toBe('America/Argentina/Cordoba');
    expect(normalizeTimezone('America/New_York')).toBe('America/New_York');
    expect(normalizeTimezone('Asia/Jayapura')).toBe('Asia/Jayapura');
  });

  test('isValidTimezone accepts real and aliased zones', () => {
    expect(isValidTimezone('America/New_York')).toBe(true);
    expect(isValidTimezone('Asia/Calcutta')).toBe(true);
    expect(isValidTimezone('America/Buenos_Aires')).toBe(true);
    expect(isValidTimezone('America/Cordoba')).toBe(true);
    expect(isValidTimezone('Not/AZone')).toBe(false);
  });
});
