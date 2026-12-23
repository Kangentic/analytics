import { afterEach, describe, expect, test } from 'vitest';
import { formatDuration } from '@/lib/insights/duration';
import { getLabeled, getTicks } from './charts';
import {
  describeChange,
  describeHistory,
  formatAgo,
  formatClock,
  formatCount,
  formatHour,
  formatMoment,
  formatValue,
  isStillFilling,
  nameBucket,
} from './format';
import { getPreferences, setPreferences } from './preferences';
import { getHourShares } from './timePanels';

afterEach(() => {
  localStorage.clear();
});

describe('numbers', () => {
  test('are written short enough to scan', () => {
    expect(formatCount(9999)).toBe('9,999');
    expect(formatCount(12_945)).toBe('12.9K');
    expect(formatDuration(59)).toBe('59s');
    expect(formatDuration(200)).toBe('3m 20s');
    expect(formatDuration(3720)).toBe('1h 2m');
    expect(formatDuration(90_000)).toBe('1d 1h');
    expect(formatValue(null, 'percent')).toBe('-');
    expect(formatValue(100, 'percent')).toBe('100%');
  });

  test('a change says which way is good', () => {
    const count = { unit: 'count', better: 'higher' } as const;
    const errors = { unit: 'percent', better: 'lower' } as const;

    expect(describeChange(150, 100, count)).toEqual({ text: '+50%', tone: 'good' });
    expect(describeChange(12.4, 7.1, errors)).toEqual({ text: '+5.3 pts', tone: 'bad' });
    expect(describeChange(100, 100, count)).toEqual({ text: 'No change', tone: 'flat' });
    // From nothing, or from something not known, there is no percentage.
    expect(describeChange(5, 0, count)).toBeNull();
    expect(describeChange(5, null, count)).toBeNull();
  });
});

describe('times', () => {
  test('a bucket keeps its own local day, whatever zone the reader is in', () => {
    expect(nameBucket('2026-03-01T00:00', 'day')).toContain('Mar 1');
    expect(nameBucket('2026-03-02', 'week')).toBe('Week of Mar 2, 2026');
  });

  test('are in the timezone and the clock the reader picked, as soon as they pick it', () => {
    const evening = '2026-03-01T21:05:09Z';

    setPreferences({ timezone: 'Asia/Tokyo', timeFormat: '24h' });
    expect(formatMoment(evening)).toBe('Mar 2, 06:05');
    expect(formatClock(evening)).toBe('06:05:09');
    expect(formatHour(0)).toBe('00:00');
    expect(nameBucket('2026-03-01T13:00', 'hour')).toBe('Sun, Mar 1, 13:00');

    setPreferences({ timezone: 'UTC', timeFormat: '12h' });
    expect(formatMoment(evening)).toMatch(/^Mar 1, 9:05\sPM$/);
    expect(formatHour(0)).toMatch(/^12\sAM$/);
  });

  test('what is stored is not trusted: it may be from another release', () => {
    localStorage.setItem(
      'kangentic.preferences',
      JSON.stringify({ timezone: 'Mars/Base', timeFormat: 'sundial', period: 7 }),
    );

    expect(getPreferences()).toEqual({ period: '24h', timezone: null, timeFormat: 'auto' });
  });

  test('a timezone goes by its name, since the API refuses an offset', () => {
    localStorage.setItem('kangentic.preferences', JSON.stringify({ timezone: '+05:30' }));
    expect(getPreferences().timezone).toBeNull();

    localStorage.setItem('kangentic.preferences', JSON.stringify({ timezone: 'Asia/Kolkata' }));
    expect(getPreferences().timezone).toBe('Asia/Kolkata');
  });

  test('how long ago is one unit', () => {
    const now = Date.parse('2026-03-01T12:00:00Z');

    expect(formatAgo('2026-03-01T11:59:30Z', now)).toBe('Just now');
    expect(formatAgo('2026-03-01T10:20:00Z', now)).toBe('1h ago');
  });

  test('a day is still filling until it is over where the reader is', () => {
    const range = { buckets: ['2026-03-01T00:00'], unit: 'day', timezone: 'America/New_York' };

    // 02:00 UTC on the 2nd is still the evening of the 1st in New York.
    expect(isStillFilling({ ...range, endAt: '2026-03-02T02:00:00.000Z' } as any)).toBe(true);
    expect(isStillFilling({ ...range, endAt: '2026-03-02T04:59:59.999Z' } as any)).toBe(false);
  });
});

describe('history', () => {
  const reaching = (startAt: string, previousStartAt?: string) =>
    ({
      startAt,
      timezone: 'UTC',
      previous: previousStartAt ? { startAt: previousStartAt } : null,
    }) as any;
  const after = reaching('2026-12-20T00:00:00.000Z', '2026-12-13T00:00:00.000Z');
  const comparedWithImport = reaching('2026-12-20T00:00:00.000Z', '2026-12-01T00:00:00.000Z');

  test('warns of the imported desktop history, also when only the comparison reaches it', () => {
    expect(describeHistory('desktop', comparedWithImport, null)).toMatch(
      /too high up to December 6, 2026/,
    );
    expect(describeHistory('desktop', reaching('2026-12-01T00:00:00.000Z'), null)).toMatch(
      /too high/,
    );
    expect(describeHistory('desktop', after, null)).toBeNull();
    expect(describeHistory('mobile', comparedWithImport, null)).toBeNull();
  });

  test('says when counting began, if the range starts before it', () => {
    expect(describeHistory('mobile', after, '2026-12-21T10:00:00.000Z')).toBe(
      'Counting began on December 21, 2026.',
    );
    expect(describeHistory('mobile', after, '2026-12-19T10:00:00.000Z')).toBeNull();
  });
});

describe('charts', () => {
  test('ticks reach over the highest value, in round and whole steps', () => {
    for (const max of [0, 1, 3, 7, 42, 133, 9801]) {
      const ticks = getTicks(max);

      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(max);
      expect(ticks.every(Number.isInteger)).toBe(true);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });

  test('labels always include the newest and never crowd', () => {
    const labeled = getLabeled(30, 400);

    expect(labeled.at(-1)).toBe(29);
    expect(labeled.length * 64).toBeLessThanOrEqual(400 + 64);
  });

  test('one busy hour does not wash out the rest of the week', () => {
    const hours = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, (_, hour) => 10 + hour),
    );
    hours[6][1] = 5000;
    const shares = getHourShares(hours);

    expect(shares[6][1]).toBe(100);
    expect(shares[0][23]).toBe(100);
    expect(shares[0][0]).toBeLessThan(20);
    expect(getHourShares([[0, 4]])[0][0]).toBe(0);
  });
});
