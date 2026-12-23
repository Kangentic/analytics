'use client';
import Link from 'next/link';
import { INSIGHTS_APP_KEYS, INSIGHTS_APPS, type InsightsApp } from '@/lib/insights/apps';
import { describeWindow, useLive } from './activityPanels';
import { useInsightsContext } from './context';
import { formatExact } from './format';
import { Icon, LiveDot, Mark, Popover } from './pieces';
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

function ThemeButton() {
  const { theme, pickTheme } = useTheme();
  const other = theme === 'dark' ? 'light' : 'dark';

  return (
    <button
      type="button"
      className={styles.tool}
      aria-label="Dark mode"
      aria-pressed={theme === 'dark'}
      title={`Switch to ${other} mode`}
      onClick={() => pickTheme(other)}
    >
      {/* Both, and the style sheet shows one: the server that draws this does not know the theme. */}
      <span className={styles.inLight}>
        <Icon name="moon" size={20} />
      </span>
      <span className={styles.inDark}>
        <Icon name="sun" size={20} />
      </span>
    </button>
  );
}

/** On every page. Outside an app, as in Settings, there is no app to count and no range to keep. */
export function TopBar() {
  const context = useInsightsContext();
  const { period } = usePreferences();
  // The range carries over. The filters do not: another app has other pages and versions.
  const search = context ? writeView({ ...context.view, filters: {} }, period) : '';

  return (
    <header className={styles.bar}>
      {/* By name where an app is open. The root address draws the same one, but the router would write
          that entry without the app in it, and Back would then draw whichever was opened last. */}
      <Link
        href={context ? `/${context.app}` : '/'}
        className={styles.home}
        aria-label="Kangentic analytics"
      >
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
      <div className={styles.tools}>
        <ThemeButton />
        <Popover
          align="end"
          name="Menu"
          className={styles.tool}
          label={
            <>
              <Icon name="menu" size={20} />
              <span className={styles.word}>Menu</span>
            </>
          }
        >
          {close => (
            <>
              <Link className={styles.link} href="/settings" onClick={close}>
                <Icon name="gear" size={18} />
                Settings
              </Link>
              {/* Loads whole, so that nothing the account read stays in the page. */}
              <a className={styles.link} data-tone="danger" href={`${basePath}/logout`}>
                <Icon name="signOut" size={18} />
                Sign out
              </a>
            </>
          )}
        </Popover>
      </div>
    </header>
  );
}
