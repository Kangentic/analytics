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
  MetricsBar: ({ children, joined = true }: { children: ReactNode; joined?: boolean }) => (
    <div data-test="bar" data-joined={joined}>
      {children}
    </div>
  ),
}));
vi.mock('@/components/metrics/MetricCard', () => ({
  // Draws its label only when shown, defaulting to shown as MetricCard does.
  MetricCard: ({
    label,
    showLabel = true,
    bordered,
    padded = true,
  }: {
    label: string;
    showLabel?: boolean;
    bordered?: boolean;
    padded?: boolean;
  }) => (
    <div
      data-test="metric"
      data-metric={label}
      data-bordered={bordered ?? 'default'}
      data-padded={padded}
    >
      {showLabel && label}
    </div>
  ),
}));

const shownMetrics = () =>
  screen.getAllByTestId('metric').map(card => card.getAttribute('data-metric'));
const shownLabels = () => screen.getAllByTestId('metric').map(card => card.textContent);
const tileFrames = () =>
  screen
    .getAllByTestId('metric')
    .map(card => [card.getAttribute('data-bordered'), card.getAttribute('data-padded')]);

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

test('boxes its tiles in one joined bar by default', () => {
  render(<EventsMetricsBar websiteId="website" metrics={['visitors', 'events']} />);

  expect(screen.getByTestId('bar')).toHaveAttribute('data-joined', 'true');
  expect(tileFrames()).toEqual([
    ['default', 'true'],
    ['default', 'true'],
  ]);
});

test('leaves its tiles unboxed and unpadded when the panel frames them', () => {
  render(<EventsMetricsBar websiteId="website" metrics={['visitors']} framed={false} />);

  expect(screen.getByTestId('bar')).toHaveAttribute('data-joined', 'false');
  expect(tileFrames()).toEqual([['false', 'false']]);
});
