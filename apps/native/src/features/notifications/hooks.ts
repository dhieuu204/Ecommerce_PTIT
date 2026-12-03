import type { Page } from '@san/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { API, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import type { AppNotification } from '@/lib/chat-types';
import { webLinkToRoute } from './web-link';

/** Mọi dữ liệu thông báo nằm dưới khóa này (Socket.IO báo có thông báo mới thì làm mới) */
export const NOTIFICATIONS_KEY = ['notifications'] as const;
export const NOTIFICATIONS_UNREAD_KEY = [...NOTIFICATIONS_KEY, 'unread'] as const;
export type { AppNotification, Page };

/** Số thông báo chưa đọc (badge ở tab Thông báo) */
export function useUnreadNotifications() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: NOTIFICATIONS_UNREAD_KEY,
    queryFn: async () =>
      (await api<{ count: number }>(`${API.market}/me/notifications/unread-count`)).count,
    enabled: !!user,
    refetchInterval: 60_000,
  });
}

/** Đánh dấu đã đọc một thông báo hoặc tất cả */
export function useReadNotifications() {
  const qc = useQueryClient();
  const done = (count: number) => {
    qc.setQueryData(NOTIFICATIONS_UNREAD_KEY, count);
    void qc.invalidateQueries({ queryKey: [...NOTIFICATIONS_KEY, 'list'] });
  };
  const one = useMutation({
    mutationFn: (id: string) =>
      api<{ count: number }>(`${API.market}/me/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: (r) => done(r.count),
  });
  const all = useMutation({
    mutationFn: () =>
      api<{ count: number }>(`${API.market}/me/notifications/read-all`, { method: 'POST' }),
    onSuccess: (r) => done(r.count),
  });
  return { one, all };
}

/** Bấm một thông báo: đánh dấu đã đọc, mở màn hình liên quan (đổi link web sang route app) */
export function useOpenNotification() {
  const { one } = useReadNotifications();
  return (n: AppNotification) => {
    if (!n.read) one.mutate(n.id);
    const to = webLinkToRoute(n.link);
    if (to) router.push(to as Href);
  };
}
