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
  // Draws its label only when shown, defaulting to shown as MetricCard does.
  MetricCard: ({ label, showLabel = true }: { label: string; showLabel?: boolean }) => (
    <div data-test="metric" data-metric={label}>
      {showLabel && label}
    </div>
  ),
}));

const shownMetrics = () =>
  screen.getAllByTestId('metric').map(card => card.getAttribute('data-metric'));
const shownLabels = () => screen.getAllByTestId('metric').map(card => card.textContent);

test('shows every metric when none are chosen', () => {
  render(<EventsMetricsBar websiteId="website" />);

  expect(shownMetrics()).toEqual(['visitors', 'visits', 'events', 'uniqueEvents']);
});

test('shows only the chosen metrics', () => {
  render(<EventsMetricsBar websiteId="website" metrics={['visitors']} />);

  expect(shownMetrics()).toEqual(['visitors']);
});

test('labels every tile by default', () => {
  render(<EventsMetricsBar websiteId="website" metrics={['visitors', 'events']} />);

  expect(shownLabels()).toEqual(['visitors', 'events']);
});

test('leaves the tile labels out when the panel title already names the metric', () => {
  render(<EventsMetricsBar websiteId="website" metrics={['visitors']} showLabels={false} />);

  expect(shownMetrics()).toEqual(['visitors']);
  expect(shownLabels()).toEqual(['']);
});
