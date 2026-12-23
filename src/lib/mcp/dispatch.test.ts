import { describe, expect, test } from 'vitest';
import { DIMENSIONS, MAX_BREAKDOWN_ROWS } from '@/lib/insights/dimensions';
import { INSIGHTS_COMPARE, INSIGHTS_PERIODS, LIVE_MINUTES } from '@/lib/insights/periods';
import {
  DASHBOARD_COMPARE,
  DASHBOARD_DIMENSIONS,
  DASHBOARD_PERIODS,
  getDashboardBreakdown,
  getDashboardLive,
} from '../../../packages/mcp/src/tools/dashboard';
import { matchDispatchRoute } from './dispatch';

describe('MCP dispatch table', () => {
  test('matches concrete paths and extracts parameters', () => {
    const match = matchDispatchRoute('GET', '/api/websites/abc/sessions/def/activity');

    expect(match?.route.path).toBe('/api/websites/{websiteId}/sessions/{sessionId}/activity');
    expect(match?.params).toEqual({ websiteId: 'abc', sessionId: 'def' });
  });

  test('ignores a base path prefix and rejects unknown routes', () => {
    expect(matchDispatchRoute('GET', '/umami/api/websites')?.route.path).toBe('/api/websites');
    expect(matchDispatchRoute('POST', '/api/websites')).toBeNull();
    expect(matchDispatchRoute('GET', '/api/admin/users')).toBeNull();
    expect(matchDispatchRoute('DELETE', '/api/websites/abc')).toBeNull();
  });

  test('exposes the dashboard to read, and its layouts not at all', () => {
    for (const name of ['summary', 'properties', 'breakdown', 'growth', 'live', 'sessions']) {
      expect(matchDispatchRoute('GET', `/api/insights/desktop/${name}`)?.params).toEqual({
        app: 'desktop',
      });
    }

    expect(matchDispatchRoute('GET', '/api/insights/mobile/sessions/abc')?.params).toEqual({
      app: 'mobile',
      sessionId: 'abc',
    });
    expect(matchDispatchRoute('POST', '/api/insights/sql')?.route.path).toBe('/api/insights/sql');
    expect(matchDispatchRoute('GET', '/api/insights/desktop/layout')).toBeNull();
    expect(matchDispatchRoute('PUT', '/api/insights/desktop/layout')).toBeNull();
  });

  test('tells agents the same ranges, breakdowns and filters the dashboard has', () => {
    expect(DASHBOARD_PERIODS).toEqual(INSIGHTS_PERIODS);
    expect(DASHBOARD_COMPARE).toEqual(INSIGHTS_COMPARE);
    expect(DASHBOARD_DIMENSIONS).toEqual(
      Object.fromEntries(Object.entries(DIMENSIONS).map(([app, own]) => [app, Object.keys(own)])),
    );
  });

  test('tells agents how many rows there are at most, and how recent now is', () => {
    expect(getDashboardBreakdown.description).toContain(`largest ${MAX_BREAKDOWN_ROWS} rows`);
    expect(LIVE_MINUTES).toEqual({ website: 5, desktop: 60, mobile: 5 });
    expect(getDashboardLive.description).toContain(
      'the last 5 minutes on the website and mobile, and the last hour on the desktop',
    );
  });

  test('exposes saved definitions and performance as GET only', () => {
    expect(matchDispatchRoute('GET', '/api/websites/abc/funnels/def/stats')?.params).toEqual({
      websiteId: 'abc',
      funnelId: 'def',
    });
    expect(matchDispatchRoute('GET', '/api/websites/abc/goals/def/stats')?.params).toEqual({
      websiteId: 'abc',
      goalId: 'def',
    });

    for (const path of ['goals', 'funnels', 'segments', 'annotations', 'performance/stats']) {
      expect(matchDispatchRoute('GET', `/api/websites/abc/${path}`)).not.toBeNull();
      expect(matchDispatchRoute('POST', `/api/websites/abc/${path}`)).toBeNull();
    }

    expect(matchDispatchRoute('GET', '/api/websites/abc/goals/def')).toBeNull();
    expect(matchDispatchRoute('DELETE', '/api/websites/abc/segments/def')).toBeNull();
  });
});
