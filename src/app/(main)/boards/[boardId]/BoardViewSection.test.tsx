import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ShareContext, type ShareData } from '@/app/share/ShareProvider';
import type { BoardParameters, BoardSection } from '@/lib/types';
import { render, screen } from '@/test/render';

const boardId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const entityId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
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
    id ? { type, id, name: 'Desktop', domain: 'example.com' } : null,
}));

import { BoardViewSection } from './BoardViewSection';

const share: ShareData = {
  shareId: 'share-1',
  slug: 'slug',
  shareType: 4,
  boardId,
  parameters: {},
  token: 'share-token',
};

const entitySection: BoardSection = { id: 'desktop', entityType: 'website', entityId };

describe('BoardViewSection heading', () => {
  beforeEach(() => {
    currentBoard.value = { id: boardId, type: 'mixed', parameters: { rows: [] } };
  });

  test("opens the board the board's parameters name for the section's entity", () => {
    currentBoard.value.parameters = { rows: [], entityBoards: { [entityId]: linkedBoardId } };

    render(<BoardViewSection section={entitySection} />, { route: `/boards/${boardId}` });

    expect(screen.getByRole('link', { name: 'Desktop' })).toHaveAttribute(
      'href',
      `/boards/${linkedBoardId}`,
    );
  });

  test('opens the entity page when no board is named for the entity', () => {
    render(<BoardViewSection section={entitySection} />, { route: `/boards/${boardId}` });

    expect(screen.getByRole('link', { name: 'Desktop' })).toHaveAttribute(
      'href',
      `/websites/${entityId}`,
    );
  });

  test('links its title when it has one, to the same place', () => {
    render(<BoardViewSection section={{ ...entitySection, title: 'Apps' }} />, {
      route: `/boards/${boardId}`,
    });

    expect(screen.getByRole('link', { name: 'Apps' })).toHaveAttribute(
      'href',
      `/websites/${entityId}`,
    );
  });

  test('stays plain text for a section with no entity', () => {
    render(<BoardViewSection section={{ id: 'notes', title: 'Notes' }} />, {
      route: `/boards/${boardId}`,
    });

    expect(screen.getByRole('heading', { name: 'Notes' })).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  test('stays plain text on a shared board', () => {
    currentBoard.value.parameters = { rows: [], entityBoards: { [entityId]: linkedBoardId } };

    render(
      <ShareContext.Provider value={share}>
        <BoardViewSection section={entitySection} />
      </ShareContext.Provider>,
      { route: '/share/slug' },
    );

    expect(screen.getByRole('heading', { name: 'Desktop' })).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
