'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { INSIGHTS_APP_KEYS, INSIGHTS_APPS } from '@/lib/insights/apps';
import { describeWindow, useLive } from './activityPanels';
import { useInsightsContext } from './context';
import { formatExact } from './format';
import { Icon, MenuItem, Popover } from './pieces';
import styles from './TopBar.module.css';
import { writeView } from './view';

const basePath = process.env.basePath || '';

const UMAMI_PAGES = [
  ['Boards', '/boards'],
  ['Websites', '/websites'],
  ['Settings', '/settings'],
];

/** Kangentic's mark: three columns of a board, with a card in the middle one. */
function Mark() {
  return (
    <svg width="24" height="24" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="50" fill="#c0562f" />
      <g transform="translate(-9 -9) scale(1.18)">
        <rect x="27" y="25" width="12.5" height="44" rx="3" className={styles.markCut} />
        <rect x="43.5" y="25" width="12.5" height="24" rx="3" className={styles.markCut} />
        <rect x="60" y="25" width="12.5" height="44" rx="3" className={styles.markCut} />
        <rect x="43.5" y="55" width="12.5" height="14" rx="3" fill="#e8a33d" />
      </g>
    </svg>
  );
}

function useTheme() {
  const [theme, setTheme] = useState<string>();

  // The layout's script picked the theme before this ran.
  useEffect(() => setTheme(document.documentElement.dataset.theme), []);

  return {
    theme,
    pickTheme(next: 'light' | 'dark') {
      document.documentElement.dataset.theme = next;
      // Umami's own pages read the same key.
      localStorage.setItem('theme', next);
      setTheme(next);
    },
  };
}

function LiveCount() {
  const { app } = useInsightsContext();
  const { data } = useLive(app);

  if (!data) {
    return null;
  }

  return (
    <a className={styles.live} href="#panel-live" title={describeWindow(data.minutes)}>
      <i data-on={data.users > 0 || undefined} />
      {formatExact(data.users)} <span>active now</span>
    </a>
  );
}

export function TopBar() {
  const { app, view } = useInsightsContext();
  const { theme, pickTheme } = useTheme();

  return (
    <header className={styles.bar}>
      <Link href="/" className={styles.home} aria-label="Kangentic analytics">
        <Mark />
        <span>Analytics</span>
      </Link>
      <nav className={styles.apps} aria-label="Apps">
        {INSIGHTS_APP_KEYS.map(key => (
          <Link
            key={key}
            // The range carries over. The filters do not: another app has other pages and versions.
            href={`/insights/${key}${writeView({ ...view, filters: {} })}`}
            aria-current={key === app ? 'page' : undefined}
          >
            {INSIGHTS_APPS[key].name}
          </Link>
        ))}
      </nav>
      <LiveCount />
      <Popover align="end" name="Menu" className={styles.menu} label={<Icon name="menu" />}>
        {close => (
          <>
            <MenuItem
              isChecked={theme === 'dark'}
              onClick={() => {
                pickTheme(theme === 'dark' ? 'light' : 'dark');
                close();
              }}
            >
              Dark
            </MenuItem>
            <hr className={styles.rule} />
            {/* Plain links: these pages have a layout of their own, so they always load whole. */}
            {UMAMI_PAGES.map(([name, path]) => (
              <a key={path} className={styles.link} href={`${basePath}${path}`}>
                {name}
              </a>
            ))}
            <hr className={styles.rule} />
            <a className={styles.link} href={`${basePath}/logout`}>
              Sign out
            </a>
          </>
        )}
      </Popover>
    </header>
  );
}
