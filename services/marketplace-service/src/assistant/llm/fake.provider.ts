import {
  LlmError,
  LlmProvider,
  type LlmSession,
  type LlmSessionOptions,
  type LlmStepResult,
  type LlmToolCall,
  type LlmToolResult,
} from './llm.types';

/** Một bước giả lập: viết chữ (chia thành nhiều mảnh để thử trả dần), gọi công cụ, hoặc ném lỗi */
export type FakeStep =
  | { text?: string; toolCalls?: LlmToolCall[] }
  | { error: LlmError }
  | ((input: { text: string } | { toolResults: LlmToolResult[] }) => {
      text?: string;
      toolCalls?: LlmToolCall[];
    });

/**
 * Mô hình giả cho test (không gọi Google). Mỗi lần trợ lý mở phiên, lấy kịch bản tiếp theo trong hàng đợi;
 * ghi lại mọi thứ trợ lý gửi để test kiểm tra (lời dặn, lịch sử, kết quả công cụ).
 */
export class FakeLlmProvider extends LlmProvider {
  configuredValue = true;
  /** Kịch bản cho từng phiên, theo thứ tự mở phiên */
  readonly scripts: FakeStep[][] = [];
  /** Các phiên đã mở: tùy chọn và các đầu vào đã nhận */
  readonly sessions: Array<{
    options: LlmSessionOptions;
    inputs: Array<{ text: string } | { toolResults: LlmToolResult[] }>;
  }> = [];

  get configured(): boolean {
    return this.configuredValue;
  }

  /** Thêm kịch bản cho phiên kế tiếp */
  script(...steps: FakeStep[]): this {
    this.scripts.push(steps);
    return this;
  }

  reset(): void {
    this.scripts.length = 0;
    this.sessions.length = 0;
    this.configuredValue = true;
  }

  start(options: LlmSessionOptions): LlmSession {
    if (!this.configuredValue) throw new LlmError('Chưa có khóa.', 'not_configured', false);
    const steps = this.scripts.shift() ?? [{ text: 'Mình chưa có câu trả lời cho câu này.' }];
    const record = {
      options,
      inputs: [] as Array<{ text: string } | { toolResults: LlmToolResult[] }>,
    };
    this.sessions.push(record);
    let i = 0;
    return {
      step: async (input, onText, signal): Promise<LlmStepResult> => {
        if (signal.aborted) throw new LlmError('Quá thời gian chờ.', 'timeout', false);
        record.inputs.push(input);
        const step = steps[i++] ?? { text: '' };
        if (typeof step !== 'function' && 'error' in step) throw step.error;
        const out = typeof step === 'function' ? step(input) : step;
        const text = out.text ?? '';
        // Trả dần theo từng từ như mô hình thật
        for (const piece of text.match(/\S+\s*|\s+/g) ?? []) onText(piece);
        return {
          text,
          toolCalls: out.toolCalls ?? [],
          usage: { inputTokens: 100, outputTokens: Math.ceil(text.length / 4) },
          finish: 'stop',
        };
      },
    };
  }
}
