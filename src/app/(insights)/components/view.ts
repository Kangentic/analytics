import { usePathname, useSearchParams } from 'next/navigation';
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

const isDate = (value: string | null) =>
  Boolean(value && DATE.test(value) && !Number.isNaN(Date.parse(value)));

/** Reads an address, leaving out whatever this app has no use for. */
export function readView(app: InsightsApp, search: URLSearchParams): View {
  const period = search.get('period') as InsightsPeriod;
  const compare = search.get('compare') as InsightsCompare;
  const [from, to] = [search.get('from'), search.get('to')];
  const filters: Record<string, string> = {};

  for (const id of Object.keys(DIMENSIONS[app])) {
    const value = search.get(id);

    if (value) {
      filters[id] = value;
    }
  }

  return {
    period: INSIGHTS_PERIODS.includes(period) ? period : DEFAULT_INSIGHTS_PERIOD,
    ...(isDate(from) && isDate(to) && from <= to && { from, to }),
    compare: INSIGHTS_COMPARE.includes(compare) ? compare : 'prev',
    filters,
  };
}

/** The address of a view, with the defaults left out. */
export function writeView({ period, from, to, compare, filters }: View) {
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

  return search.size ? `?${search}` : '';
}

const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** The range and filters as the API takes them. */
export function getQuery({ period, from, to, filters }: View): Record<string, string> {
  const range =
    from && to
      ? {
          // No time zone in the text, so both are read as the reader's own midnight.
          startAt: String(Date.parse(`${from}T00:00:00`)),
          endAt: String(Date.parse(`${to}T23:59:59.999`)),
        }
      : { period };

  return { ...range, timezone: timezone(), ...filters };
}

export function useView(app: InsightsApp) {
  const search = useSearchParams();
  const pathname = usePathname();
  const view = useMemo(() => readView(app, new URLSearchParams(search)), [app, search]);

  // The page is the same whatever the address says after the question mark, so nothing is fetched
  // from the server for it. Next keeps useSearchParams in step with the history.
  const setView = useCallback(
    (changes: Partial<View>) => {
      const address = `${pathname}${writeView({ ...view, ...changes })}`;

      // Next leaves the base path out of a pathname, and history takes an address as it is.
      window.history.pushState(null, '', `${process.env.basePath || ''}${address}`);
    },
    [pathname, view],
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
