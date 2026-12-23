import { beforeEach, expect, test, vi } from 'vitest';
import { INSIGHTS_APP_KEYS } from '@/lib/insights/apps';
import { DIMENSIONS } from '@/lib/insights/dimensions';
import { resolveRange } from '@/lib/insights/range';
import { getAppSessionTotals } from './getAppSessionTotals';
import { getInsightsProperties } from './getInsightsProperties';
import { getScope } from './scope';

const { rawQuery } = vi.hoisted(() => ({ rawQuery: vi.fn() }));

vi.mock('@/lib/prisma', () => ({ default: { rawQuery } }));
vi.mock('@/lib/clickhouse', () => ({ default: {} }));

const range = resolveRange({ period: '30d', timezone: 'UTC' }, new Date('2026-06-17T12:00:00Z'));
const uncompared = { ...range, previous: null };

/** What a filter puts in a query: its value, or the people or visits it was turned into. */
const FILTER = /filter_|from did_|from launches|from arrivals/;

beforeEach(() => {
  rawQuery.mockReset().mockResolvedValue([]);
});

test('guarded asks what where does, with every filter out of sight', () => {
  for (const app of INSIGHTS_APP_KEYS) {
    const everything = getScope({ app, range, filters: {} });

    expect(everything.guarded).toBe(everything.where);

    for (const id of Object.keys(DIMENSIONS[app])) {
      const { guarded, where } = getScope({ app, range, filters: { [id]: 'x' } });
      const [hidden, filter] = guarded.match(/case when ([\s\S]*) then true end$/) ?? ['', ''];

      expect(filter, `${app} ${id}`).toMatch(FILTER);
      // The dates stay in sight: without them Postgres would read all the app ever sent.
      expect(guarded.replace(hidden, filter), `${app} ${id}`).toBe(where);
      expect(guarded.replace(hidden, ''), `${app} ${id}`).not.toMatch(FILTER);
    }
  }
});

// Seen by Postgres, a filter it took for a rare one made it read properties again for every launch,
// or look up every event's on its own: 6 and 10 seconds where one or less will do. The answers are
// the same either way, so only the text can show it.
test('no filter decides how events are joined to their properties', async () => {
  const joins = [
    { app: 'desktop', query: getAppSessionTotals, range },
    ...INSIGHTS_APP_KEYS.map(app => ({ app, query: getInsightsProperties, range: uncompared })),
  ] as const;

  for (const { app, query, range } of joins) {
    for (const id of Object.keys(DIMENSIONS[app])) {
      const asked = { app, range, filters: { [id]: 'x' } };
      const { ctes, guarded } = getScope(asked);
      await query(asked);

      const sql: string = rawQuery.mock.lastCall[0];
      const seen = [...ctes, guarded].reduce((text, part) => text.replaceAll(part, ''), sql);

      expect(sql, `${query.name} ${app} ${id}`).toContain(guarded);
      expect(seen, `${query.name} ${app} ${id}`).toContain('from event_data');
      expect(seen, `${query.name} ${app} ${id}`).not.toMatch(FILTER);
    }
  }
});
