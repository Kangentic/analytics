import { describe, expect, test } from 'vitest';
import { normalizeMetricsSelection, selectMetrics } from './selectMetrics';

const metrics = [{ id: 'visitors' }, { id: 'visits' }, { id: 'pageviews' }, { id: 'bounceRate' }];
const ids = (items: { id: string }[]) => items.map(({ id }) => id);

describe('selectMetrics', () => {
  test('shows every metric when none are chosen', () => {
    expect(selectMetrics(metrics)).toBe(metrics);
    expect(selectMetrics(metrics, [])).toBe(metrics);
  });

  test('keeps the chosen metrics in the bar order', () => {
    expect(ids(selectMetrics(metrics, ['bounceRate', 'visitors']))).toEqual([
      'visitors',
      'bounceRate',
    ]);
  });

  test('ignores unknown ids', () => {
    expect(ids(selectMetrics(metrics, ['visits', 'events']))).toEqual(['visits']);
  });

  test('shows every metric when no chosen id matches', () => {
    expect(selectMetrics(metrics, ['events', 'uniqueEvents'])).toBe(metrics);
  });
});

describe('normalizeMetricsSelection', () => {
  const optionIds = ids(metrics);

  test('stores the choice in option order', () => {
    expect(normalizeMetricsSelection(['pageviews', 'visitors'], optionIds)).toEqual([
      'visitors',
      'pageviews',
    ]);
  });

  test('drops ids that are not options', () => {
    expect(normalizeMetricsSelection(['visits', 'events'], optionIds)).toEqual(['visits']);
  });

  test('stores nothing when every option, or none, is chosen', () => {
    expect(normalizeMetricsSelection([...optionIds].reverse(), optionIds)).toBeUndefined();
    expect(normalizeMetricsSelection([], optionIds)).toBeUndefined();
    expect(normalizeMetricsSelection(['events'], optionIds)).toBeUndefined();
  });
});
