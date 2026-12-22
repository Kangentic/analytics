import { type UseQueryOptions, useQuery } from '@tanstack/react-query';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { getClientAuthToken } from '@/lib/client';
import type { InsightsApp } from '@/lib/insights/apps';
import { setReturnUrl } from '@/lib/return-url';

const basePath = process.env.basePath || '';

export class InsightsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Leaves for a page outside the dashboard. Its own function, so that a test can stand in for it. */
export const browser = {
  goTo(path: string) {
    window.location.assign(`${basePath}${path}`);
  },
};

/**
 * One request to the API. The token goes out with the first request, with no check
 * ahead of it: a request that turns out to be signed out sends the reader to sign in, and back
 * here afterwards.
 */
export async function requestApi<T>(
  path: string,
  { params, ...init }: RequestInit & { params?: Record<string, string> } = {},
): Promise<T> {
  const token = getClientAuthToken();
  const search = params ? `?${new URLSearchParams(params)}` : '';
  const response = await fetch(`${basePath}/api/${path}${search}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init.body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
  });
  const body = await response.json().catch(() => null);

  if (response.ok) {
    return body as T;
  }

  if (response.status === 401) {
    setReturnUrl(window.location.pathname.slice(basePath.length) + window.location.search);
    browser.goTo('/login');
  } else if (body?.error?.code === 'two-factor-error-setup-required') {
    // Umami's own pages walk through the setup, wherever in them one lands.
    browser.goTo('/boards');
  }

  throw new InsightsError(
    body?.error?.message ?? `The server answered ${response.status}.`,
    response.status,
  );
}

export const requestInsights = <T>(path: string, init?: Parameters<typeof requestApi>[1]) =>
  requestApi<T>(`insights/${path}`, init);

/** Reads one route of an app, and keeps the last answer on screen while the next one loads. */
export function useInsights<T>(
  app: InsightsApp,
  route: string,
  params: Record<string, string> = {},
  options: Pick<UseQueryOptions<T, InsightsError>, 'enabled' | 'refetchInterval'> = {},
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
