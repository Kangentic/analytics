'use client';
import { type ReactNode, useSyncExternalStore } from 'react';

const neverChanges = () => () => {};

/**
 * Draws its children in the browser alone. For a page that depends on what this browser remembers,
 * which the page built ahead of time cannot know, and would otherwise ask for the wrong range first.
 */
export function Hydrated({ children }: { children: ReactNode }) {
  // False on the server and for the pass that takes over its page, true before anything is painted.
  const isHydrated = useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );

  return isHydrated ? children : null;
}
