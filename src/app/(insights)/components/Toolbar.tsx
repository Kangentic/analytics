'use client';
import { type ReactNode, useState } from 'react';
import { DIMENSIONS } from '@/lib/insights/dimensions';
import {
  INSIGHTS_COMPARE,
  INSIGHTS_PERIODS,
  type InsightsCompare,
  type InsightsPeriod,
} from '@/lib/insights/periods';
import { useInsightsContext } from './context';
import { nameBucket } from './format';
import { Icon, MenuItem, Popover, Segments } from './pieces';
import styles from './Toolbar.module.css';

const PERIOD_NAMES: Record<InsightsPeriod, string> = {
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  '12mo': 'Last 12 months, by week',
};

const COMPARE_NAMES: Record<InsightsCompare, string> = {
  prev: 'Period before',
  yoy: 'Year before',
  none: 'Nothing',
};

const toDate = (date: Date) => date.toLocaleDateString('sv-SE');

function CustomRange({ close }: { close: () => void }) {
  const { view, setView } = useInsightsContext();
  const today = toDate(new Date());
  const [from, setFrom] = useState(view.from ?? toDate(new Date(Date.now() - 13 * 86400000)));
  const [to, setTo] = useState(view.to ?? today);

  return (
    <form
      className={styles.custom}
      onSubmit={event => {
        event.preventDefault();
        setView({ from, to });
        close();
      }}
    >
      <label>
        From
        <input
          type="date"
          required
          max={to || today}
          value={from}
          onChange={event => setFrom(event.target.value)}
        />
      </label>
      <label>
        To
        <input
          type="date"
          required
          min={from}
          max={today}
          value={to}
          onChange={event => setTo(event.target.value)}
        />
      </label>
      <button type="submit">Show these days</button>
    </form>
  );
}

export function Toolbar({ children }: { children?: ReactNode }) {
  const { app, view, setView, toggleFilter, summary } = useInsightsContext();
  const { from, to, period, compare } = view;
  const filters = Object.entries(view.filters);
  const names = new Map(summary.data?.filters.map(filter => [filter.id, filter]));
  const shortDate = (date: string) => nameBucket(date, 'day').replace(/^\w+,? /, '');

  return (
    <div className={styles.toolbar}>
      <Segments
        label="Range"
        options={INSIGHTS_PERIODS.map(value => ({
          value,
          label: value,
          title: PERIOD_NAMES[value],
        }))}
        value={from ? null : period}
        onChange={value => setView({ period: value, from: undefined, to: undefined })}
      />
      <Popover
        name="Pick the days"
        className={styles.quiet}
        label={from ? `${shortDate(from)} to ${shortDate(to)}` : 'Custom'}
      >
        {close => <CustomRange close={close} />}
      </Popover>
      <Popover
        className={styles.quiet}
        label={
          <>
            <span>Compared with</span> {COMPARE_NAMES[compare].toLowerCase()}
            <Icon name="chevron" size={14} />
          </>
        }
      >
        {close =>
          INSIGHTS_COMPARE.map(value => (
            <MenuItem
              key={value}
              isChecked={value === compare}
              onClick={() => {
                setView({ compare: value });
                close();
              }}
            >
              {COMPARE_NAMES[value]}
            </MenuItem>
          ))
        }
      </Popover>
      {filters.length > 0 ? (
        <ul className={styles.filters} aria-label="Filters">
          {filters.map(([id, value]) => {
            const name = names.get(id);

            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => toggleFilter(id, value)}
                  title="Click to stop filtering by it"
                >
                  <span>{DIMENSIONS[app][id].heading}</span>
                  <b>{name?.value === value ? name.label : value}</b>
                  <Icon name="close" size={12} />
                </button>
              </li>
            );
          })}
          {filters.length > 1 && (
            <li>
              <button type="button" data-clear onClick={() => setView({ filters: {} })}>
                Clear all
              </button>
            </li>
          )}
        </ul>
      ) : (
        <p className={styles.tip}>Click any row to filter by it</p>
      )}
      {children}
    </div>
  );
}
