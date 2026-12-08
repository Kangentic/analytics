import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@/test/render';
import { BoardGoal } from './BoardGoal';

vi.mock('@/components/hooks/queries/useSavedDefinitionsQuery', () => ({
  useGoalDefinitionQuery: () => ({
    data: {
      id: 'goal-1',
      name: 'Signups',
      type: 'goal',
      websiteId: 'website-1',
      parameters: { name: 'Signups', type: 'event', value: 'signup' },
    },
    isLoading: false,
    isFetching: false,
    error: null,
  }),
}));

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

describe('BoardGoal', () => {
  test('heads the card with the goal name by default', () => {
    render(<BoardGoal websiteId="website-1" reportId="goal-1" />);

    expect(screen.getByText('Signups')).toBeInTheDocument();
  });

  // A panel's `showName: false` prop reaches the card, so a panel titled with the goal name
  // prints it once.
  test('passes showName through to the card', () => {
    render(<BoardGoal websiteId="website-1" reportId="goal-1" showName={false} />);

    expect(screen.queryByText('Signups')).not.toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
  });
});
