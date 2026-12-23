import { describe, expect, test } from 'vitest';
import { safeDecodeURI, safeDecodeURIComponent } from './url';

describe('safeDecodeURI', () => {
  test('decodes a valid encoded URI', () => {
    expect(safeDecodeURI('a%20b')).toBe('a b');
  });

  test('returns the original string for malformed input', () => {
    expect(safeDecodeURI('%')).toBe('%');
    expect(safeDecodeURI('%E0%A4%A')).toBe('%E0%A4%A');
  });

  test('passes through null and undefined', () => {
    expect(safeDecodeURI(null)).toBeNull();
    expect(safeDecodeURI(undefined)).toBeUndefined();
  });
});

describe('safeDecodeURIComponent', () => {
  test('decodes a valid encoded component', () => {
    expect(safeDecodeURIComponent('a%26b')).toBe('a&b');
  });

  test('returns the original string for malformed input', () => {
    expect(safeDecodeURIComponent('%')).toBe('%');
    expect(safeDecodeURIComponent('%ZZ')).toBe('%ZZ');
  });

  test('passes through null and undefined', () => {
    expect(safeDecodeURIComponent(null)).toBeNull();
    expect(safeDecodeURIComponent(undefined)).toBeUndefined();
  });
});
