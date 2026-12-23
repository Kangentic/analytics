import { useEffect, useState } from 'react';
import { THEME_KEY } from '../theme';

export type Theme = 'light' | 'dark';

export function useTheme() {
  const [theme, setTheme] = useState<Theme>();
  const [isPicked, setIsPicked] = useState(false);

  // The layout's script picked the theme before this ran.
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme as Theme);
    setIsPicked(['light', 'dark'].includes(localStorage.getItem(THEME_KEY)));
  }, []);

  return {
    /** What the page is drawn in. */
    theme,
    /** What the reader chose, or null to go with the device. */
    choice: isPicked ? theme : null,
    pickTheme(next: Theme | null) {
      const shown = next ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

      document.documentElement.dataset.theme = shown;
      setTheme(shown);
      setIsPicked(Boolean(next));

      // Kept as it is, not as JSON: the layout's script compares the text.
      if (next) {
        localStorage.setItem(THEME_KEY, next);
      } else {
        localStorage.removeItem(THEME_KEY);
      }
    },
  };
}
