import { describe, expect, test } from 'vitest';
import { render, screen } from '@/test/render';
import { ListTable } from './ListTable';

const data = [
  { label: 'Home', count: 42, percent: 75 },
  { label: 'About', count: 14, percent: 25 },
];

describe('ListTable', () => {
  test('shows the metric header without a unique badge by default', () => {
    render(<ListTable animate={false} title="Pages" metric="Visitors" data={data} />);

    expect(screen.getByText('Visitors').parentElement).toBe(
      screen.getByText('Pages').parentElement,
    );
    expect(screen.queryByText('Unique')).not.toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
  });

  test('shows a unique badge beside the metric header when asked', () => {
    render(<ListTable animate={false} metric="Visitors" data={data} showUniqueBadge />);

    const badge = screen.getByText('Unique');

    expect(badge.parentElement).toHaveTextContent('Visitors');
    expect(screen.getAllByText('Unique')).toHaveLength(1);
  });

  test('keeps the counts and drops the percent with the badge and no percentage', () => {
    render(
      <ListTable
        animate={false}
        metric="Visitors"
        data={data}
        showUniqueBadge
        showPercentage={false}
      />,
    );

    expect(screen.getByText('Unique')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.queryByText('75%')).not.toBeInTheDocument();
  });
});
