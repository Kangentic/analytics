import { describe, expect, test } from 'vitest';
import { render, screen } from '@/test/render';
import { MetricCard } from './MetricCard';

// The card is the column holding the label's row.
const card = () => screen.getByText('Users').parentElement?.parentElement;

describe('MetricCard padding', () => {
  test('pads its content by default, inside its border', () => {
    render(<MetricCard value={1} label="Users" />);

    expect(card()).toHaveClass('px-6', 'py-4', 'border');
  });

  test('drops its padding and border when neither is wanted', () => {
    render(<MetricCard value={1} label="Users" bordered={false} padded={false} />);

    expect(card()).toHaveClass('px-0', 'py-0');
    expect(card()).not.toHaveClass('px-6', 'py-4', 'border');
  });
});
