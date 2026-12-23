import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const from = (address?: string) =>
  new Headers(address ? { 'cf-connecting-ip': address } : undefined);

let limit: typeof import('./login-limit');

const takeAll = (headers: Headers) => {
  for (let i = 0; i < 10; i += 1) {
    expect(limit.takeLoginAttempt(headers)).toBe(0);
  }
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  limit = await import('./login-limit');
});

afterEach(() => {
  vi.useRealTimers();
});

test('an address gets ten attempts, then waits for the rest of the fifteen minutes', () => {
  takeAll(from('203.0.113.7'));
  vi.advanceTimersByTime(5 * 60 * 1000);

  expect(limit.takeLoginAttempt(from('203.0.113.7'))).toBe(10 * 60);

  vi.advanceTimersByTime(10 * 60 * 1000);

  expect(limit.takeLoginAttempt(from('203.0.113.7'))).toBe(0);
});

test('one address running out leaves every other address alone', () => {
  takeAll(from('203.0.113.7'));

  expect(limit.takeLoginAttempt(from('203.0.113.8'))).toBe(0);
});

test('signing in costs no attempt, and gives back none of the ones before it', () => {
  const headers = from('203.0.113.7');

  for (let i = 0; i < 20; i += 1) {
    expect(limit.takeLoginAttempt(headers)).toBe(0);
    limit.returnLoginAttempt(headers);
  }

  takeAll(headers);
  limit.returnLoginAttempt(headers);

  expect(limit.takeLoginAttempt(headers)).toBe(0);
  expect(limit.takeLoginAttempt(headers)).toBeGreaterThan(0);
});

test('the addresses of one IPv6 network share a count', () => {
  for (let i = 0; i < 10; i += 1) {
    expect(limit.takeLoginAttempt(from(`2001:db8:1:2::${i}`))).toBe(0);
  }

  expect(limit.takeLoginAttempt(from('2001:db8:1:2:ffff::1'))).toBeGreaterThan(0);
  expect(limit.takeLoginAttempt(from('2001:db8:1:3::1'))).toBe(0);
});

test('requests with no address share a count too', () => {
  takeAll(from());

  expect(limit.takeLoginAttempt(from('not an address'))).toBeGreaterThan(0);
});

test('the oldest address is forgotten rather than let the counts grow without end', () => {
  takeAll(from('203.0.113.7'));

  for (let i = 0; i < 10_000; i += 1) {
    limit.takeLoginAttempt(from(`10.0.${i >> 8}.${i & 255}`));
  }

  expect(limit.takeLoginAttempt(from('203.0.113.7'))).toBe(0);
  expect(limit.takeLoginAttempt(from('10.0.39.15'))).toBe(0);
});
