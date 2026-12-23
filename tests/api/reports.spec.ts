import { expect, test } from './fixtures';
import { dateRange, TIMEZONE } from './helpers/dates';
import { uniqueName } from './helpers/entities';
import type { SeedState } from './seed/state';

/**
 * The reports that only agents read, through the MCP tools: the dashboard has none of them. Every
 * persona of the seed starts at `/`, goes on to `/pricing` and signs up once (see seed/dataset.ts).
 */

const FUNNEL = {
  window: 60,
  steps: [
    { type: 'path', value: '/' },
    { type: 'path', value: '/pricing' },
    { type: 'path', value: '/blog/hello-world' },
  ],
};
const GOAL = { type: 'path', value: '/' };

const query = (seed: SeedState, extra: Record<string, string | number> = {}) =>
  dateRange(seed, { timezone: TIMEZONE, unit: 'day', ...extra });

test.describe('Reports', () => {
  let base = '';

  test.beforeAll(({ seed }) => {
    base = `/api/websites/${seed.website.id}`;
  });

  test('GET /api/websites/{websiteId}/attribution returns attribution by channel', async ({
    admin,
    viewer,
    seed,
  }) => {
    const params = query(seed, { model: 'first-click', type: 'path', step: '/pricing' });
    const response = await admin.get(`${base}/attribution`, { params });
    const lastClick = await admin.get(`${base}/attribution`, {
      params: query(seed, { model: 'last-click', type: 'event', step: 'signup' }),
    });
    const invalid = await admin.get(`${base}/attribution`, { params: { ...params, model: 'no' } });
    const denied = await viewer.get(`${base}/attribution`, { params });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      referrer: expect.any(Array),
      paidAds: expect.any(Array),
      utm_source: expect.any(Array),
      total: { pageviews: expect.any(Number), visits: expect.any(Number) },
    });
    expect(response.body.total.visitors).toBeGreaterThan(0);
    expect(lastClick.status).toBe(200);
    expect(invalid.status).toBe(400);
    expect(denied.status).toBe(401);
  });

  test('GET /api/websites/{websiteId}/journeys returns paths between steps', async ({
    admin,
    viewer,
    seed,
  }) => {
    const response = await admin.get(`${base}/journeys`, {
      params: query(seed, { steps: 3, startStep: '/' }),
    });
    const tooFewSteps = await admin.get(`${base}/journeys`, { params: query(seed, { steps: 1 }) });
    const denied = await viewer.get(`${base}/journeys`, { params: query(seed, { steps: 3 }) });

    expect(response.status).toBe(200);
    expect(response.body.length).toBeGreaterThan(0);
    expect(response.body[0]).toMatchObject({ items: expect.any(Array), count: expect.any(Number) });
    expect(response.body.every((row: any) => row.items[0] === '/')).toBe(true);
    expect(tooFewSteps.status).toBe(400);
    expect(denied.status).toBe(401);
  });

  test('GET /api/websites/{websiteId}/retention returns cohorts by day', async ({
    admin,
    viewer,
    seed,
  }) => {
    const response = await admin.get(`${base}/retention`, { params: query(seed) });
    const missingRange = await admin.get(`${base}/retention`);
    const denied = await viewer.get(`${base}/retention`, { params: query(seed) });

    expect(response.status).toBe(200);
    expect(response.body.length).toBeGreaterThan(0);
    expect(response.body[0]).toMatchObject({
      date: expect.any(String),
      day: expect.any(Number),
      visitors: expect.any(Number),
      returnVisitors: expect.any(Number),
      percentage: expect.any(Number),
    });
    expect(missingRange.status).toBe(400);
    expect(denied.status).toBe(401);
  });

  test('GET /api/websites/{websiteId}/performance/* returns web vitals', async ({
    admin,
    viewer,
    seed,
  }) => {
    const stats = await admin.get(`${base}/performance/stats`, { params: query(seed) });
    const chart = await admin.get(`${base}/performance/chart`, {
      params: query(seed, { metric: 'lcp' }),
    });

    expect(stats.status).toBe(200);
    expect(Number(stats.body.count)).toBeGreaterThan(0);
    expect(chart.status).toBe(200);
    expect(chart.body.chart.length).toBeGreaterThan(0);

    for (const type of ['path', 'title', 'device', 'browser']) {
      const metrics = await admin.get(`${base}/performance/metrics`, {
        params: query(seed, { type }),
      });

      expect(metrics.status, type).toBe(200);
      expect(metrics.body[0], type).toMatchObject({
        name: expect.any(String),
        p75: expect.any(Number),
      });
    }

    const invalid = await admin.get(`${base}/performance/metrics`, {
      params: query(seed, { type: 'no' }),
    });

    expect(invalid.status).toBe(400);

    for (const path of ['stats', 'chart', 'metrics']) {
      const denied = await viewer.get(`${base}/performance/${path}`, {
        params: query(seed, path === 'metrics' ? { type: 'path' } : {}),
      });

      expect(denied.status, path).toBe(401);
    }
  });

  test('funnels: the stats of a saved one are those of its steps', async ({
    admin,
    viewer,
    seed,
  }) => {
    const definition = { name: uniqueName('funnel'), parameters: FUNNEL };
    const created = await admin.post(`${base}/funnels`, definition);
    const listed = await admin.get(`${base}/funnels`, { params: { search: definition.name } });
    const saved = await admin.get(`${base}/funnels/${created.body.id}/stats`, {
      params: query(seed),
    });
    const params = query(seed, { window: FUNNEL.window, steps: JSON.stringify(FUNNEL.steps) });
    const stats = await admin.get(`${base}/funnels/stats`, { params });
    const oneStep = await admin.get(`${base}/funnels/stats`, {
      params: { ...params, steps: JSON.stringify(FUNNEL.steps.slice(0, 1)) },
    });

    expect(created.status).toBe(200);
    expect(created.body).toMatchObject({ type: 'funnel', parameters: FUNNEL });
    expect(listed.status).toBe(200);
    expect(listed.body.data.map((row: any) => row.id)).toEqual([created.body.id]);
    expect(stats.status).toBe(200);
    expect(stats.body.map((step: any) => step.value)).toEqual(FUNNEL.steps.map(s => s.value));
    expect(stats.body[0].visitors).toBeGreaterThan(0);
    expect(stats.body[1].visitors).toBeLessThanOrEqual(stats.body[0].visitors);
    expect(stats.body[2].visitors).toBeLessThanOrEqual(stats.body[1].visitors);
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual(stats.body);
    expect(oneStep.status).toBe(400);

    // Another website's funnel is not there, whoever may see both.
    const elsewhere = `/api/websites/${seed.website2.id}/funnels/${created.body.id}/stats`;
    expect((await admin.get(elsewhere, { params: query(seed) })).status).toBe(404);
    expect((await viewer.post(`${base}/funnels`, definition)).status).toBe(401);
    expect((await viewer.get(`${base}/funnels`)).status).toBe(401);
    expect((await viewer.get(`${base}/funnels/stats`, { params })).status).toBe(401);
  });

  test('goals: a saved one says how many reached it', async ({ admin, viewer, seed }) => {
    const definition = { name: uniqueName('goal'), parameters: GOAL };
    const created = await admin.post(`${base}/goals`, definition);
    const listed = await admin.get(`${base}/goals`, { params: { search: definition.name } });
    const stats = await admin.get(`${base}/goals/${created.body.id}/stats`, {
      params: query(seed),
    });

    expect(created.status).toBe(200);
    expect(created.body).toMatchObject({ type: 'goal', parameters: GOAL });
    expect(listed.status).toBe(200);
    expect(listed.body.data.map((row: any) => row.id)).toEqual([created.body.id]);
    expect(stats.status).toBe(200);
    expect(stats.body.num).toBeGreaterThan(0);
    expect(stats.body.total).toBeGreaterThanOrEqual(stats.body.num);

    const elsewhere = `/api/websites/${seed.website2.id}/goals/${created.body.id}/stats`;
    expect((await admin.get(elsewhere, { params: query(seed) })).status).toBe(404);
    expect((await viewer.post(`${base}/goals`, definition)).status).toBe(401);
    expect((await viewer.get(`${base}/goals`)).status).toBe(401);
  });
});
