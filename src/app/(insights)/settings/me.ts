import { useQuery } from '@tanstack/react-query';
import { type InsightsError, requestApi } from '../components/data';

export type UserRole = 'admin' | 'user' | 'view-only';

export interface Me {
  id: string;
  username: string;
  role: UserRole;
  isAdmin: boolean;
}

export const ROLE_NAMES: Record<UserRole, string> = {
  'view-only': 'View only',
  user: 'User',
  admin: 'Admin',
};

export const ME = ['me'];

export function useMe() {
  return useQuery<{ user: Me; passwordChangeRequired: boolean }, InsightsError>({
    queryKey: ME,
    queryFn: () => requestApi('me'),
  });
}
