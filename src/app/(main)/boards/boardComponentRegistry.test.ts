import { describe, expect, test } from 'vitest';
import { LinkMetricsBar } from '@/app/(main)/links/[linkId]/LinkMetricsBar';
import { PixelMetricsBar } from '@/app/(main)/pixels/[pixelId]/PixelMetricsBar';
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

  test('the pixel and link metrics bars receive the chosen metrics', () => {
    const { pixel, link } =
      getComponentDefinition('WebsiteMetricsBar')?.componentByEntityType ?? {};
    const renderAdapter = (adapter: any, props: Record<string, any>) => adapter(props);

    const pixelBar = renderAdapter(pixel, { websiteId: 'pixel', metrics: ['visitors'] });
    expect(pixelBar.type).toBe(PixelMetricsBar);
    expect(pixelBar.props).toEqual({ pixelId: 'pixel', metrics: ['visitors'] });

    const linkBar = renderAdapter(link, { websiteId: 'link', metrics: ['visitors'] });
    expect(linkBar.type).toBe(LinkMetricsBar);
    expect(linkBar.props).toEqual({ linkId: 'link', metrics: ['visitors'] });

    expect(renderAdapter(pixel, { metrics: ['visitors'] })).toBeNull();
    expect(renderAdapter(link, { metrics: ['visitors'] })).toBeNull();
  });
});
