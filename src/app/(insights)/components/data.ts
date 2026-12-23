import { useQuery } from '@tanstack/react-query';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { getClientAuthToken } from '@/lib/client';
import type { InsightsApp } from '@/lib/insights/apps';
import { setReturnUrl } from '@/lib/return-url';

const basePath = process.env.basePath || '';

/** What the API says only with a code, or in words that do not say what to do. */
const MESSAGES: Record<string, string> = {
  'incorrect-username-password': 'That username and password do not match.',
  'two-factor-error-code-used': 'That code was used already. Wait for the next one.',
  'two-factor-error-incorrect-password': 'That is not your password.',
  'two-factor-error-invalid-backup-code': 'That backup code is not right, or was used already.',
  'two-factor-error-invalid-code': 'That code is not right. Try the one showing now.',
  'two-factor-error-invalid-partial-token': 'This took too long. Sign in again.',
  'two-factor-error-missing-token': 'Sign in again.',
  'two-factor-error-not-configured': 'This server has no key for two-factor sign-in.',
  'two-factor-error-too-many-attempts': 'No code is taken for now.',
};

interface ErrorBody {
  code?: string;
  message?: string;
  lockedUntil?: string;
  errors?: string[];
  properties?: Record<string, { errors?: string[] }>;
}

export class InsightsError extends Error {
  readonly code?: string;
  /** Set when too many tries have shut an account's two-factor codes out for a while. */
  readonly lockedUntil?: string;

  constructor(
    readonly status: number,
    { code, message, lockedUntil, errors = [], properties = {} }: ErrorBody = {},
  ) {
    // A form that was refused says why field by field, under a message that says nothing.
    const reasons = [
      ...errors,
      ...Object.entries(properties).flatMap(([field, { errors: all = [] }]) =>
        all.map(reason => `${field}: ${reason}`),
      ),
    ];

    super(MESSAGES[code] ?? (reasons.join('. ') || message || `The server answered ${status}.`));
    this.code = code;
    this.lockedUntil = lockedUntil;
  }
}

/** Loads another page whole. Its own function, so that a test can stand in for it. */
export const browser = {
  goTo(path: string) {
    window.location.assign(`${basePath}${path}`);
  },
};

type ApiRequest = Omit<RequestInit, 'body'> & {
  params?: Record<string, string>;
  /** Sent as JSON. */
  body?: unknown;
  /** In place of the reader's own, for the half of a sign-in that comes before there is one. */
  token?: string;
};

/** One request to the API, which answers or throws. Nothing else happens, whatever it says. */
export async function callApi<T>(
  path: string,
  { params, body: sent, token = getClientAuthToken(), ...init }: ApiRequest = {},
): Promise<T> {
  const search = params ? `?${new URLSearchParams(params)}` : '';
  const response = await fetch(`${basePath}/api/${path}${search}`, {
    ...init,
    ...(sent !== undefined && { body: JSON.stringify(sent) }),
    headers: {
      Accept: 'application/json',
      ...(sent !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
  });
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    throw new InsightsError(response.status, body?.error);
  }

  return body as T;
}

/** The account must set up two-factor sign-in before the API answers it anything else. */
export const isSetupRequired = (error: unknown) =>
  error instanceof InsightsError && error.code === 'two-factor-error-setup-required';

/**
 * A request from a page that needs someone signed in. The token goes out with the first request,
 * with no check ahead of it: a request that turns out to be signed out sends the reader to sign in,
 * and back here afterwards.
 */
export async function requestApi<T>(path: string, request?: ApiRequest): Promise<T> {
  try {
    return await callApi<T>(path, request);
  } catch (error) {
    const isSignedOut = error instanceof InsightsError && error.status === 401;

    if (isSignedOut || isSetupRequired(error)) {
      const { pathname, search, hash } = window.location;

      setReturnUrl(pathname.slice(basePath.length) + search + hash);
      browser.goTo(isSignedOut ? '/login' : '/login/two-factor/setup');
    }

    throw error;
  }
}

export const requestInsights = <T>(path: string, init?: Parameters<typeof requestApi>[1]) =>
  requestApi<T>(`insights/${path}`, init);

/** Reads one route of an app, and keeps the last answer on screen while the next one loads. */
export function useInsights<T>(
  app: InsightsApp,
  route: string,
  params: Record<string, string> = {},
  options: { refetchInterval?: number } = {},
) {
  return useQuery<T, InsightsError>({
    queryKey: ['insights', app, route, params],
    queryFn: ({ signal }) => requestInsights<T>(`${app}/${route}`, { params, signal }),
    placeholderData: (previous, query) => (query?.queryKey[1] === app ? previous : undefined),
    ...options,
  });
}

/** True once the element has come near the screen, so panels far down the page load when needed. */
export function useSeen(ref: RefObject<HTMLElement | null>) {
  const [isSeen, setIsSeen] = useState(false);

  useEffect(() => {
    if (isSeen) {
      return;
    }

    const observer = new IntersectionObserver(
      entries => setIsSeen(entries.some(entry => entry.isIntersecting)),
      { rootMargin: '600px' },
    );

    observer.observe(ref.current);

    return () => observer.disconnect();
  }, [isSeen, ref]);

  return isSeen;
}

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));

    observer.observe(ref.current);

    return () => observer.disconnect();
  }, []);

  return [ref, width] as const;
}
