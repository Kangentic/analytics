import { afterEach, describe, expect, test } from 'vitest';
import { INSIGHTS_APP_KEYS } from '@/lib/insights/apps';
import { getDayEnd, getDayStart, setPreferences } from './preferences';
import { getQuery, readView, writeView } from './view';

afterEach(() => {
  localStorage.clear();
});

const read = (app: 'website' | 'desktop' | 'mobile', search: string) =>
  readView(app, new URLSearchParams(search));

describe('the address of a view', () => {
  test('says nothing about the defaults', () => {
    for (const app of INSIGHTS_APP_KEYS) {
      expect(read(app, '')).toEqual({ period: '24h', compare: 'prev', filters: {} });
      expect(writeView(read(app, ''))).toBe('');
    }
  });

  test('comes back the same after a round trip', () => {
    for (const search of [
      '?period=7d&compare=yoy&version=1.2.0&country=DE',
      '?from=2026-03-01&to=2026-03-09',
      '?os=Mac+OS&agent=a%26b',
    ]) {
      expect(writeView(read('desktop', search))).toBe(search);
    }
  });

  test('leaves out what the app has no filter for, and ranges that make no sense', () => {
    expect(read('desktop', 'page=%2Fdocs&constructor=x').filters).toEqual({});
    expect(read('website', 'page=%2Fdocs').filters).toEqual({ page: '/docs' });
    expect(read('website', 'period=99y&compare=nothing')).toMatchObject({
      period: '24h',
      compare: 'prev',
    });
    expect(read('website', 'from=2026-03-09&to=2026-03-01')).not.toHaveProperty('from');
    expect(read('website', 'from=2026-03-09')).not.toHaveProperty('from');
    // Chrome reads this one as March 3, and no moment is on a day that does not exist.
    expect(read('website', 'from=2026-02-31&to=2026-03-05')).not.toHaveProperty('from');
    expect(read('website', 'from=2028-02-29&to=2028-03-01')).toHaveProperty('from', '2028-02-29');
  });

  test('asks the API for whole local days', () => {
    const query = getQuery(read('website', 'from=2026-03-01&to=2026-03-02&page=%2F'));

    expect(new Date(Number(query.startAt)).getHours()).toBe(0);
    expect(new Date(Number(query.endAt) + 1).getHours()).toBe(0);
    expect(new Date(Number(query.endAt)).getDate()).toBe(2);
    expect(query).toMatchObject({ page: '/' });
    expect(query).not.toHaveProperty('period');
  });

  test('only one that says nothing depends on who reads it', () => {
    const readWith30d = (search: string) => readView('desktop', new URLSearchParams(search), '30d');

    expect(readWith30d('').period).toBe('30d');
    // An address from somewhere else may carry anything, and that says nothing about the view.
    expect(readWith30d('utm_source=chat').period).toBe('30d');
    // A shared link means what it meant to whoever sent it.
    expect(readWith30d('country=DE').period).toBe('24h');
    expect(readWith30d('compare=yoy').period).toBe('24h');
    expect(readWith30d('period=99y').period).toBe('24h');

    for (const search of ['?period=24h', '?period=30d', '?country=DE', '?period=30d&country=DE']) {
      expect(writeView(readWith30d(search), '30d')).toBe(search);
    }
  });

  test('its days are those of the timezone the reader picked', () => {
    setPreferences({ timezone: 'Asia/Tokyo' });
    const query = getQuery(read('website', 'from=2026-03-01&to=2026-03-02'));

    expect(query).toEqual({
      startAt: String(Date.parse('2026-02-28T15:00:00Z')),
      endAt: String(Date.parse('2026-03-02T15:00:00Z') - 1),
      timezone: 'Asia/Tokyo',
    });
  });

  test('a day is as long as the clocks make it', () => {
    const hours = (day: string, timezone: string) =>
      (getDayEnd(day, timezone) + 1 - getDayStart(day, timezone)) / 3600000;

    expect(hours('2026-03-08', 'America/New_York')).toBe(23);
    expect(hours('2026-11-01', 'America/New_York')).toBe(25);
    expect(hours('2026-03-01', 'Asia/Kolkata')).toBe(24);
    // Clocks in Beirut go forward at midnight, so that day has none and begins at one.
    expect(new Date(getDayStart('2026-03-29', 'Asia/Beirut')).toISOString()).toBe(
      '2026-03-28T22:00:00.000Z',
    );
    expect(hours('2026-03-29', 'Asia/Beirut')).toBe(23);
    // And in Havana they go back at one in the morning, so midnight comes twice.
    expect(hours('2026-11-01', 'America/Havana')).toBe(25);
  });
});
