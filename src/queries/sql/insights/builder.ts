import type { InsightsApp } from '@/lib/insights/apps';
import { DIMENSIONS } from '@/lib/insights/dimensions';
import { valueLabel } from '@/lib/insights/labels';
import type { InsightsRange } from '@/lib/insights/range';
import type { BreakdownRows, InsightsMetric } from './types';

/**
 * One row of a combined query. `kind` says which part of the answer it belongs to, `a` and `b` are
 * that part's keys, and a null `a` on a counted kind is the whole period.
 */
export interface SummaryRow {
  kind: string;
  current: boolean;
  a: string | null;
  b: string | null;
  users: bigint | number;
  count: bigint | number | null;
}

/** Rows kept per breakdown. Nobody reads past this. */
export const MAX_BREAKDOWN_ROWS = 500;

/** Most people first, and what is not known last, as sortBreakdowns has them. */
export const breakdownOrderSQL = (value: string, users: string, count: string) =>
  `coalesce(${value}, '') = '', ${users} desc, ${count} desc nulls last, ${value}`;

/**
 * One breakdown of a combined query, as SummaryRow has its columns. It is cut to size here and not
 * once it is read: anyone can send events, and a hundred thousand made-up paths would fill the
 * memory of this server. `counts` is the users, the count, and whatever columns the query adds.
 */
export const breakdownSQL = (
  id: string,
  {
    value,
    label = 'null',
    counts,
    from,
  }: Record<'value' | 'counts' | 'from', string> & { label?: string },
) => `(
    select '${id}', true, ${value}, ${label}, ${counts}
    from ${from} group by 3
    order by ${breakdownOrderSQL(value, '5', '6')}
    limit ${MAX_BREAKDOWN_ROWS})`;

/** One decimal, or nothing at all when there was nobody to take a share of. */
export function percent(part: number, whole: number) {
  return whole ? Math.round((part / whole) * 1000) / 10 : null;
}

export function addBreakdownRow(
  breakdowns: BreakdownRows,
  { kind, a, b }: Pick<SummaryRow, 'kind' | 'a' | 'b'>,
  users: number,
  count: number,
) {
  breakdowns[kind] ??= [];
  breakdowns[kind].push({
    value: a === '' ? null : a,
    label: b ?? valueLabel(kind, a),
    users,
    count,
  });
}

/** Most people first, or in the order of the steps. What is not known always comes last: it is a gap, not a ranking. */
export function sortBreakdowns(app: InsightsApp, breakdowns: BreakdownRows): BreakdownRows {
  return Object.fromEntries(
    Object.entries(breakdowns).map(([id, rows]) => [
      id,
      rows.sort(
        (first, second) =>
          Number(first.value === null) - Number(second.value === null) ||
          (DIMENSIONS[app][id]?.isSequence
            ? first.label.localeCompare(second.label)
            : second.users - first.users) ||
          second.count - first.count ||
          first.label.localeCompare(second.label),
      ),
    ]),
  );
}

type MetricDefinition = Pick<InsightsMetric, 'id' | 'label' | 'help'> &
  Partial<Pick<InsightsMetric, 'unit' | 'better'>>;

/** Collects a combined query's rows into metrics whose series line up with the range's buckets. */
export function createSummaryBuilder(range: InsightsRange) {
  const values = {
    current: new Map<string, number | null>(),
    previous: new Map<string, number | null>(),
  };
  const breakdowns: BreakdownRows = {};
  const hours = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const keyOf = (id: string, bucket: string | null) => `${id} ${bucket ?? ''}`;

  return {
    breakdowns,
    hours,

    set(id: string, { current, a }: Pick<SummaryRow, 'current' | 'a'>, value: number | null) {
      values[current ? 'current' : 'previous'].set(keyOf(id, a), value);
    },

    get(id: string, current: boolean, bucket: string | null = null) {
      return values[current ? 'current' : 'previous'].get(keyOf(id, bucket)) ?? 0;
    },

    addHour({ a, b }: Pick<SummaryRow, 'a' | 'b'>, users: number) {
      hours[Number(a) - 1][Number(b)] = users;
    },

    metric({ unit = 'count', better = 'higher', ...definition }: MetricDefinition): InsightsMetric {
      // Nothing happened is a count of zero, but a rate or a length of nothing does not exist.
      const empty = unit === 'count' ? 0 : null;
      const read = (period: 'current' | 'previous', bucket: string | null) => {
        const value = values[period].get(keyOf(definition.id, bucket));
        // A null that was set on purpose says it is not known, which is not the same as nothing.
        return value === undefined ? empty : value;
      };

      return {
        ...definition,
        unit,
        better,
        value: read('current', null),
        previous: range.previous ? read('previous', null) : null,
        series: range.buckets.map(bucket => read('current', bucket)),
        previousSeries: (range.previous?.buckets ?? []).map(bucket => read('previous', bucket)),
      };
    },
  };
}
