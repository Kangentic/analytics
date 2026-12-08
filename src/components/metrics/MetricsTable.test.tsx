import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@/test/render';
import { MetricsTable } from './MetricsTable';

const mockUseWebsiteMetricsQuery = vi.fn();

vi.mock('@/components/hooks', async importOriginal => {
  const actual = await importOriginal<typeof import('@/components/hooks')>();
  return { ...actual, useWebsiteMetricsQuery: () => mockUseWebsiteMetricsQuery() };
});

beforeEach(() => {
  mockUseWebsiteMetricsQuery.mockReturnValue({
    data: [
      { x: 'Home', y: 42 },
      { x: 'About', y: 14 },
    ],
    isLoading: false,
    isFetching: false,
    error: null,
  });
});

describe('MetricsTable', () => {
  test('passes the header props through to its list table', () => {
    render(
      <MetricsTable
        websiteId="website-id"
        type="path"
        filterLink={false}
        animate={false}
        metric="Users"
        showPercentage={false}
        showUniqueBadge
      />,
    );

    expect(screen.getByText('Users')).toBeInTheDocument();
    expect(screen.getByText('Unique')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.queryByText(/%$/)).not.toBeInTheDocument();
  });
});
