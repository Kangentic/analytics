import { beforeEach, describe, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({
  report: null as any,
  sectionAllowed: true,
  definitionAllowed: true,
  query: vi.fn(async (..._args: any[]) => ({ num: 1, total: 2 })),
}));
vi.mock('@/permissions', () => ({
  canViewWebsiteSection: async () => state.sectionAllowed,
  canViewReport: async () => state.definitionAllowed,
}));
vi.mock('@/queries/prisma', () => ({
  getReport: async () => state.report,
}));
vi.mock('@/queries/sql/goals/getGoal', () => ({ getGoal: state.query }));
vi.mock('@/queries/sql/funnels/getFunnel', () => ({ getFunnel: state.query }));
vi.mock('@/lib/request', () => ({
  parseRequest: async (request: Request, schema: any) => {
    const result = schema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    return result.success
      ? { auth: {}, query: result.data }
      : { error: () => new Response(null, { status: 400 }) };
  },
  getQueryFilters: async () => ({ startDate: new Date(1500), endDate: new Date(2000) }),
}));

import { GET as funnelStats } from '@/app/api/websites/[websiteId]/funnels/[funnelId]/stats/route';
import { GET as goalStats } from '@/app/api/websites/[websiteId]/goals/[goalId]/stats/route';

const context = { params: Promise.resolve({ websiteId: 'website', goalId: 'id', funnelId: 'id' }) };
const request = () =>
  new Request('https://example.org/api?startAt=1000&endAt=2000&type=event&value=override');

describe.each([
  ['goal', goalStats, { type: 'path', value: '/saved' }],
  [
    'funnel',
    funnelStats,
    {
      window: 60,
      steps: [
        { type: 'path', value: '/a' },
        { type: 'event', value: 'signup' },
      ],
    },
  ],
] as const)('saved %s stats', (type, stats, parameters) => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.report = { id: 'id', websiteId: 'website', type, parameters };
    state.sectionAllowed = true;
    state.definitionAllowed = true;
  });
  test('calculates using saved criteria and normalized dates', async () => {
    expect((await stats(request(), context)).status).toBe(200);
    expect(state.query.mock.calls[0][1]).toEqual({
      ...parameters,
      startDate: new Date(1500),
      endDate: new Date(2000),
    });
  });
  test.each(['websiteId', 'type'])('rejects a mismatched %s', async field => {
    state.report[field] = 'other';
    expect((await stats(request(), context)).status).toBe(404);
    expect(state.query).not.toHaveBeenCalled();
  });
  test('requires both definition and analytics permissions', async () => {
    state.sectionAllowed = false;
    expect((await stats(request(), context)).status).toBe(401);
    state.sectionAllowed = true;
    state.definitionAllowed = false;
    expect((await stats(request(), context)).status).toBe(401);
    expect(state.query).not.toHaveBeenCalled();
  });
});
