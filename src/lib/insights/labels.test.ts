import { describe, expect, test } from 'vitest';
import { eventLabel, valueLabel } from './labels';

describe('valueLabel', () => {
  test.each([
    ['country', 'DE', 'Germany'],
    ['region', 'US-CA', 'California, US'],
    ['agent', 'claude', 'Claude Code'],
    ['channel', 'llm', 'AI assistants'],
    ['os', 'Windows 10', 'Windows 10 or 11'],
    ['chip', 'arm64', 'ARM (arm64)'],
    ['osVersion', 'macOS 26', 'macOS 26'],
    ['osVersion', 'Windows 10.0.26100', 'Windows 11 24H2'],
    ['osVersion', 'Windows 10.0.19045', 'Windows 10 22H2'],
    ['osVersion', 'Windows 10.0.26155', 'Windows 11 (build 26155)'],
    ['osVersion', 'Windows 10.0.17763', 'Windows 10 (build 17763)'],
  ])('names %s %s', (dimension, value, label) => {
    expect(valueLabel(dimension, value)).toBe(label);
  });

  test('tidies a value it does not know instead of hiding it', () => {
    expect(valueLabel('feature', 'brand_new_thing')).toBe('Brand new thing');
    expect(valueLabel('region', 'ZZ-99')).toBe('ZZ-99');
    expect(eventLabel('something_new')).toBe('Something new');
  });

  test('leaves names that are already exact alone', () => {
    expect(valueLabel('page', '/docs/getting-started_now')).toBe('/docs/getting-started_now');
    expect(valueLabel('model', 'some-model-4')).toBe('some-model-4');
  });

  test('says when a value is not known', () => {
    expect(valueLabel('country', null)).toBe('Not known');
    expect(valueLabel('region', '')).toBe('Not known');
  });
});
