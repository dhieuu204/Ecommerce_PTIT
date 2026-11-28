import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { API, ApiError, api, apiStream } from '@/lib/api';
import type {
  AssistantChat,
  AssistantEvent,
  AssistantMessage,
  AssistantStatus,
} from '@/lib/assistant-types';
import { useSession } from '@/lib/auth';

export const assistantStatusKey = ['assistant', 'status'] as const;

// ----- Mở trợ lý từ chỗ khác (ví dụ trang tìm kiếm không ra kết quả), kèm câu hỏi điền sẵn -----

type OpenListener = (draft?: string) => void;
const openListeners = new Set<OpenListener>();

/** Mở khung trợ lý; `draft`: câu điền sẵn vào ô nhập (khách tự bấm gửi) */
export function openAssistant(draft?: string): void {
  openListeners.forEach((l) => l(draft));
}

/** Khung trợ lý lắng nghe lệnh mở từ chỗ khác */
export function useAssistantOpener(listener: OpenListener): void {
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => {
    const l: OpenListener = (draft) => ref.current(draft);
    openListeners.add(l);
    return () => {
      openListeners.delete(l);
    };
  }, []);
}

/** Câu trả lời đang được viết (chưa lưu) */
export interface PendingAnswer {
  text: string;
  /** "Đang tìm sản phẩm…": công cụ trợ lý đang chạy */
  status: string | null;
}

/** Lỗi hiện dưới ô nhập (giới hạn trong ngày, cuộc trò chuyện đầy…) */
export interface AssistantProblem {
  code: string;
  message: string;
}

/** Trợ lý có bật không (cả khi chưa đăng nhập) và còn bao nhiêu câu hỏi hôm nay */
export function useAssistantStatus() {
  const session = useSession();
  return useQuery({
    queryKey: [...assistantStatusKey, session.status === 'user' ? session.user.id : 'guest'],
    queryFn: () => api<AssistantStatus>(`${API.market}/assistant/status`),
    enabled: session.status !== 'loading',
    staleTime: 60_000,
  });
}

/**
 * Trạng thái khung trợ lý: cuộc trò chuyện, câu trả lời đang viết, gửi câu hỏi (đọc trả dần), dừng, đánh giá.
 * `active`: chỉ tải cuộc trò chuyện khi khung đã mở lần đầu.
 */
export function useAssistant(active: boolean) {
  const session = useSession();
  const qc = useQueryClient();
  const userId = session.status === 'user' ? session.user.id : null;
  const [chat, setChat] = useState<AssistantChat | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAnswer | null>(null);
  /** Câu hỏi vừa gửi, hiện ngay khi chờ trả lời */
  const [asking, setAsking] = useState<string | null>(null);
  const [problem, setProblem] = useState<AssistantProblem | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Đổi tài khoản / đăng xuất: bỏ cuộc trò chuyện đang giữ
  useEffect(() => {
    abortRef.current?.abort();
    setChat(null);
    setLoaded(false);
    setPending(null);
    setAsking(null);
    setProblem(null);
  }, [userId]);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setChat(await api<AssistantChat | null>(`${API.market}/assistant/chats/current`));
      setLoaded(true);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (active && userId && !loaded) void load();
  }, [active, userId, loaded, load]);

  const refreshStatus = () => void qc.invalidateQueries({ queryKey: assistantStatusKey });

  const newChat = useCallback(async () => {
    abortRef.current?.abort();
    setProblem(null);
    const created = await api<AssistantChat>(`${API.market}/assistant/chats`, { method: 'POST' });
    setChat(created);
    setLoaded(true);
    return created;
  }, []);

  const send = useCallback(
    /** `productId`: sản phẩm khách đang xem (hỏi ở trang sản phẩm) */
    async (text: string, productId?: string) => {
      const question = text.trim();
      if (!question || pending) return;
      setProblem(null);
      let target = chat;
      try {
        target ??= await newChat();
      } catch (e) {
        setProblem({ code: (e as ApiError).code ?? 'ERROR', message: (e as Error).message });
        return;
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setAsking(question);
      setPending({ text: '', status: null });
      const chatId = target.id;
      let finished = false;
      try {
        await apiStream<AssistantEvent>(
          `${API.market}/assistant/chats/${chatId}/messages`,
          { text: question, ...(productId && { productId }) },
          (e) => {
            switch (e.type) {
              case 'status':
                setPending((p) => (p ? { ...p, status: e.text } : p));
                break;
              case 'text':
                setPending((p) => (p ? { text: p.text + e.delta, status: null } : p));
                break;
              case 'reset':
                setPending({ text: '', status: null });
                break;
              case 'cards':
                setChat((c) => (c ? { ...c, cards: { ...c.cards, ...e.cards } } : c));
                break;
              case 'orders':
                setChat((c) => (c ? { ...c, orders: { ...c.orders, ...e.orders } } : c));
                break;
              case 'done': {
                finished = true;
                const user: AssistantMessage = {
                  index: e.message.index - 1,
                  role: 'user',
                  text: question,
                  at: new Date().toISOString(),
                  refs: [],
                  suggestions: [],
                  feedback: null,
                  error: false,
                };
                setChat((c) =>
                  c
                    ? {
                        ...c,
                        messages: [...c.messages, user, e.message],
                        questionCount: c.questionCount + (e.message.error ? 0 : 1),
                      }
                    : c,
                );
                qc.setQueriesData<AssistantStatus>({ queryKey: assistantStatusKey }, (s) =>
                  s ? { ...s, questionsLeftToday: e.questionsLeftToday } : s,
                );
                break;
              }
              case 'error':
                setProblem({ code: e.code, message: e.message });
                break;
            }
          },
          controller.signal,
        );
      } catch (e) {
        if ((e as Error).name === 'AbortError') {
          // Người dùng bấm Dừng: máy chủ lưu câu này là lỗi (không tính lượt); tải lại cho khớp
          void load();
        } else {
          const err = e as ApiError;
          setProblem({ code: err.code ?? 'ERROR', message: err.message });
          if (err.code === 'DAILY_LIMIT') refreshStatus();
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        setPending(null);
        setAsking(null);
        if (!finished && !controller.signal.aborted) refreshStatus();
      }
    },
    [chat, pending, newChat, load, qc],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const rate = useCallback(
    async (message: AssistantMessage, value: 'up' | 'down') => {
      if (!chat) return;
      const next = message.feedback === value ? null : value;
      setChat((c) =>
        c
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.index === message.index ? { ...m, feedback: next } : m,
              ),
            }
          : c,
      );
      try {
        await api(`${API.market}/assistant/chats/${chat.id}/messages/${message.index}/feedback`, {
          method: 'PUT',
          body: { value: next },
        });
      } catch {
        // không lưu được thì trả lại như cũ
        setChat((c) =>
          c
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.index === message.index ? { ...m, feedback: message.feedback } : m,
                ),
              }
            : c,
        );
      }
    },
    [chat],
  );

  return {
    signedIn: !!userId,
    sessionLoading: session.status === 'loading',
    chat,
    loaded,
    loadError,
    reload: load,
    pending,
    asking,
    problem,
    clearProblem: () => setProblem(null),
    send,
    stop,
    newChat,
    rate,
  };
}
