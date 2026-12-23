import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cached, clearInsightsCache } from './cache';

beforeEach(() => {
  vi.useFakeTimers();
  clearInsightsCache();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('cached', () => {
  test('answers again without reading, until it expires', async () => {
    const load = vi.fn(async () => 'answer');

    expect(await cached(['a'], 60, load)).toBe('answer');
    expect(await cached(['a'], 60, load)).toBe('answer');
    expect(load).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(60_001);
    await cached(['a'], 60, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  test('shares a read that is still running', async () => {
    let finish: (value: string) => void;
    const load = vi.fn(
      () =>
        new Promise<string>(resolve => {
          finish = resolve;
        }),
    );
    const both = Promise.all([cached(['a'], 60, load), cached(['a'], 60, load)]);
    finish('answer');

    expect(await both).toEqual(['answer', 'answer']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  test('keeps different questions apart', async () => {
    await cached(['a', { country: 'US' }], 60, async () => 'one');

    expect(await cached(['a', { country: 'CA' }], 60, async () => 'two')).toBe('two');
  });

  test('forgets a read that failed', async () => {
    await expect(
      cached(['a'], 60, async () => {
        throw new Error('no database');
      }),
    ).rejects.toThrow('no database');

    expect(await cached(['a'], 60, async () => 'answer')).toBe('answer');
  });

  test('makes room by dropping what has expired before what has not', async () => {
    const load = vi.fn(async () => 'a year of history');
    await cached(['long'], 600, load);

    for (let minute = 0; minute < 5; minute += 1) {
      for (let index = 0; index < 20; index += 1) {
        await cached([minute, index], 60, async () => index);
      }
      vi.advanceTimersByTime(60_001);
    }

    await cached(['long'], 600, load);
    expect(load).toHaveBeenCalledTimes(1);
  });

  test('drops the oldest answers once it holds too many', async () => {
    const load = vi.fn(async () => 'answer');
    await cached(['first'], 60, load);

    for (let index = 0; index < 60; index += 1) {
      await cached([index], 60, async () => index);
    }

    await cached(['first'], 60, load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  test('drops the oldest answers once they are too large together', async () => {
    const large = vi.fn(async () => 'x'.repeat(3_000_000));
    for (const name of ['first', 'second', 'third']) {
      await cached([name], 60, large);
    }

    await cached(['third'], 60, large);
    await cached(['second'], 60, large);
    expect(large).toHaveBeenCalledTimes(3);

    await cached(['first'], 60, large);
    expect(large).toHaveBeenCalledTimes(4);
  });

  test('gives an answer too large to keep, and does not keep it', async () => {
    const load = vi.fn(async () => 'x'.repeat(9_000_000));

    expect(await cached(['a'], 60, load)).toHaveLength(9_000_000);
    await cached(['a'], 60, load);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
