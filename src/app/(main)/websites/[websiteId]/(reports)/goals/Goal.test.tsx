import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@/test/render';
import { Goal } from './Goal';

vi.mock('@/components/hooks', async importOriginal => {
  const actual = await importOriginal<typeof import('@/components/hooks')>();

  return {
    ...actual,
    useGoalQuery: () => ({
      data: { num: 300, total: 1200 },
      isLoading: false,
      isFetching: false,
      error: null,
    }),
  };
});

const renderGoal = (props: { showName?: boolean; allowEdit?: boolean; allowMaximize?: boolean }) =>
  render(
    <Goal
      id="goal-1"
      name="Signups"
      type="goal"
      parameters={{ name: 'Signups', type: 'event', value: 'signup' }}
      websiteId="website-1"
      startDate={new Date('2026-01-01T00:00:00Z')}
      endDate={new Date('2026-01-02T00:00:00Z')}
      {...props}
    />,
  );

const headerGrid = (container: HTMLElement) =>
  container.querySelector('[style*="grid-template-columns: 1fr auto"]');

describe('Goal', () => {
  test('heads the card with the goal name by default', () => {
    const { container } = renderGoal({ allowEdit: false, allowMaximize: false });

    expect(screen.getByText('Signups')).toBeInTheDocument();
    expect(headerGrid(container)).not.toBeNull();
    expect(screen.getByText('25%')).toBeInTheDocument();
  });

  // A board panel that already titles itself with the goal name hides the card's own copy.
  test('leaves the name out when asked, and keeps the conversion', () => {
    renderGoal({ showName: false, allowEdit: false, allowMaximize: false });

    expect(screen.queryByText('Signups')).not.toBeInTheDocument();
    expect(screen.getByText('signup')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
  });

  // With no name and no buttons the header would be an empty row plus its gap above the card.
  test('drops the empty header when it has neither a name nor a button', () => {
    const { container } = renderGoal({ showName: false, allowEdit: false, allowMaximize: false });

    expect(headerGrid(container)).toBeNull();
  });

  // Leaving the name out must not take the card's buttons with it.
  test('keeps the header for its buttons when the name is left out', () => {
    const { container } = renderGoal({ showName: false, allowEdit: false, allowMaximize: true });

    expect(headerGrid(container)).not.toBeNull();
    expect(headerGrid(container)?.querySelector('button')).not.toBeNull();
  });
});
