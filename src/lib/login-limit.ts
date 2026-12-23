import ipaddr from 'ipaddr.js';
import { getIpAddress } from '@/lib/ip';

/**
 * Counts sign-in attempts by address. Checking a password blocks the whole server while it runs,
 * so without this anyone could stall it by sending wrong ones.
 *
 * It counts by address and never by account: a limit on the account would let an outsider lock its
 * owner out. The counts are in memory, which is enough for one server process.
 */
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ADDRESSES = 10_000;

const attempts = new Map<string, { count: number; resetAt: number }>();

/** One home or office holds a whole /64 of IPv6 addresses, so that is what counts as one. */
function getAddressKey(headers: Headers) {
  const ip = getIpAddress(headers);

  if (!ip || !ipaddr.isValid(ip)) {
    return 'unknown';
  }

  const address = ipaddr.process(ip);

  return address.kind() === 'ipv6'
    ? (address as ipaddr.IPv6).parts.slice(0, 4).join(':')
    : address.toString();
}

/** Counts this attempt. Returns 0 when it may go on, or the seconds until the next one may. */
export function takeLoginAttempt(headers: Headers) {
  const key = getAddressKey(headers);
  const now = Date.now();
  let entry = attempts.get(key);

  if (!entry || entry.resetAt <= now) {
    // Set again rather than changed, so the map stays in the order its entries run out.
    attempts.delete(key);
    entry = { count: 0, resetAt: now + WINDOW_MS };
    attempts.set(key, entry);

    if (attempts.size > MAX_ADDRESSES) {
      attempts.delete(attempts.keys().next().value as string);
    }
  }

  if (entry.count >= MAX_ATTEMPTS) {
    return Math.ceil((entry.resetAt - now) / 1000);
  }

  entry.count += 1;

  return 0;
}

/**
 * Gives back the attempt of someone who had the right password. The ones before it still count:
 * otherwise anyone with an account could guess at another, signing in as themselves in between.
 */
export function returnLoginAttempt(headers: Headers) {
  const entry = attempts.get(getAddressKey(headers));

  if (entry) {
    entry.count -= 1;
  }
}
