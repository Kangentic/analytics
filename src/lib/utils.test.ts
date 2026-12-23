import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { chunkArray, ensureArray, sleep } from './utils';

describe('chunkArray', () => {
  test('splits an array into chunks of the given size', () => {
    expect(chunkArray([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  test('returns a single chunk when size exceeds length', () => {
    expect(chunkArray([1, 2, 3], 10)).toEqual([[1, 2, 3]]);
  });

  test('returns an empty array for an empty input', () => {
    expect(chunkArray([], 3)).toEqual([]);
  });
});

describe('ensureArray', () => {
  test('returns empty array for undefined', () => {
    expect(ensureArray(undefined)).toEqual([]);
  });

  test('returns empty array for null', () => {
    expect(ensureArray(null)).toEqual([]);
  });

  test('returns the same array when given an array', () => {
    const arr = [1, 2, 3];
    expect(ensureArray(arr)).toBe(arr);
  });

  test('wraps a non-array value in an array', () => {
    expect(ensureArray('a')).toEqual(['a']);
    expect(ensureArray(0)).toEqual([0]);
  });
});

describe('sleep', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('resolves after the given delay', async () => {
    const resolved = vi.fn();
    const promise = sleep(1000).then(resolved);

    expect(resolved).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    await promise;

    expect(resolved).toHaveBeenCalled();
  });
});
