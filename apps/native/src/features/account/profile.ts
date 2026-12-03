import { useQuery } from '@tanstack/react-query';
import { API, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import type { Profile } from '@/lib/types';

export const PROFILE_KEY = ['account', 'me'] as const;

/** Hồ sơ của tôi (GET /me) */
export function useProfile() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: [...PROFILE_KEY, user?.id],
    queryFn: () => api<Profile>(`${API.user}/me`),
    enabled: !!user,
  });
}
