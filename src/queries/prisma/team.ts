import { Prisma, type Team, type TeamUser } from '@/generated/prisma/client';
import { PERMISSIONS, ROLE_PERMISSIONS, ROLES } from '@/lib/constants';
import { uuid } from '@/lib/crypto';
import prisma from '@/lib/prisma';
import { sanitizeSortFilters } from '@/lib/sort';
import type { PageResult, QueryFilters } from '@/lib/types';

import TeamFindManyArgs = Prisma.TeamFindManyArgs;

const TEAM_SORT_FIELDS = ['name', 'createdAt'] as const;

export async function getTeams(
  criteria: TeamFindManyArgs,
  filters: QueryFilters,
): Promise<PageResult<Team[]>> {
  const { getSearchParameters } = prisma;
  const sortFilters = sanitizeSortFilters(filters, TEAM_SORT_FIELDS);
  const { search } = sortFilters;

  const where: Prisma.TeamWhereInput = {
    ...criteria.where,
    ...getSearchParameters(search, [{ name: 'contains' }]),
  };

  return prisma.pagedQuery<TeamFindManyArgs>(
    'team',
    {
      ...criteria,
      where,
    },
    sortFilters,
  );
}

export async function getUserTeams(userId: string, filters: QueryFilters = {}) {
  const teams = await getTeams(
    {
      where: {
        deletedAt: null,
        members: {
          some: { userId },
        },
      },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
              },
            },
          },
        },
        _count: {
          select: {
            websites: {
              where: { deletedAt: null },
            },
            members: {
              where: {
                user: { deletedAt: null },
              },
            },
          },
        },
      },
    },
    filters,
  );

  // The access code lets anyone join the team as a member, so only roles that can edit the
  // team (owners and managers) receive it.
  return {
    ...teams,
    data: teams.data.map((team): Omit<Team, 'accessCode'> & { accessCode?: Team['accessCode'] } => {
      const role = (team as any).members?.find(member => member.userId === userId)?.role;

      if (ROLE_PERMISSIONS[role]?.includes(PERMISSIONS.teamUpdate)) {
        return team;
      }

      const { accessCode: _accessCode, ...rest } = team;

      return rest;
    }),
  };
}

export async function getAllUserTeams(userId: string) {
  return prisma.client.team.findMany({
    where: {
      deletedAt: null,
      members: {
        some: { userId },
      },
    },
    select: {
      id: true,
      name: true,
      logoUrl: true,
    },
  });
}

export async function getUserOwnedTeamCount(userId: string) {
  return prisma.client.team.count({
    where: {
      deletedAt: null,
      members: {
        some: { userId, role: ROLES.teamOwner },
      },
    },
  });
}

export async function ownsTeamWithWebsites(userId: string) {
  const count = await prisma.client.team.count({
    where: {
      deletedAt: null,
      members: { some: { userId, role: ROLES.teamOwner } },
      websites: { some: { deletedAt: null } },
    },
  });

  return count > 0;
}

export async function getTeamOwner(teamId: string) {
  return prisma.client.teamUser.findFirst({
    where: { teamId, role: ROLES.teamOwner },
    select: { userId: true },
  });
}

export async function createTeam(
  data: Prisma.TeamCreateInput,
  userId: string,
): Promise<[Team, TeamUser]> {
  const { id } = data;
  const { client, transaction } = prisma;

  return transaction([
    client.team.create({
      data,
    }),
    client.teamUser.create({
      data: {
        id: uuid(),
        teamId: id,
        userId,
        role: ROLES.teamOwner,
      },
    }),
  ]) as Promise<[Team, TeamUser]>;
}
