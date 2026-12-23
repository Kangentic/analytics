import { useSyncExternalStore } from 'react';
import { THEME_KEY } from '../theme';

export type Theme = 'light' | 'dark';

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

/** The top bar and Settings both pick it, on one page, so neither keeps a copy of its own. */
export function useTheme() {
  // The layout's script picked the theme before this ran.
  const theme = useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.theme as Theme,
    () => undefined,
  );
  const isPicked = useSyncExternalStore(
    subscribe,
    () => ['light', 'dark'].includes(localStorage.getItem(THEME_KEY)),
    () => false,
  );

  return {
    /** What the page is drawn in. */
    theme,
    /** What the reader chose, or null to go with the device. */
    choice: isPicked ? theme : null,
    pickTheme(next: Theme | null) {
      const shown = next ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

      document.documentElement.dataset.theme = shown;

      // Kept as it is, not as JSON: the layout's script compares the text.
      if (next) {
        localStorage.setItem(THEME_KEY, next);
      } else {
        localStorage.removeItem(THEME_KEY);
      }

      for (const listener of listeners) {
        listener();
      }
    },
  };
}
