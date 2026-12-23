'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';

/**
 * A link to a place in its own page makes a history entry that the router did not write, and coming
 * Back to one from another page would change the address and nothing else. Written again through the
 * router's own replaceState, it is an entry like any other, with whatever a page keeps in it.
 */
function handToRouter() {
  const { state } = window.history;

  // How the router marks an entry as its own. It loads the page again for one with anything else.
  if (!state?.__NA) {
    window.history.replaceState(state, '', window.location.href);
  }
}

export function InsightsProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false, refetchOnWindowFocus: false, staleTime: 60_000 },
        },
      }),
  );

  useEffect(() => {
    window.addEventListener('hashchange', handToRouter);

    return () => window.removeEventListener('hashchange', handToRouter);
  }, []);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
