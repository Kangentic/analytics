import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { BoardComponentConfig, BoardParameters } from '@/lib/types';
import { render, screen } from '@/test/render';

const entityId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const boardId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const linkedBoardId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

const currentBoard = vi.hoisted(() => ({
  value: { id: '', type: 'mixed', parameters: {} as BoardParameters },
}));

vi.mock('@/components/hooks', async importOriginal => ({
  ...(await importOriginal<typeof import('@/components/hooks')>()),
  useBoard: () => ({ board: currentBoard.value }),
}));

vi.mock('../useBoardEntityBadgeProps', () => ({
  useBoardEntityBadgeProps: (type?: string, id?: string) =>
    id ? { type, id, name: 'Example', domain: 'example.com' } : null,
}));

vi.mock('../useBoardEntityAvailability', () => ({
  useBoardEntityAvailability: () => ({ isLoading: false, isUnavailable: false }),
}));

vi.mock('../boardComponentRegistry', () => ({
  getComponentDefinition: () => ({ type: 'EventsMetricsBar' }),
}));

vi.mock('./BoardComponentRenderer', () => ({
  BoardComponentRenderer: () => null,
}));

import { BoardViewColumn } from './BoardViewColumn';

const component: BoardComponentConfig = {
  type: 'EventsMetricsBar',
  entityType: 'website',
  entityId,
  title: 'Active users',
};

describe('BoardViewColumn', () => {
  beforeEach(() => {
    currentBoard.value = { id: boardId, type: 'mixed', parameters: { rows: [] } };
  });

  test("opens the board the board's parameters name for the panel's entity", () => {
    currentBoard.value.parameters = { rows: [], entityBoards: { [entityId]: linkedBoardId } };

    render(<BoardViewColumn component={component} />, { route: `/boards/${boardId}` });

    expect(screen.getByRole('link')).toHaveAttribute('href', `/boards/${linkedBoardId}`);
  });

  test('opens the entity page when no board is named for the entity', () => {
    currentBoard.value.parameters = {
      rows: [],
      entityBoards: { 'dddddddd-dddd-dddd-dddd-dddddddddddd': linkedBoardId },
    };

    render(<BoardViewColumn component={component} />, { route: `/boards/${boardId}` });

    expect(screen.getByRole('link')).toHaveAttribute('href', `/websites/${entityId}`);
  });

  test('opens the entity page on a board without entity boards', () => {
    render(<BoardViewColumn component={component} />, { route: `/boards/${boardId}` });

    expect(screen.getByRole('link')).toHaveAttribute('href', `/websites/${entityId}`);
  });

  // jsdom does no layout, so these pin the styles that keep a wrapping title from squeezing the
  // badge: a gap between the two, the badge level with the title's first line, and a title that
  // may shrink below its longest word.
  test('lets a long title wrap beside the badge instead of squeezing it', () => {
    render(
      <BoardViewColumn
        component={{ ...component, title: 'A panel title long enough to wrap onto more lines' }}
      />,
      { route: `/boards/${boardId}` },
    );

    const heading = screen.getByRole('heading');
    expect(heading).toHaveStyle({ minWidth: '0px', overflowWrap: 'break-word' });
    expect(heading.parentElement).toHaveClass('gap-3', 'items-start');
    expect(heading.parentElement).toContainElement(screen.getByRole('link'));
  });
});
