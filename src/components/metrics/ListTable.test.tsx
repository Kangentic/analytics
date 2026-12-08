import { describe, expect, test } from 'vitest';
import { render, screen } from '@/test/render';
import { ListTable } from './ListTable';

const data = [
  { label: 'Home', count: 42, percent: 75 },
  { label: 'About', count: 14, percent: 25 },
];

const longLabel = '/a/synthetic/path/long/enough/that/it/cannot/fit/beside/its/counts';

const gridOf = (element: HTMLElement) => element.closest<HTMLElement>('.grid');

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

  // A `1fr` track is `minmax(auto, 1fr)`, so it can never be narrower than its unbreakable label
  // and pushes the count and percent columns out of a narrow panel. jsdom does no layout, so these
  // pin the zero minimum that lets the label truncate instead.
  test('lets a long label truncate rather than push its counts out of the row', () => {
    render(
      <ListTable
        title="Pages"
        metric="Visitors"
        animate={false}
        data={[{ label: longLabel, count: 3, percent: 60 }]}
      />,
    );

    expect(gridOf(screen.getByText(longLabel))?.style.gridTemplateColumns).toBe(
      'minmax(0, 1fr) 50px 50px',
    );
    expect(gridOf(screen.getByText('Pages'))?.style.gridTemplateColumns).toBe(
      'minmax(0, 1fr) 100px',
    );
  });

  test('lets a long label truncate in a row without a percentage', () => {
    render(
      <ListTable
        animate={false}
        showPercentage={false}
        data={[{ label: longLabel, count: 3, percent: 60 }]}
      />,
    );

    expect(gridOf(screen.getByText(longLabel))?.style.gridTemplateColumns).toBe(
      'minmax(0, 1fr) 100px',
    );
  });

  test('keeps the zero minimum on the title track beside a unique badge', () => {
    render(
      <ListTable
        title="Pages"
        metric="Visitors"
        animate={false}
        data={[{ label: longLabel, count: 3, percent: 60 }]}
        showUniqueBadge
      />,
    );

    expect(gridOf(screen.getByText('Pages'))?.style.gridTemplateColumns).toBe(
      'minmax(0, 1fr) minmax(100px, max-content)',
    );
  });
});
