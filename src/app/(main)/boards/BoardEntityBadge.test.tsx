import { describe, expect, test } from 'vitest';
import { ShareContext, type ShareData } from '@/app/share/ShareProvider';
import type { BoardEntityType } from '@/lib/boards';
import { render, screen } from '@/test/render';
import { BoardEntityBadge } from './BoardEntityBadge';

const entityId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const boardId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const teamId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

const share: ShareData = {
  shareId: 'share-1',
  slug: 'slug',
  shareType: 4,
  boardId,
  parameters: {},
  token: 'share-token',
};

describe('BoardEntityBadge', () => {
  test.each<[BoardEntityType, string]>([
    ['website', `/websites/${entityId}`],
    ['pixel', `/pixels/${entityId}`],
    ['link', `/links/${entityId}`],
  ])('links a %s to its own page', (type, href) => {
    render(<BoardEntityBadge type={type} id={entityId} name="Example" />, {
      route: `/boards/${boardId}`,
    });

    expect(screen.getByRole('link')).toHaveAttribute('href', href);
    expect(screen.getByRole('link')).toHaveTextContent('Example');
  });

  test('keeps the link in the team of a team board', () => {
    render(<BoardEntityBadge type="website" id={entityId} name="Example" />, {
      route: `/teams/${teamId}/boards/${boardId}`,
    });

    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      `/teams/${teamId}/websites/${entityId}`,
    );
  });

  test("keeps the board's date range", () => {
    render(<BoardEntityBadge type="website" id={entityId} name="Example" />, {
      route: `/boards/${boardId}?date=7d`,
    });

    expect(screen.getByRole('link')).toHaveAttribute('href', `/websites/${entityId}?date=7d`);
  });

  test('stays a plain label on a shared board', () => {
    render(
      <ShareContext.Provider value={share}>
        <BoardEntityBadge type="website" id={entityId} name="Example" />
      </ShareContext.Provider>,
      { route: '/share/slug' },
    );

    expect(screen.getByText('Example')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
