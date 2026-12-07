import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';
import { PixelMetricsBar } from './PixelMetricsBar';

vi.mock('@/components/common/LoadingPanel', () => ({
  LoadingPanel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/hooks', () => ({
  useTimezone: () => ({ timezone: 'UTC' }),
  useDateRange: () => ({ isAllTime: false, hasComparison: true }),
  useMessages: () => ({
    t: (message: string) => message,
    labels: new Proxy({}, { get: (_target, key) => key }),
  }),
}));
vi.mock('@/components/hooks/queries/useWebsiteStatsQuery', () => {
  const stats = { pageviews: 30, visitors: 10, visits: 12 };

  return {
    useWebsiteStatsQuery: () => ({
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
  render(<PixelMetricsBar pixelId="pixel" />);

  expect(shownMetrics()).toEqual(['visitors', 'visits', 'views']);
});

test('shows only the chosen metrics, in bar order', () => {
  render(<PixelMetricsBar pixelId="pixel" metrics={['pageviews', 'visitors']} />);

  expect(shownMetrics()).toEqual(['visitors', 'views']);
});
