import { describe, expect, test } from 'vitest';
import { resolveRange } from './range';

const timezone = 'America/New_York';
const noon = new Date('2026-06-17T16:00:30.500Z'); // Wednesday 12:00 in New York

describe('resolveRange', () => {
  test('covers whole local days up to now, with now rounded down to the minute', () => {
    const range = resolveRange({ period: '7d', timezone }, noon);

    expect(range.unit).toBe('day');
    expect(range.startDate.toISOString()).toBe('2026-06-11T04:00:00.000Z');
    expect(range.endDate.toISOString()).toBe('2026-06-17T16:00:00.000Z');
    expect(range.buckets).toHaveLength(7);
    expect(range.buckets.at(0)).toBe('2026-06-11T00:00');
    expect(range.buckets.at(-1)).toBe('2026-06-17T00:00');
  });

  test('compares an unfinished day with the same part of an earlier one', () => {
    const { previous } = resolveRange({ period: '7d', timezone }, noon);

    expect(previous.startDate.toISOString()).toBe('2026-06-04T04:00:00.000Z');
    expect(previous.endDate.toISOString()).toBe('2026-06-10T16:00:00.000Z');
    expect(previous.buckets).toHaveLength(7);
  });

  test('defaults to the last 24 hours, counted by the hour', () => {
    expect(resolveRange({ timezone }, noon)).toEqual(
      resolveRange({ period: '24h', timezone }, noon),
    );

    const day = resolveRange({ period: '24h', timezone }, noon);
    expect(day.unit).toBe('hour');
    expect(day.buckets).toHaveLength(24);
    expect(day.buckets.at(-1)).toBe('2026-06-17T12:00');
  });

  test('a year is 52 weeks that start on Monday', () => {
    const range = resolveRange({ period: '12mo', timezone }, noon);

    expect(range.unit).toBe('week');
    expect(range.buckets).toHaveLength(52);
    expect(range.buckets.at(-1)).toBe('2026-06-15T00:00');

    for (const bucket of range.buckets) {
      expect(new Date(`${bucket}Z`).getUTCDay()).toBe(1);
    }
  });

  test('keeps local midnight across a daylight saving change', () => {
    // Clocks went back on 1 November 2026: that day had 25 hours.
    const range = resolveRange({ period: '7d', timezone }, new Date('2026-11-04T17:00:00Z'));

    expect(range.startDate.toISOString()).toBe('2026-10-29T04:00:00.000Z');
    expect(range.previous.endDate.toISOString()).toBe('2026-10-28T16:00:00.000Z');
    expect(range.buckets).toEqual([
      '2026-10-29T00:00',
      '2026-10-30T00:00',
      '2026-10-31T00:00',
      '2026-11-01T00:00',
      '2026-11-02T00:00',
      '2026-11-03T00:00',
      '2026-11-04T00:00',
    ]);
  });

  test('a custom range compares with the days right before it', () => {
    const startAt = Date.parse('2026-05-10T04:00:00Z');
    const endAt = Date.parse('2026-05-13T04:00:00Z') - 1;
    const range = resolveRange({ startAt, endAt, timezone }, noon);

    expect(+range.startDate).toBe(startAt);
    expect(+range.endDate).toBe(endAt);
    expect(range.buckets).toHaveLength(3);
    expect(range.previous.startDate.toISOString()).toBe('2026-05-07T04:00:00.000Z');
    expect(+range.previous.endDate).toBe(startAt - 1);
  });

  test('never reaches past now', () => {
    const range = resolveRange(
      { startAt: +noon - 3 * 86400000, endAt: +noon + 86400000, timezone },
      noon,
    );

    expect(range.endDate.toISOString()).toBe('2026-06-17T16:00:00.000Z');
  });

  test('picks a longer unit for a longer range', () => {
    const unitFor = (days: number) =>
      resolveRange({ startAt: +noon - days * 86400000, endAt: +noon, timezone }, noon).unit;

    expect([1, 7, 90, 200, 800].map(unitFor)).toEqual(['hour', 'day', 'day', 'week', 'month']);
  });

  test('compares with a year earlier, or with nothing', () => {
    expect(
      resolveRange(
        { period: '30d', compare: 'yoy', timezone },
        noon,
      ).previous.endDate.toISOString(),
    ).toBe('2025-06-17T16:00:00.000Z');
    expect(resolveRange({ period: '30d', compare: 'none', timezone }, noon).previous).toBeNull();
  });
});
