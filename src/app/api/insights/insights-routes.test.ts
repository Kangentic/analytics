import { beforeEach, describe, expect, test, vi } from 'vitest';
import { clearInsightsCache } from '@/lib/insights/cache';
import { DIMENSION_IDS, DIMENSIONS, isPropertyDimension } from '@/lib/insights/dimensions';
import {
  insightsBreakdownPageSchema,
  insightsBreakdownQuerySchema,
  insightsPropertiesQuerySchema,
  insightsPropertiesSchema,
  insightsQuerySchema,
  insightsSessionsQuerySchema,
  insightsSummaryQuerySchema,
  insightsSummarySchema,
} from './schemas';

const { checkAuth, canViewWebsite, rawQuery } = vi.hoisted(() => ({
  checkAuth: vi.fn(),
  canViewWebsite: vi.fn(),
  rawQuery: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ checkAuth }));
vi.mock('@/permissions', () => ({ canViewWebsite }));
vi.mock('@/lib/prisma', () => ({ default: { rawQuery } }));
vi.mock('@/lib/clickhouse', () => ({ default: {} }));
vi.mock('@/lib/load', () => ({ fetchAccount: vi.fn(), fetchWebsite: vi.fn() }));
vi.mock('@/queries/prisma', () => ({ getWebsiteSegment: vi.fn() }));

const SESSION_ID = 'a9e00000-0000-4000-8000-000000000001';

const routes = {
  summary: () => import('./[app]/summary/route'),
  properties: () => import('./[app]/properties/route'),
  breakdown: () => import('./[app]/breakdown/route'),
  growth: () => import('./[app]/growth/route'),
  live: () => import('./[app]/live/route'),
  sessions: () => import('./[app]/sessions/route'),
  session: () => import('./[app]/sessions/[sessionId]/route'),
};

async function get(route: keyof typeof routes, app: string, query = '') {
  const { GET } = await routes[route]();
  const response = await GET(
    new Request(`http://localhost/api/insights/${app}/${route}?${query}`),
    {
      params: Promise.resolve({ app, sessionId: SESSION_ID }),
    },
  );

  return { status: response.status, body: await response.json() };
}

/** Answers the combined website query with a small, made-up day. */
function answerWebsite() {
  const row = (kind: string, a: string | null, users: number, count: number, extra = {}) => ({
    kind,
    current: true,
    a,
    b: null,
    users: BigInt(users),
    count: BigInt(count),
    visits: null,
    bounces: null,
    seconds: null,
    ...extra,
  });

  rawQuery.mockImplementation(async (_sql: string, _params: unknown, name: string) => {
    if (name === 'getInsightsSince') return [{ since: new Date('2020-01-01T00:00:00Z') }];
    if (name === 'getWebsiteSummary') {
      return [
        row('visits', null, 4, 10, { visits: 5n, bounces: 2n, seconds: 100 }),
        row('country', 'US', 3, 0),
        row('country', null, 1, 0),
        row('country', 'DE', 1, 0),
        row('page', '/', 4, 7),
        row('page', '/docs', 2, 3),
        row('hours', '1', 2, 0, { b: '9' }),
      ];
    }
    return [];
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  clearInsightsCache();
  checkAuth.mockResolvedValue({ user: { id: 'user-1' } });
  canViewWebsite.mockResolvedValue(true);
  rawQuery.mockResolvedValue([]);
});

describe('who may ask', () => {
  test.each(Object.keys(routes) as (keyof typeof routes)[])('%s', async route => {
    const query = route === 'breakdown' ? 'dimension=country' : '';

    checkAuth.mockResolvedValue(null);
    expect((await get(route, 'desktop', query)).status).toBe(401);

    // Signed in without access is 403: a 401 would send the page back to the login form.
    checkAuth.mockResolvedValue({ user: { id: 'user-1' } });
    canViewWebsite.mockResolvedValue(false);
    expect((await get(route, 'desktop', query)).status).toBe(403);

    // A share link has no user, and must not open the dashboard even for its own app.
    canViewWebsite.mockResolvedValue(true);
    checkAuth.mockResolvedValue({ shareToken: { websiteId: 'any' } });
    expect((await get(route, 'desktop', query)).status).toBe(403);

    expect(rawQuery).not.toHaveBeenCalled();
  });

  test('checks access before it looks in the cache', async () => {
    answerWebsite();
    expect((await get('summary', 'website')).status).toBe(200);

    canViewWebsite.mockResolvedValue(false);
    expect((await get('summary', 'website')).status).toBe(403);
  });
});

describe('what a request may say', () => {
  test.each([
    ['an unknown app', 'toaster', '', 404],
    ['a misspelled filter', 'desktop', 'contry=US', 400],
    ['a filter the app does not have', 'website', 'agent=claude', 400],
    ['half a range', 'desktop', 'startAt=1', 400],
    ['a range and a period', 'desktop', 'startAt=1&endAt=2&period=7d', 400],
    ['a backwards range', 'desktop', 'startAt=2&endAt=1', 400],
    ['an unknown timezone', 'desktop', 'timezone=Mars/Base', 400],
    ['a timezone the database reads the other way round', 'desktop', 'timezone=%2B05:30', 400],
    ['a range from before computers', 'desktop', 'startAt=-1&endAt=2', 400],
    ['a range that never ends', 'desktop', 'startAt=1&endAt=8640000000000000', 400],
    ['a character the database cannot hold', 'website', 'page=%00', 400],
  ])('refuses %s', async (_name, app, query, status) => {
    expect((await get('summary', app, query)).status).toBe(status);
    expect(rawQuery).not.toHaveBeenCalled();
  });

  // Read as text these two are a day apart, and as dates two thousand years.
  test.each(['live', 'session'] as const)(
    '%s takes no range, however it is written',
    async route => {
      for (const query of ['startAt=0001&endAt=100000000', 'period=nope', 'country=US']) {
        expect((await get(route, 'desktop', query)).status, query).toBe(400);
      }

      expect(rawQuery).not.toHaveBeenCalled();
    },
  );

  test('growth and sessions are for the apps', async () => {
    expect((await get('growth', 'website')).status).toBe(400);
    expect((await get('sessions', 'website')).status).toBe(400);
  });
});

describe('answers', () => {
  test('the summary matches its contract', async () => {
    answerWebsite();
    const { status, body } = await get('summary', 'website', 'period=7d&limit=1');

    expect(status).toBe(200);
    expect(insightsSummarySchema.parse(body)).toEqual(body);

    const metric = (id: string) => body.metrics.find(each => each.id === id);
    expect(metric('visitors').value).toBe(4);
    expect(metric('bounceRate').value).toBe(40);
    expect(metric('visitDuration').value).toBe(20);
    expect(metric('visitors').series).toHaveLength(7);
    expect(body.hours[0][9]).toBe(2);
    expect(body.range.previous.isComplete).toBe(true);
  });

  test('a breakdown is cut in the summary and whole on its own, from one read', async () => {
    answerWebsite();
    const { body: summary } = await get('summary', 'website', 'period=7d&limit=1');
    const pages = summary.breakdowns.find(each => each.id === 'page');
    expect(pages.rows).toHaveLength(1);
    expect(pages.total).toBe(2);

    const { body } = await get('breakdown', 'website', 'period=7d&dimension=country');
    expect(insightsBreakdownPageSchema.parse(body)).toEqual(body);
    // Not known comes last however many it holds.
    expect(body.rows.map(row => row.label)).toEqual(['United States', 'Germany', 'Not known']);

    const reads = rawQuery.mock.calls.filter(([, , name]) => name === 'getWebsiteSummary');
    expect(reads).toHaveLength(1);
  });

  test('a breakdown reads nothing new whatever the summary was compared with', async () => {
    answerWebsite();
    const reads = () =>
      rawQuery.mock.calls.filter(([, , name]) => name === 'getWebsiteSummary').length;

    await get('summary', 'website', 'period=7d&compare=yoy');
    const { body } = await get('breakdown', 'website', 'period=7d&dimension=page');
    expect(body.total).toBe(2);
    expect(reads()).toBe(1);

    // On its own it is compared with nothing, which spares the database the period before.
    await get('breakdown', 'website', 'period=30d&dimension=page');
    expect(rawQuery.mock.calls.at(-1)[1].previousStartDate).toBeUndefined();
    expect(reads()).toBe(2);
  });

  test('of two versions as busy as each other, the chart keeps the newer', async () => {
    rawQuery.mockImplementation(async (_sql: string, _params: unknown, name: string) =>
      name === 'getAppSummary'
        ? Array.from({ length: 20 }, (_, patch) => ({
            kind: 'versions',
            current: true,
            a: '2026-07-13T00:00',
            b: `1.0.${patch}`,
            users: 5n,
            count: null,
          }))
        : [],
    );
    const at = Date.parse('2026-07-13T00:00:00Z');
    const { body } = await get(
      'summary',
      'desktop',
      `startAt=${at}&endAt=${at + 3 * 86400000 - 1}`,
    );
    const labels = body.versions.map(({ label }) => label);

    expect(labels[0]).toBe('1.0.19');
    expect(labels.at(-2)).toBe('1.0.4');
    expect(labels.at(-1)).toBe('Other versions');
  });

  test.each(['website', 'desktop', 'mobile'] as const)(
    '%s reads every breakdown it names',
    async app => {
      await get('summary', app);
      await get('properties', app);
      const sqlOf = (name: RegExp) => rawQuery.mock.calls.find(call => name.test(call[2]))[0];
      const summary = sqlOf(/^get(Website|App)Summary$/);
      const properties = sqlOf(/^getInsightsProperties$/);

      // One left out of the query would be a panel that is always empty, and says nothing is wrong.
      for (const [id, dimension] of Object.entries(DIMENSIONS[app])) {
        if (isPropertyDimension(dimension)) {
          expect(properties, id).toMatch(new RegExp(`(select |\\()'${id}',`));
        } else {
          expect(summary, id).toContain(`select '${id}',`);
        }
      }
    },
  );

  test('no list of values leaves the database whole, since anyone can make them up', async () => {
    for (const app of ['website', 'desktop', 'mobile'] as const) {
      await get('summary', app);
      await get('properties', app);
      await get('live', app);
    }

    const read = (name: string) =>
      rawQuery.mock.calls.filter(call => call[2] === name).map(([sql]) => sql as string);

    const summaries = [...read('getWebsiteSummary'), ...read('getAppSummary')];
    expect(summaries).toHaveLength(3);

    for (const sql of [...summaries, ...read('getInsightsProperties')]) {
      // Every list is one value per row, and an order and a limit follow.
      const lists = sql.match(/group by 3\n.*/g) ?? [];
      const cut = sql.match(/group by 3\n\s+order by .*\n\s+limit 500\)/g) ?? [];

      expect(cut).toHaveLength(lists.length);
    }

    expect(summaries.every(sql => sql.includes('limit 500)'))).toBe(true);
    expect(read('getInsightsProperties').every(sql => sql.includes('place <= 500'))).toBe(true);
    expect(read('getInsightsLive').every(sql => sql.match(/limit 10\)/g).length === 2)).toBe(true);
  });

  test('what is happening now leaves out an event dated in the future', async () => {
    await get('live', 'website');

    const reads = rawQuery.mock.calls.filter(([, , name]) => name.startsWith('getInsightsLive'));
    expect(reads).toHaveLength(2);

    for (const [sql, params] of reads) {
      expect(sql).toMatch(/created_at (<=|between {{since}} and) {{now}}/);
      expect(+params.now).toBeLessThanOrEqual(Date.now());
    }
  });

  test('versions past the busiest are drawn as one line with the others', async () => {
    const at = Date.parse('2026-07-13T00:00:00Z');
    const row = (b: string | null, users: bigint) => ({
      kind: 'versions',
      current: true,
      a: '2026-07-13T00:00',
      b,
      users,
      count: null,
    });

    rawQuery.mockImplementation(async (_sql: string, _params: unknown, name: string) =>
      name === 'getAppSummary' ? [row(null, 90n), row('', 3n), row('1.0.0', 5n)] : [],
    );
    const { body } = await get(
      'summary',
      'desktop',
      `startAt=${at}&endAt=${at + 3 * 86400000 - 1}`,
    );

    expect(body.versions.map(({ label, series }) => [label, series[0]])).toEqual([
      ['1.0.0', 5],
      ['Not known', 3],
      ['Other versions', 90],
    ]);
  });

  test('a value stored empty is counted with the ones never stored', async () => {
    await get('summary', 'website');
    await get('summary', 'desktop');
    await get('properties', 'desktop');

    const read = (name: string) =>
      rawQuery.mock.calls
        .filter(call => call[2] === name)
        .map(([sql]) => sql)
        .join();
    expect(read('getWebsiteSummary')).toContain(`select 'browser', true, nullif(browser, '')`);
    expect(read('getAppSummary')).toContain(`select 'os', true, nullif(os, '')`);
    expect(read('getInsightsProperties')).toContain(`select 'chip', true, nullif("chip", '')`);
  });

  test('a breakdown can be searched and paged', async () => {
    answerWebsite();
    const { body } = await get('breakdown', 'website', 'dimension=page&search=DOCS');
    expect(body.rows.map(row => row.value)).toEqual(['/docs']);

    const second = await get('breakdown', 'website', 'dimension=page&limit=1&offset=1');
    expect(second.body.rows.map(row => row.value)).toEqual(['/docs']);
    expect(second.body.total).toBe(2);
  });

  test('no other parameter takes the name of a filter, which would then never filter', () => {
    for (const schema of [
      insightsSummaryQuerySchema,
      insightsPropertiesQuerySchema,
      insightsBreakdownQuerySchema,
      insightsSessionsQuerySchema,
    ]) {
      for (const id of DIMENSION_IDS) {
        expect(schema.shape[id], id).toBe(insightsQuerySchema.shape[id]);
      }
    }

    for (const name of ['period', 'startAt', 'endAt', 'timezone']) {
      expect(DIMENSION_IDS).not.toContain(name);
    }
  });

  test('sessions are paged by limit and offset, on an app with no page filter', async () => {
    rawQuery.mockResolvedValue([]);
    const { status, body } = await get('sessions', 'desktop', 'limit=10&offset=20');

    expect(status).toBe(200);
    expect(body).toMatchObject({ limit: 10, offset: 20, hasMore: false, sessions: [] });
  });

  test('the summary says its filters in words', async () => {
    answerWebsite();
    const { body } = await get('summary', 'website', 'country=DE');

    expect(body.filters).toEqual([{ id: 'country', value: 'DE', label: 'Germany' }]);
  });

  test('new users are not known before the first full week on record', async () => {
    // Two whole days, the first of them still inside the week everyone was new to.
    const startAt = Date.parse('2026-07-12T00:00:00Z');
    const endAt = Date.parse('2026-07-13T23:59:59.999Z');
    const row = (kind: string, a: string | null, users: number) => ({
      kind,
      current: true,
      a,
      b: null,
      users: BigInt(users),
      count: null,
    });

    rawQuery.mockImplementation(async (_sql: string, _params: unknown, name: string) =>
      name === 'getAppSummary'
        ? [
            row('users', null, 9),
            row('known', '2026-07-13T00:00', 0),
            row('new', null, 3),
            row('new', '2026-07-13T00:00', 3),
          ]
        : [],
    );

    const { body } = await get('summary', 'desktop', `startAt=${startAt}&endAt=${endAt}`);
    const newUsers = body.metrics.find(({ id }) => id === 'newUsers');

    expect(newUsers.value).toBe(3);
    expect(newUsers.previous).toBeNull();
    expect(newUsers.previousSeries.every(value => value === null)).toBe(true);
    expect(newUsers.series[0]).toBeNull();
    expect(newUsers.series.at(-1)).not.toBeNull();
  });

  test.each([
    ['across the end of the import', '2026-12-04T00:00:00Z', '2026-12-10T23:59:59.999Z', null],
    ['wholly after it', '2026-12-15T00:00:00Z', '2026-12-16T23:59:59.999Z', 400],
    ['wholly inside it', '2026-11-20T00:00:00Z', '2026-11-21T23:59:59.999Z', 400],
  ])('desktop users %s', async (_name, startAt, endAt, previous) => {
    const row = (kind: string, current: boolean, users: number, extra = {}) => ({
      kind,
      current,
      a: null,
      b: null,
      users: BigInt(users),
      count: null,
      ...extra,
    });

    rawQuery.mockImplementation(async (_sql: string, _params: unknown, name: string) => {
      if (name === 'getAppSummary') {
        return [
          row('users', true, 100),
          row('users', false, 400),
          row('known', true, 0, { a: '2026-07-13T00:00' }),
          row('new', true, 30),
          row('new', false, 20),
          row('did', false, 100, { b: 'session_spawn', count: 100n }),
        ];
      }
      if (name === 'getAppSessionTotals') {
        return [
          { current: true, bucket: null, sessions: 90n, median: 60 },
          { current: false, bucket: null, sessions: 80n, median: 50 },
        ];
      }
      return [];
    });

    const { body } = await get(
      'summary',
      'desktop',
      `startAt=${Date.parse(startAt)}&endAt=${Date.parse(endAt)}`,
    );
    const metric = (id: string) => body.metrics.find(each => each.id === id);

    expect(metric('users').value).toBe(100);
    expect(metric('users').previous).toBe(previous);
    expect(metric('session_spawn').previous).toBe(previous && 25);
    // Launches carry an id all the way back, so these always compare.
    expect(metric('newUsers').previous).toBe(20);
    expect(metric('sessions').previous).toBe(80);
  });

  test('a breakdown the app does not have is an error that lists the ones it has', async () => {
    const { status, body } = await get('breakdown', 'website', 'dimension=agent');

    expect(status).toBe(400);
    expect(body.error.message).toContain('country');
  });

  test('properties name every property breakdown, even with no rows', async () => {
    const { body } = await get('properties', 'desktop');

    expect(insightsPropertiesSchema.parse(body)).toEqual(body);
    expect(body.breakdowns.map(each => each.id)).toContain('agent');
    expect(body.breakdowns.map(each => each.id)).not.toContain('country');
  });
});
