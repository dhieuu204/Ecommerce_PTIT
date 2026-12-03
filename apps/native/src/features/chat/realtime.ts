/**
 * Kết nối Socket.IO dùng chung cả app (MSG-01, MSG-02), giống apps/web/src/components/realtime-connector.tsx.
 * Một kết nối duy nhất, đếm số màn hình đang dùng (useRealtime): màn đầu tiên mở thì kết nối, đăng xuất thì đóng.
 * Sự kiện tới thì cập nhật dữ liệu React Query; dữ liệu thật vẫn lấy qua REST.
 */
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import { NOTIFICATIONS_KEY, NOTIFICATIONS_UNREAD_KEY } from '@/features/notifications/hooks';
import { API, getAccessToken, refreshSession } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import type { AppNotification, ChatMessage, ChatRole } from '@/lib/chat-types';
import { SERVER_URL } from '@/lib/config';
import { appendMessage, CHAT_KEY, CHAT_UNREAD_KEY, conversationKey } from './hooks';

const SOCKET_PATH = `${API.market}/socket.io`;

let socket: Socket | null = null;
let socketUser: string | null = null;
let users = 0;

function connect(qc: QueryClient, userId: string) {
  if (socket && socketUser === userId) return;
  disconnect();
  socketUser = userId;
  let connectedBefore = false;
  let authRetries = 0;
  const refetchAll = () => {
    void qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
    void qc.invalidateQueries({ queryKey: CHAT_KEY });
  };
  const s = io(SERVER_URL, {
    path: SOCKET_PATH,
    // Gửi vé mới nhất mỗi lần kết nối (vé đổi sau mỗi lần làm mới)
    auth: (cb) => cb({ token: getAccessToken() }),
    transports: ['websocket'],
  });
  s.on('connect', () => {
    authRetries = 0;
    if (connectedBefore) refetchAll();
    connectedBefore = true;
  });
  s.on('connect_error', (err: Error) => {
    // Lỗi mạng: Socket.IO tự thử lại. Bị từ chối vé: làm mới vé rồi kết nối lại (tối đa 3 lần)
    if (s.active) return;
    const code = (err as Error & { data?: { code?: string } }).data?.code;
    if ((code === 'TOKEN_EXPIRED' || code === 'UNAUTHENTICATED') && authRetries < 3) {
      authRetries += 1;
      void refreshSession().then((ok) => {
        if (ok) s.connect();
      });
    }
  });
  s.on('notification:new', (p: { notification: AppNotification; unreadCount: number }) => {
    qc.setQueryData(NOTIFICATIONS_UNREAD_KEY, p.unreadCount);
    void qc.invalidateQueries({ queryKey: [...NOTIFICATIONS_KEY, 'list'] });
  });
  s.on('chat:message', (p: { conversationId: string; message: ChatMessage }) => {
    appendMessage(qc, p.message);
    void qc.invalidateQueries({ queryKey: conversationKey(p.conversationId) });
    void qc.invalidateQueries({ queryKey: [...CHAT_KEY, 'conversations'] });
    void qc.invalidateQueries({ queryKey: CHAT_UNREAD_KEY });
  });
  s.on('chat:read', (p: { conversationId: string; role: ChatRole }) => {
    void qc.invalidateQueries({ queryKey: conversationKey(p.conversationId) });
    void qc.invalidateQueries({ queryKey: [...CHAT_KEY, 'conversations'] });
    void qc.invalidateQueries({ queryKey: CHAT_UNREAD_KEY });
    void qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
  });
  socket = s;
}

function disconnect() {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
  socketUser = null;
}

/**
 * Giữ kết nối realtime trong lúc màn hình này đang mở. Gọi ở mọi màn cần cập nhật tức thì
 * (tab Thông báo, tab Tôi, chat). Có thể gọi một lần ở layout gốc để luôn kết nối.
 */
export function useRealtime() {
  const user = useCurrentUser();
  const qc = useQueryClient();
  const userId = user?.id;
  useEffect(() => {
    if (!userId) {
      if (socket) disconnect();
      return;
    }
    users += 1;
    connect(qc, userId);
    return () => {
      users -= 1;
      if (users <= 0) {
        users = 0;
        disconnect();
      }
    };
  }, [userId, qc]);
}

/** Component gắn ở layout gốc: luôn giữ kết nối khi đã đăng nhập */
export function RealtimeConnector() {
  useRealtime();
  return null;
}
