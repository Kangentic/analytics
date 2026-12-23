'use client';
import Link from 'next/link';
import { INSIGHTS_APP_KEYS, INSIGHTS_APPS, type InsightsApp } from '@/lib/insights/apps';
import { describeWindow, useLive } from './activityPanels';
import { useInsightsContext } from './context';
import { formatExact } from './format';
import { Icon, LiveDot, Mark, MenuItem, Popover } from './pieces';
import { usePreferences } from './preferences';
import styles from './TopBar.module.css';
import { useTheme } from './useTheme';
import { writeView } from './view';

const basePath = process.env.basePath || '';

function LiveCount({ app }: { app: InsightsApp }) {
  const { data } = useLive(app);

  if (!data) {
    return null;
  }

  return (
    <a className={styles.live} href="#panel-live" title={describeWindow(data.minutes)}>
      <LiveDot isOn={data.users > 0} />
      {formatExact(data.users)} <span>active now</span>
    </a>
  );
}

/** On every page. Outside an app, as in Settings, there is no app to count and no range to keep. */
export function TopBar() {
  const context = useInsightsContext();
  const { period } = usePreferences();
  const { theme, pickTheme } = useTheme();
  // The range carries over. The filters do not: another app has other pages and versions.
  const search = context ? writeView({ ...context.view, filters: {} }, period) : '';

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
            href={`/${key}${search}`}
            aria-current={key === context?.app ? 'page' : undefined}
          >
            <Icon name={key} size={18} />
            {INSIGHTS_APPS[key].name}
          </Link>
        ))}
      </nav>
      {context && <LiveCount app={context.app} />}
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
            <Link className={styles.link} href="/settings" onClick={close}>
              Settings
            </Link>
            {/* Loads whole, so that nothing the account read stays in the page. */}
            <a className={styles.link} href={`${basePath}/logout`}>
              Sign out
            </a>
          </>
        )}
      </Popover>
    </header>
  );
}
