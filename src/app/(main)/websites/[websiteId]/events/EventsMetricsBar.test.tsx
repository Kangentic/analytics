import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';
import { EventsMetricsBar } from './EventsMetricsBar';

vi.mock('@/components/common/LoadingPanel', () => ({
  LoadingPanel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/hooks', () => ({
  useTimezone: () => ({ timezone: 'UTC' }),
  useDateRange: () => ({ isAllTime: false, hasComparison: true }),
  useMessages: () => ({
    t: (message: string) => message,
    labels: new Proxy({}, { get: (_target, key) => key }),
    getErrorMessage: () => undefined,
  }),
}));
vi.mock('@/components/hooks/queries/useEventStatsQuery', () => {
  const stats = { events: 40, visitors: 10, visits: 12, uniqueEvents: 8 };

  return {
    useEventStatsQuery: () => ({
      data: { ...stats, comparison: stats },
      isLoading: false,
      isFetching: false,
      error: null,
    }),
  };
});
vi.mock('@/components/metrics/MetricsBar', () => ({
  MetricsBar: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/metrics/MetricCard', () => ({
  MetricCard: ({ label }: { label: string }) => <div data-test="metric">{label}</div>,
}));

const shownMetrics = () => screen.getAllByTestId('metric').map(card => card.textContent);

test('shows every metric when none are chosen', () => {
  render(<EventsMetricsBar websiteId="website" />);

  expect(shownMetrics()).toEqual(['visitors', 'visits', 'events', 'uniqueEvents']);
});

test('shows only the chosen metrics', () => {
  render(<EventsMetricsBar websiteId="website" metrics={['visitors']} />);

  expect(shownMetrics()).toEqual(['visitors']);
});
