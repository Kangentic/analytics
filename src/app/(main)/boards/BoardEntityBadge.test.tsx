import { describe, expect, test } from 'vitest';
import { ShareContext, type ShareData } from '@/app/share/ShareProvider';
import type { BoardEntityType } from '@/lib/boards';
import { render, screen } from '@/test/render';
import { BoardEntityBadge } from './BoardEntityBadge';

const entityId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const boardId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const teamId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
const linkedBoardId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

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

  test('links to the board it is given instead of its own page', () => {
    render(
      <BoardEntityBadge type="website" id={entityId} name="Example" boardId={linkedBoardId} />,
      { route: `/boards/${boardId}` },
    );

    expect(screen.getByRole('link')).toHaveAttribute('href', `/boards/${linkedBoardId}`);
    expect(screen.getByRole('link')).toHaveTextContent('Example');
  });

  test('keeps a board link in the team of a team board', () => {
    render(
      <BoardEntityBadge type="website" id={entityId} name="Example" boardId={linkedBoardId} />,
      { route: `/teams/${teamId}/boards/${boardId}` },
    );

    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      `/teams/${teamId}/boards/${linkedBoardId}`,
    );
  });

  test("keeps the board's date range and filters on a board link", () => {
    render(
      <BoardEntityBadge type="website" id={entityId} name="Example" boardId={linkedBoardId} />,
      { route: `/boards/${boardId}?date=7d&country=eq.US` },
    );

    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      `/boards/${linkedBoardId}?date=7d&country=eq.US`,
    );
  });

  test('stays a plain label on a shared board even with a board to open', () => {
    render(
      <ShareContext.Provider value={share}>
        <BoardEntityBadge type="website" id={entityId} name="Example" boardId={linkedBoardId} />
      </ShareContext.Provider>,
      { route: '/share/slug' },
    );

    expect(screen.getByText('Example')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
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

  // jsdom does no layout, so these pin the styles that stop a panel header from squeezing the
  // badge: whichever element is the header's flex item never shrinks, and the name never wraps.
  test('never shrinks or wraps when it links', () => {
    render(<BoardEntityBadge type="website" id={entityId} name="Example" />, {
      route: `/boards/${boardId}`,
    });

    const link = screen.getByRole('link');
    expect(link).toHaveStyle({ flexShrink: '0' });
    expect(link.firstElementChild).toHaveStyle({ flexShrink: '0', whiteSpace: 'nowrap' });
  });

  test('never shrinks or wraps on a shared board', () => {
    render(
      <ShareContext.Provider value={share}>
        <BoardEntityBadge type="website" id={entityId} name="Example" />
      </ShareContext.Provider>,
      { route: '/share/slug' },
    );

    const pill = screen.getByText('Example').parentElement;
    expect(pill).toHaveStyle({ flexShrink: '0', whiteSpace: 'nowrap' });
  });
});
