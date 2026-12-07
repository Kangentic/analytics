import { describe, expect, test } from 'vitest';
import { getComponentDefinition } from './boardComponentRegistry';

describe('EventProperties board component', () => {
  test('is registered with event, property and rows fields', () => {
    const definition = getComponentDefinition('EventProperties');

    expect(definition?.group).toBe('Events');
    expect(definition?.defaultProps).toEqual({ limit: 10 });
    expect(
      definition?.configFields?.map(({ name, type, required }) => [name, type, !!required]),
    ).toEqual([
      ['eventName', 'event', true],
      ['propertyName', 'eventProperty', true],
      ['limit', 'select', false],
    ]);
    expect(definition?.configFields?.[2].options?.map(({ value }) => value)).toEqual([
      '5',
      '10',
      '20',
    ]);
  });
});

describe('metrics bar board components', () => {
  const metricsField = (type: string) => {
    const definition = getComponentDefinition(type);

    expect(definition?.defaultProps).toBeUndefined();
    expect(definition?.configFields?.map(({ name }) => name)).toEqual(['metrics']);

    const field = definition?.configFields?.[0];

    // No default and not required, so a panel saved without a choice shows every metric.
    expect(field?.type).toBe('multiselect');
    expect(field?.required).toBeFalsy();
    expect(field?.defaultValue).toBeUndefined();

    return field;
  };

  test('the metrics bar picks from its metrics, in bar order', () => {
    const field = metricsField('WebsiteMetricsBar');

    expect(field?.options?.map(({ value }) => value)).toEqual([
      'visitors',
      'visits',
      'pageviews',
      'bounceRate',
      'visitDuration',
    ]);
    expect(field?.optionsByEntityType?.pixel?.map(({ value }) => value)).toEqual([
      'visitors',
      'visits',
      'pageviews',
    ]);
    expect(field?.optionsByEntityType?.link?.map(({ value }) => value)).toEqual([
      'visitors',
      'visits',
      'pageviews',
    ]);
  });

  test('the event metrics bar picks from its metrics, in bar order', () => {
    const field = metricsField('EventsMetricsBar');

    expect(field?.options?.map(({ value }) => value)).toEqual([
      'visitors',
      'visits',
      'events',
      'uniqueEvents',
    ]);
    expect(field?.optionsByEntityType).toBeUndefined();
  });
});
