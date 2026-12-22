export interface BreakdownRow {
  /** The stored value, as a filter takes it. Null when it is not known. */
  value: string | null;
  label: string;
  users: number;
  /** Events, views or visits, as the dimension's `counts` says. */
  count: number;
}

export type BreakdownRows = Record<string, BreakdownRow[]>;

export interface InsightsMetric {
  id: string;
  label: string;
  help: string;
  unit: 'count' | 'percent' | 'seconds';
  /** Which way is good news. */
  better: 'higher' | 'lower';
  value: number | null;
  previous: number | null;
  /** One value per bucket, in the same order. */
  series: (number | null)[];
  previousSeries: (number | null)[];
}

export interface InsightsSummary {
  metrics: InsightsMetric[];
  breakdowns: BreakdownRows;
  /** People active by weekday (Monday first) and hour, on the viewer's clock. */
  hours: number[][];
  /** Which version people ran in each bucket: the busiest ones, then everything else. */
  versions: { label: string; series: number[] }[] | null;
}
