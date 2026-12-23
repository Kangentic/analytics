import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ColumnsChart } from './charts';

const getDays = (count: number) =>
  Array.from(
    { length: count },
    (_, index) => `2026-03-${String(index + 1).padStart(2, '0')}T00:00`,
  );

const chart = (count: number) => (
  <ColumnsChart
    label="Users"
    bucketUnit="day"
    buckets={getDays(count)}
    series={[{ label: '1.0.0', color: 'red', values: getDays(count).map((_, index) => index + 1) }]}
    total="in all"
    note={() => null}
  />
);

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly report: (entries: unknown[]) => void) {}
      observe() {
        this.report([{ contentRect: { width: 600 } }]);
      }
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('a shorter range that arrives while the last point is read does not break the chart', () => {
  const { rerender } = render(chart(30));
  const slider = screen.getByRole('slider');

  fireEvent.keyDown(slider, { key: 'End' });
  expect(slider.getAttribute('aria-valuenow')).toBe('29');
  expect(screen.getByText('in all').textContent).toBe('30 in all');

  rerender(chart(7));
  expect(slider.getAttribute('aria-valuenow')).toBe('6');
  expect(screen.queryByText('in all')).toBeNull();

  // The next key starts from the end of the range that is there now.
  fireEvent.keyDown(slider, { key: 'ArrowLeft' });
  expect(slider.getAttribute('aria-valuenow')).toBe('6');
  expect(screen.getByText('in all').textContent).toBe('7 in all');
});
