import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { INSIGHTS_APP_KEYS } from '@/lib/insights/apps';
import { DIMENSIONS } from '@/lib/insights/dimensions';
import { resolveRange } from '@/lib/insights/range';
import { getScope, joinPropertiesSQL, LAUNCH_COLUMNS, VIEW_COLUMNS } from './scope';

vi.mock('@/lib/prisma', () => ({ default: {} }));
vi.mock('@/lib/clickhouse', () => ({ default: {} }));

const range = resolveRange({ period: '7d', timezone: 'UTC' }, new Date('2026-06-17T12:00:00Z'));

/**
 * The statement that makes an index what it is today, or nothing once it is dropped. An index is
 * changed by a migration that builds it again, so the last statement to name it decides.
 */
function newestIndex(index: string) {
  const statement = readdirSync('prisma/migrations')
    .filter(name => /^\d+_/.test(name))
    .sort((first, second) => Number.parseInt(first, 10) - Number.parseInt(second, 10))
    .map(name => readFileSync(`prisma/migrations/${name}/migration.sql`, 'utf8'))
    .flatMap(sql => sql.replace(/^\s*--.*$/gm, '').split(';'))
    .findLast(each => each.includes(index));

  return statement && /^\s*create index/i.test(statement) ? statement : '';
}

test('no query keeps every event of a visit or a session in memory', () => {
  const folder = 'src/queries/sql/insights';
  const collecting = readdirSync(folder)
    .filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .filter(name => /array_agg\(|string_agg\(/.test(readFileSync(`${folder}/${name}`, 'utf8')));

  expect(collecting).toEqual([]);
});

describe('getScope', () => {
  test('never writes a filter value into the SQL', () => {
    const hostile = `x' or 1=1; --`;

    for (const app of INSIGHTS_APP_KEYS) {
      for (const id of Object.keys(DIMENSIONS[app])) {
        const { ctes, from, where, params } = getScope({ app, range, filters: { [id]: hostile } });

        expect([...ctes, from, where].join('\n')).not.toContain(hostile);
        expect(params[`filter_${id}`]).toBe(hostile);
      }
    }
  });

  test('every dimension changes what is read', () => {
    for (const app of INSIGHTS_APP_KEYS) {
      const everything = getScope({ app, range, filters: {} });

      for (const id of Object.keys(DIMENSIONS[app])) {
        expect(getScope({ app, range, filters: { [id]: 'x' } }).where, `${app} ${id}`).not.toBe(
          everything.where,
        );
      }
    }
  });

  test('joins the session only for a filter that needs it', () => {
    const joined = (filters: Record<string, string>) =>
      getScope({ app: 'desktop', range, filters }).from.includes('join session');

    expect(joined({})).toBe(false);
    expect(joined({ version: '1.0.0' })).toBe(false);
    expect(joined({ country: 'US' })).toBe(true);
  });

  test('judges what people did in each period on its own', () => {
    const { ctes, where } = getScope({ app: 'desktop', range, filters: { agent: 'claude' } });

    expect(ctes[0]).toContain('did_agent as materialized');
    expect(where).toContain('select session_id, current from did_agent');
  });
});

describe('the parts of a scope', () => {
  test('a filter on a view stays out of the conditions for a whole visit or session', () => {
    const { where, whole, match } = getScope({
      app: 'mobile',
      range,
      filters: { screen: '/board', country: 'DE' },
    });

    expect(match).toContain('{{filter_screen}}');
    expect(where).toContain('{{filter_screen}}');
    expect(where).toContain('{{filter_country}}');
    expect(whole).not.toContain('{{filter_screen}}');
    expect(whole).toContain('{{filter_country}}');
  });

  test('without one the two are the same', () => {
    const { where, whole, match } = getScope({ app: 'mobile', range, filters: { country: 'DE' } });

    expect(whole).toBe(where);
    expect(match).toBeNull();
  });

  test('looks for launches from before the period it compares with', () => {
    const { params } = getScope({ app: 'desktop', range, filters: { chip: 'arm64' } });
    const days = (+range.previous.startDate - +(params.launchStartDate as Date)) / 86400000;

    expect(days).toBe(90);
  });
});

describe('joinPropertiesSQL', () => {
  const readsOf = (sql: string) => sql.split('union all').map(read => read.replace(/\s+/g, ' '));

  test('reads each period on its own, so that both are looked up by their dates', () => {
    const reads = readsOf(joinPropertiesSQL(range, ['agent', 'model']));

    expect(reads).toHaveLength(2);
    expect(reads[0]).toContain('created_at between {{startDate}} and {{endDate}}');
    expect(reads[1]).toContain('created_at between {{previousStartDate}} and {{previousEndDate}}');

    for (const read of reads) {
      expect(read).toContain('website_id = {{websiteId::uuid}}');
      expect(read).toContain("data_key in ('agent', 'model')");
      expect(read).not.toMatch(/\bor\b/);
    }
  });

  test('joins an event once when one period ends as the next begins', () => {
    const startAt = Date.parse('2026-06-10T09:30:00Z');
    const meeting = resolveRange(
      { startAt, endAt: startAt + 24 * 60 * 60 * 1000, timezone: 'UTC' },
      new Date('2026-06-17T12:00:00Z'),
    );

    expect(meeting.previous.endDate).toEqual(meeting.startDate);
    expect(readsOf(joinPropertiesSQL(meeting, ['agent']))[1]).toContain(
      'created_at < {{startDate}}',
    );
  });

  test('reads one period when there is nothing to compare with', () => {
    const sql = joinPropertiesSQL({ ...range, previous: null }, ['agent']);

    expect(readsOf(sql)).toHaveLength(1);
    expect(sql).not.toContain('previous');
  });
});

describe('the index of launches', () => {
  const folder = 'src/queries/sql/insights';

  test('holds the launches, by person and then by time', () => {
    const index = newestIndex('website_event_launch_idx');

    expect(index).toContain('("website_id", "session_id", "created_at")');
    expect(index).toContain(`WHERE "event_name" = 'app_launch'`);
  });

  // Postgres uses a partial index only when it can tell that the query asks for nothing else, which
  // a parameter would hide from it.
  test('is asked for by name in the text, never by a parameter', () => {
    const sources = readdirSync(folder)
      .filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .map(name => ({ name, source: readFileSync(`${folder}/${name}`, 'utf8') }))
      .filter(({ source }) => source.includes('app_launch'));

    // Every query that looks a launch up: one that passed the name as a parameter would drop out.
    expect(sources.map(({ name }) => name).sort()).toEqual([
      'getAppSessionTotals.ts',
      'getAppSessions.ts',
      'getInsightsProperties.ts',
      'scope.ts',
    ]);

    for (const { name, source } of sources) {
      const asked = source.split('app_launch').length - 1;

      expect(source.match(/event_name = 'app_launch'/g), name).toHaveLength(asked);
    }
  });
});

describe('the dimension list', () => {
  test('has a column behind every dimension that needs one', () => {
    for (const app of INSIGHTS_APP_KEYS) {
      for (const [id, { scope }] of Object.entries(DIMENSIONS[app])) {
        if (scope === 'view') expect(VIEW_COLUMNS[app], id).toHaveProperty(id);
        if (scope === 'launch') expect(LAUNCH_COLUMNS[app], id).toHaveProperty(id);
        if (scope === 'visit') expect(['entry', 'channel']).toContain(id);
      }
    }
  });

  test('has every property it reads in event_data_insights_idx', () => {
    // A property missing from the index still answers, by reading the whole table.
    const index = newestIndex('event_data_insights_idx');
    const indexed = [...index.slice(index.indexOf('IN (')).matchAll(/'([^']+)'/g)].map(
      match => match[1],
    );
    const used = Object.values(DIMENSIONS).flatMap(dimensions =>
      Object.values(dimensions).flatMap(({ scope, key }) => (scope === 'did' && key ? [key] : [])),
    );

    expect(indexed.sort()).toEqual([...new Set([...used, 'lastRunUptimeSeconds'])].sort());
  });
});
