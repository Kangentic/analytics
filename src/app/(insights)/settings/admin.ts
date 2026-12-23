import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type InsightsError, requestApi } from '../components/data';
import type { UserRole } from './me';

/** What an admin reads and changes about everyone else. All of it is refused to anyone else. */
export interface Person {
  id: string;
  username: string;
  role: UserRole;
  twoFactorRequired: boolean;
}

export type TeamRole = 'team-owner' | 'team-manager' | 'team-member' | 'team-view-only';

export interface Team {
  id: string;
  name: string;
  twoFactorRequired: boolean;
}

interface App {
  id: string;
  name: string;
  domain: string | null;
  team: Team | null;
}

interface Paged<T> {
  data: T[];
  count: number;
}

/** Everything under it is read again after a change, since one change shows in several places. */
export const ADMIN = ['admin'];

export const PEOPLE_PER_PAGE = 20;

export function usePeople(search: string, page: number) {
  return useQuery<Paged<Person>, InsightsError>({
    queryKey: [...ADMIN, 'people', search, page],
    queryFn: () =>
      requestApi('admin/users', {
        params: {
          page: String(page),
          pageSize: String(PEOPLE_PER_PAGE),
          orderBy: 'username',
          sortDescending: 'false',
          ...(search && { search }),
        },
      }),
    placeholderData: keepPreviousData,
  });
}

export function useApps() {
  return useQuery<Paged<App>, InsightsError>({
    queryKey: [...ADMIN, 'apps'],
    // A list stops at 20 unless it is told otherwise.
    queryFn: () => requestApi('admin/websites', { params: { pageSize: '100' } }),
  });
}

/** Each member's role in the team, by the member's id. */
export function useMembers(teamId: string | undefined) {
  return useQuery<Record<string, TeamRole>, InsightsError>({
    queryKey: [...ADMIN, 'members', teamId],
    queryFn: async () => {
      const { data } = await requestApi<Paged<{ userId: string; role: TeamRole }>>(
        `teams/${teamId}/users`,
        { params: { pageSize: '1000' } },
      );

      return Object.fromEntries(data.map(({ userId, role }) => [userId, role]));
    },
    enabled: Boolean(teamId),
  });
}
