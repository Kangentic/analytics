import { expect, test, vi } from 'vitest';
import { getUserTeams, ownsTeamWithWebsites } from './team';

const { pagedQueryMock, countMock } = vi.hoisted(() => ({
  pagedQueryMock: vi.fn(),
  countMock: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  default: {
    client: { team: { count: countMock } },
    getSearchParameters: () => ({}),
    pagedQuery: pagedQueryMock,
  },
}));
vi.mock('@/lib/redis', () => ({ default: { enabled: false } }));
vi.mock('./website', () => ({ deleteWebsite: vi.fn() }));

const team = (id: string, role: string) => ({
  id,
  name: id,
  accessCode: `code-${id}`,
  members: [
    { userId: 'user-1', role },
    { userId: 'someone-else', role: 'team-owner' },
  ],
});

// The access code lets anyone join a team as a full member. A view-only member who reads it
// could leave and rejoin with more access, so only roles that can edit the team receive it.
test('getUserTeams only returns the access code to team owners and managers', async () => {
  pagedQueryMock.mockResolvedValue({
    data: [
      team('owned', 'team-owner'),
      team('managed', 'team-manager'),
      team('member', 'team-member'),
      team('viewer', 'team-view-only'),
    ],
    count: 4,
  });

  const { data } = await getUserTeams('user-1');
  const codes = Object.fromEntries(data.map((t: any) => [t.id, t.accessCode]));

  expect(codes).toEqual({
    owned: 'code-owned',
    managed: 'code-managed',
    member: undefined,
    viewer: undefined,
  });
  expect(data.find((t: any) => t.id === 'viewer')).not.toHaveProperty('accessCode');
});

// Deleting an owner deletes their team, so one whose team has websites must be found. A member is
// no owner, and neither a team nor a website that was deleted holds anyone back.
test.each([
  [0, false],
  [1, true],
])('ownsTeamWithWebsites with %i such teams is %s', async (count, expected) => {
  countMock.mockResolvedValue(count);

  await expect(ownsTeamWithWebsites('user-1')).resolves.toBe(expected);
  expect(countMock).toHaveBeenLastCalledWith({
    where: {
      deletedAt: null,
      members: { some: { userId: 'user-1', role: 'team-owner' } },
      websites: { some: { deletedAt: null } },
    },
  });
});
