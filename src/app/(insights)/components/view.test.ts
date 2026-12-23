import { describe, expect, test } from 'vitest';
import { INSIGHTS_APP_KEYS } from '@/lib/insights/apps';
import { getQuery, readView, writeView } from './view';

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
  });

  test('asks the API for whole local days', () => {
    const query = getQuery(read('website', 'from=2026-03-01&to=2026-03-02&page=%2F'));

    expect(new Date(Number(query.startAt)).getHours()).toBe(0);
    expect(new Date(Number(query.endAt) + 1).getHours()).toBe(0);
    expect(new Date(Number(query.endAt)).getDate()).toBe(2);
    expect(query).toMatchObject({ page: '/' });
    expect(query).not.toHaveProperty('period');
  });
});
