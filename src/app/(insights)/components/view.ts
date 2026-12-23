import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import type { InsightsApp } from '@/lib/insights/apps';
import { DIMENSIONS } from '@/lib/insights/dimensions';
import {
  DEFAULT_INSIGHTS_PERIOD,
  INSIGHTS_COMPARE,
  INSIGHTS_PERIODS,
  type InsightsCompare,
  type InsightsPeriod,
} from '@/lib/insights/periods';
import { getDayEnd, getDayStart, getTimezone, usePreferences } from './preferences';

/** What the page is showing. It lives in the address, so a view can be shared, and Back undoes. */
export interface View {
  period: InsightsPeriod;
  /** Both or neither: a custom range of whole local days, YYYY-MM-DD, in place of the period. */
  from?: string;
  to?: string;
  compare: InsightsCompare;
  filters: Record<string, string>;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A day there is: Chrome reads February 31 as one in March. */
function isDate(value: string | null) {
  const at = value && DATE.test(value) ? Date.parse(value) : Number.NaN;

  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(value);
}

/**
 * Reads an address, leaving out whatever this app has no use for.
 *
 * An address that says nothing opens on the range its reader likes to start from. One that says
 * anything means the same to everyone it is sent to, so there a missing period is always the 24
 * hours it has always been.
 */
export function readView(
  app: InsightsApp,
  search: URLSearchParams,
  usualPeriod: InsightsPeriod = DEFAULT_INSIGHTS_PERIOD,
): View {
  const period = search.get('period') as InsightsPeriod;
  const compare = search.get('compare') as InsightsCompare;
  const [from, to] = [search.get('from'), search.get('to')];
  const dimensions = Object.keys(DIMENSIONS[app]);
  const isBare = !['period', 'compare', 'from', 'to', ...dimensions].some(id => search.has(id));
  const filters: Record<string, string> = {};

  for (const id of dimensions) {
    const value = search.get(id);

    if (value) {
      filters[id] = value;
    }
  }

  return {
    period: INSIGHTS_PERIODS.includes(period)
      ? period
      : isBare
        ? usualPeriod
        : DEFAULT_INSIGHTS_PERIOD,
    ...(isDate(from) && isDate(to) && from <= to && { from, to }),
    compare: INSIGHTS_COMPARE.includes(compare) ? compare : 'prev',
    filters,
  };
}

/** The address of a view, with the defaults left out. */
export function writeView(
  { period, from, to, compare, filters }: View,
  usualPeriod: InsightsPeriod = DEFAULT_INSIGHTS_PERIOD,
) {
  const search = new URLSearchParams();

  if (from && to) {
    search.set('from', from);
    search.set('to', to);
  } else if (period !== DEFAULT_INSIGHTS_PERIOD) {
    search.set('period', period);
  }

  if (compare !== 'prev') {
    search.set('compare', compare);
  }

  for (const [id, value] of Object.entries(filters)) {
    search.set(id, value);
  }

  // Nothing left to say would open on the reader's usual range, so 24 hours is said after all.
  if (!search.size && usualPeriod !== DEFAULT_INSIGHTS_PERIOD) {
    search.set('period', period);
  }

  return search.size ? `?${search}` : '';
}

/** The range and filters as the API takes them. */
export function getQuery(
  { period, from, to, filters }: View,
  timezone = getTimezone(),
): Record<string, string> {
  const range =
    from && to
      ? {
          startAt: String(getDayStart(from, timezone)),
          endAt: String(getDayEnd(to, timezone)),
        }
      : { period };

  return { ...range, timezone, ...filters };
}

export function useView(app: InsightsApp) {
  const search = useSearchParams();
  const { period: usualPeriod } = usePreferences();
  const view = useMemo(
    () => readView(app, new URLSearchParams(search), usualPeriod),
    [app, search, usualPeriod],
  );

  // The page is the same whatever the address says after the question mark, so nothing is fetched
  // from the server for it. Next keeps useSearchParams in step with the history. The address names
  // the app, also from the home page, or a copied link would open the app its reader opened last.
  const setView = useCallback(
    (changes: Partial<View>) => {
      const address = `/${app}${writeView({ ...view, ...changes }, usualPeriod)}`;

      // Next leaves the base path out of its own addresses, and history takes one as it is.
      window.history.pushState(null, '', `${process.env.basePath || ''}${address}`);
    },
    [app, view, usualPeriod],
  );

  const toggleFilter = useCallback(
    (id: string, value: string) => {
      const { [id]: current, ...others } = view.filters;

      setView({ filters: current === value ? others : { ...others, [id]: value } });
    },
    [setView, view.filters],
  );

  return { view, setView, toggleFilter };
}
