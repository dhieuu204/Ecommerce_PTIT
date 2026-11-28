/**
 * Lớp trung gian giữa trợ lý và nhà cung cấp mô hình AI (AI-01). Trợ lý chỉ biết các kiểu ở đây; đổi Gemini
 * sang nhà cung cấp khác chỉ cần viết một LlmProvider mới. Test dùng FakeLlmProvider, không gọi ra ngoài.
 */

/** Một công cụ trợ lý cho phép mô hình gọi. `parameters` là JSON Schema của tham số */
export interface LlmToolDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** Mô hình muốn gọi một công cụ */
export interface LlmToolCall {
  /** Mã lần gọi (nếu nhà cung cấp có), gửi lại kèm kết quả */
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

/** Kết quả chạy công cụ gửi lại cho mô hình */
export interface LlmToolResult {
  id?: string;
  name: string;
  result: Record<string, unknown>;
}

/** Một lượt trong lịch sử trò chuyện đã lưu (chỉ chữ; công cụ của lượt cũ không gửi lại) */
export interface LlmHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

/** Kết quả một lần gọi mô hình: chữ đã viết (đã được đẩy dần qua onText) và các công cụ muốn gọi */
export interface LlmStepResult {
  text: string;
  toolCalls: LlmToolCall[];
  usage: LlmUsage;
  /** stop: viết xong; max_tokens: bị cắt vì quá dài */
  finish: 'stop' | 'max_tokens' | 'other';
}

/** Một lượt hỏi đáp: gửi câu hỏi, rồi gửi kết quả công cụ cho tới khi mô hình viết xong */
export interface LlmSession {
  step(
    input: { text: string } | { toolResults: LlmToolResult[] },
    onText: (delta: string) => void,
    signal: AbortSignal,
  ): Promise<LlmStepResult>;
}

export interface LlmSessionOptions {
  model: string;
  system: string;
  history: LlmHistoryTurn[];
  tools: LlmToolDeclaration[];
}

/** Lỗi khi gọi mô hình. `retryable`: thử model dự phòng có thể được */
export class LlmError extends Error {
  constructor(
    message: string,
    readonly kind:
      'not_configured' | 'rate_limit' | 'unavailable' | 'blocked' | 'timeout' | 'other',
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}

/** Nhà cung cấp mô hình (token tiêm phụ thuộc của NestJS) */
export abstract class LlmProvider {
  /** Có khóa API chưa */
  abstract get configured(): boolean;
  abstract start(options: LlmSessionOptions): LlmSession;
}
