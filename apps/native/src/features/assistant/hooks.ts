/**
 * Trợ lý AI tư vấn mua hàng (AI-01..04): trạng thái, cuộc trò chuyện, gửi câu hỏi đọc trả dần, dừng, đánh giá.
 * Giống apps/web/src/hooks/use-assistant.ts.
 */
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

export const ASSISTANT_STATUS_KEY = ['assistant', 'status'] as const;

/** Tên trợ lý và câu hỏi gợi ý do admin đặt (GET /site, mục assistant) */
export interface AssistantSite {
  name: string;
  samples: string[];
  productSamples: string[];
}
const SITE_FALLBACK: AssistantSite = {
  name: 'Trợ lý HK',
  samples: [
    'Tư vấn điện thoại chụp ảnh đẹp dưới 15 triệu',
    'So sánh iPhone và Galaxy mới nhất',
    'Laptop nào hợp cho sinh viên lập trình?',
    'Đơn hàng gần nhất của tôi đang ở đâu?',
  ],
  productSamples: [
    'Sản phẩm này có tốt không?',
    'Shop nào bán sản phẩm này rẻ nhất?',
    'Nên mua phụ kiện gì kèm theo?',
  ],
};

export function useAssistantSite(): AssistantSite {
  const q = useQuery({
    queryKey: ['site'],
    queryFn: () => api<{ assistant?: Partial<AssistantSite> }>(`${API.market}/site`),
    staleTime: 5 * 60_000,
  });
  const a = q.data?.assistant;
  return {
    name: a?.name || SITE_FALLBACK.name,
    samples: a?.samples?.length ? a.samples : SITE_FALLBACK.samples,
    productSamples: a?.productSamples?.length ? a.productSamples : SITE_FALLBACK.productSamples,
  };
}

/** Trợ lý có bật, đã cấu hình chưa, còn bao nhiêu câu hỏi hôm nay */
export function useAssistantStatus() {
  const session = useSession();
  return useQuery({
    queryKey: [...ASSISTANT_STATUS_KEY, session.status === 'user' ? session.user.id : 'guest'],
    queryFn: () => api<AssistantStatus>(`${API.market}/assistant/status`),
    enabled: session.status !== 'loading',
    staleTime: 60_000,
  });
}

/** Câu trả lời đang được viết (chưa lưu) */
export interface PendingAnswer {
  text: string;
  /** "Đang tìm sản phẩm…": công cụ của trợ lý đang chạy */
  status: string | null;
}

export interface AssistantProblem {
  code: string;
  message: string;
}

export function useAssistant() {
  const session = useSession();
  const qc = useQueryClient();
  const userId = session.status === 'user' ? session.user.id : null;
  const [chat, setChat] = useState<AssistantChat | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAnswer | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [problem, setProblem] = useState<AssistantProblem | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  /** Màn trợ lý đã đóng: không cập nhật state nữa */
  const unmounted = useRef(false);

  // Rời màn trợ lý: dừng câu trả lời đang đọc dở
  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      abortRef.current?.abort();
    };
  }, []);

  // Đổi người dùng: bỏ cuộc trò chuyện của người trước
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
    if (userId && !loaded) void load();
  }, [userId, loaded, load]);

  const refreshStatus = useCallback(
    () => void qc.invalidateQueries({ queryKey: ASSISTANT_STATUS_KEY }),
    [qc],
  );

  const newChat = useCallback(async () => {
    abortRef.current?.abort();
    setProblem(null);
    const created = await api<AssistantChat>(`${API.market}/assistant/chats`, { method: 'POST' });
    setChat(created);
    setLoaded(true);
    return created;
  }, []);

  /** Gửi câu hỏi; `productId`: sản phẩm khách đang xem */
  const send = useCallback(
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
      let finished = false;
      try {
        await apiStream<AssistantEvent>(
          `${API.market}/assistant/chats/${target.id}/messages`,
          { text: question, ...(productId ? { productId } : {}) },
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
                qc.setQueriesData<AssistantStatus>({ queryKey: ASSISTANT_STATUS_KEY }, (s) =>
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
          // Bấm dừng: máy chủ vẫn lưu phần đã viết, tải lại để thấy (rời màn thì thôi)
          if (!unmounted.current) void load();
        } else if (!unmounted.current) {
          const err = e as ApiError;
          setProblem({ code: err.code ?? 'ERROR', message: err.message });
          if (err.code === 'DAILY_LIMIT') refreshStatus();
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        if (!unmounted.current) {
          setPending(null);
          setAsking(null);
          if (!finished && !controller.signal.aborted) refreshStatus();
        }
      }
    },
    [chat, pending, newChat, load, qc, refreshStatus],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  /** Đánh giá câu trả lời (bấm lại để bỏ) */
  const rate = useCallback(
    async (message: AssistantMessage, value: 'up' | 'down') => {
      if (!chat) return;
      const next = message.feedback === value ? null : value;
      const setFeedback = (f: AssistantMessage['feedback']) =>
        setChat((c) =>
          c
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.index === message.index ? { ...m, feedback: f } : m,
                ),
              }
            : c,
        );
      setFeedback(next);
      try {
        await api(`${API.market}/assistant/chats/${chat.id}/messages/${message.index}/feedback`, {
          method: 'PUT',
          body: { value: next },
        });
      } catch {
        setFeedback(message.feedback);
      }
    },
    [chat],
  );

  return { chat, loaded, loadError, load, pending, asking, problem, send, stop, rate, newChat };
}
