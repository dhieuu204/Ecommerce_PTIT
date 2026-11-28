/** Trợ lý AI tư vấn mua hàng (AI-01..05): kiểu dữ liệu khớp marketplace-service/src/assistant */
import type { ProductCardData } from './catalog-types';

export interface AssistantStatus {
  enabled: boolean;
  configured: boolean;
  questionsLeftToday: number;
  dailyLimit: number;
  maxQuestionChars: number;
}

export interface AssistantMessage {
  /** Vị trí trong cuộc trò chuyện (dùng khi đánh giá) */
  index: number;
  role: 'user' | 'assistant';
  text: string;
  at: string;
  refs: string[];
  suggestions: string[];
  feedback: 'up' | 'down' | null;
  error: boolean;
}

export interface AssistantOrderRef {
  id: string;
  code: string;
}

export interface AssistantChat {
  id: string;
  messages: AssistantMessage[];
  /** Mã ngắn [[P1]] → thẻ sản phẩm (giá lấy mới từ database); thiếu mã = sản phẩm không còn bán */
  cards: Record<string, ProductCardData>;
  orders: Record<string, AssistantOrderRef>;
  questionCount: number;
  maxQuestions: number;
  createdAt: string;
}

/** Sự kiện trả dần của POST /assistant/chats/{id}/messages */
export type AssistantEvent =
  | { type: 'status'; text: string }
  | { type: 'text'; delta: string }
  | { type: 'reset' }
  | { type: 'cards'; cards: Record<string, ProductCardData> }
  | { type: 'orders'; orders: Record<string, AssistantOrderRef> }
  | { type: 'done'; message: AssistantMessage; questionsLeftToday: number }
  | { type: 'error'; code: string; message: string };

/** Thống kê cho admin (GET /admin/assistant/stats) */
export interface AssistantStats {
  today: { questions: number; users: number };
  last7Days: {
    questions: number;
    users: number;
    helpful: number;
    notHelpful: number;
    errors: number;
    avgMs: number | null;
  };
  recentNotHelpful: Array<{
    chatId: string;
    question: string;
    answer: string;
    at: string;
    model: string | null;
  }>;
}
