import { beforeEach, expect, test, vi } from 'vitest';
import { DIMENSIONS } from '@/lib/insights/dimensions';
import { resolveRange } from '@/lib/insights/range';
import { getAppSessionTotals } from './getAppSessionTotals';

const { rawQuery } = vi.hoisted(() => ({ rawQuery: vi.fn() }));

vi.mock('@/lib/prisma', () => ({ default: { rawQuery } }));
vi.mock('@/lib/clickhouse', () => ({ default: {} }));

const range = resolveRange({ period: '30d', timezone: 'UTC' }, new Date('2026-06-17T12:00:00Z'));

beforeEach(() => {
  rawQuery.mockReset().mockResolvedValue([]);
});

// Seen by Postgres, a filter it takes for a rare one made it read both periods' properties again for
// every launch: 6 seconds where 50 ms do. The answers are the same, so only the text can show it.
test('no filter decides how launches are joined to what they say', async () => {
  for (const id of [null, ...Object.keys(DIMENSIONS.desktop)]) {
    await getAppSessionTotals({ app: 'desktop', range, filters: id ? { [id]: 'x' } : {} });

    const sql: string = rawQuery.mock.lastCall[0];
    const sessions = sql.slice(sql.indexOf('sessions as materialized'));
    const [guarded] = sessions.match(/case when [\s\S]* then true end/) ?? [''];
    const seen = sessions.replace(guarded, '');

    expect(seen, `${id}`).toContain('left join (');
    // Left in sight for the dates and the index of launches, which its own test looks after.
    expect(seen, `${id}`).toContain("website_event.event_name = 'app_launch'");
    expect(seen, `${id}`).toContain('website_event.created_at between {{startDate}}');

    if (id) {
      expect(guarded, id).toMatch(new RegExp(`filter_${id}|did_${id}|launches`));
      expect(seen, id).not.toMatch(/filter_|did_|launches/);
    }
  }
});
