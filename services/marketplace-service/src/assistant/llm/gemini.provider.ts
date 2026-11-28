import { Injectable } from '@nestjs/common';
import {
  ApiError,
  FinishReason,
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type GenerateContentConfig,
  type Part,
} from '@google/genai';
import { AppConfig } from '../../config';
import {
  LlmError,
  LlmProvider,
  type LlmSession,
  type LlmSessionOptions,
  type LlmStepResult,
  type LlmToolCall,
  type LlmToolResult,
} from './llm.types';

const THINKING_LEVELS: Record<string, ThinkingLevel> = {
  MINIMAL: ThinkingLevel.MINIMAL,
  LOW: ThinkingLevel.LOW,
  MEDIUM: ThinkingLevel.MEDIUM,
  HIGH: ThinkingLevel.HIGH,
};

/** Đổi lỗi của Gemini sang LlmError: hết lượt, quá tải, lỗi máy chủ thì thử model dự phòng được */
export function toLlmError(e: unknown): LlmError {
  if (e instanceof LlmError) return e;
  if (e instanceof ApiError) {
    if (e.status === 429) return new LlmError('Gemini hết lượt (429).', 'rate_limit', true);
    if (e.status >= 500)
      return new LlmError(`Gemini lỗi máy chủ (${e.status}).`, 'unavailable', true);
    // 400/404: thường do tên model sai hoặc model không hỗ trợ một tùy chọn → model dự phòng có thể chạy được
    return new LlmError(`Gemini từ chối yêu cầu (${e.status}): ${e.message}`, 'other', true);
  }
  const name = (e as Error | undefined)?.name;
  if (name === 'AbortError' || name === 'TimeoutError') {
    return new LlmError('Quá thời gian chờ Gemini.', 'timeout', false);
  }
  return new LlmError(`Không gọi được Gemini: ${(e as Error)?.message ?? e}`, 'unavailable', true);
}

/**
 * Một lượt hỏi đáp với Gemini. Giữ nguyên các phần (part) model trả về, kể cả chữ ký suy nghĩ
 * (`thoughtSignature`), rồi gửi lại ở lần gọi sau: Gemini 3 trở lên yêu cầu điều này khi gọi công cụ.
 */
class GeminiSession implements LlmSession {
  private readonly contents: Content[];

  constructor(
    private readonly ai: GoogleGenAI,
    private readonly options: LlmSessionOptions,
    private readonly thinkingLevel: ThinkingLevel | undefined,
  ) {
    this.contents = options.history.map((h) => ({ role: h.role, parts: [{ text: h.text }] }));
  }

  async step(
    input: { text: string } | { toolResults: LlmToolResult[] },
    onText: (delta: string) => void,
    signal: AbortSignal,
  ): Promise<LlmStepResult> {
    this.contents.push(
      'text' in input
        ? { role: 'user', parts: [{ text: input.text }] }
        : {
            role: 'user',
            parts: input.toolResults.map((r) => ({
              functionResponse: { id: r.id, name: r.name, response: r.result },
            })),
          },
    );

    const config: GenerateContentConfig = {
      systemInstruction: this.options.system,
      tools: [
        {
          functionDeclarations: this.options.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parametersJsonSchema: t.parameters,
          })),
        },
      ],
      // Trợ lý tự chạy công cụ và kiểm quyền, không để SDK tự gọi
      automaticFunctionCalling: { disable: true },
      maxOutputTokens: 4096,
      abortSignal: signal,
      ...(this.thinkingLevel && { thinkingConfig: { thinkingLevel: this.thinkingLevel } }),
    };

    const modelParts: Part[] = [];
    const toolCalls: LlmToolCall[] = [];
    let text = '';
    let finish: LlmStepResult['finish'] = 'stop';
    let inputTokens = 0;
    let outputTokens = 0;
    try {
      const stream = await this.ai.models.generateContentStream({
        model: this.options.model,
        contents: this.contents,
        config,
      });
      for await (const chunk of stream) {
        if (chunk.promptFeedback?.blockReason) {
          throw new LlmError('Gemini chặn câu hỏi này.', 'blocked', false);
        }
        const candidate = chunk.candidates?.[0];
        for (const part of candidate?.content?.parts ?? []) {
          modelParts.push(part);
          if (part.functionCall?.name) {
            toolCalls.push({
              id: part.functionCall.id,
              name: part.functionCall.name,
              args: part.functionCall.args ?? {},
            });
          } else if (part.text && !part.thought) {
            text += part.text;
            onText(part.text);
          }
        }
        const reason = candidate?.finishReason;
        if (reason === FinishReason.MAX_TOKENS) finish = 'max_tokens';
        else if (
          reason === FinishReason.SAFETY ||
          reason === FinishReason.PROHIBITED_CONTENT ||
          reason === FinishReason.BLOCKLIST ||
          reason === FinishReason.SPII
        ) {
          throw new LlmError('Gemini dừng câu trả lời vì lý do an toàn.', 'blocked', false);
        } else if (reason && reason !== FinishReason.STOP) finish = 'other';
        if (chunk.usageMetadata) {
          inputTokens = chunk.usageMetadata.promptTokenCount ?? inputTokens;
          outputTokens =
            (chunk.usageMetadata.candidatesTokenCount ?? 0) +
            (chunk.usageMetadata.thoughtsTokenCount ?? 0);
        }
      }
    } catch (e) {
      throw toLlmError(e);
    }

    this.contents.push({ role: 'model', parts: modelParts });
    return { text, toolCalls, usage: { inputTokens, outputTokens }, finish };
  }
}

/** Gemini API qua SDK chính thức @google/genai (chủ đồ án duyệt 28/11/2026) */
@Injectable()
export class GeminiProvider extends LlmProvider {
  private readonly ai: GoogleGenAI | null;
  private readonly thinkingLevel: ThinkingLevel | undefined;

  constructor(config: AppConfig) {
    super();
    this.ai = config.geminiApiKey
      ? new GoogleGenAI({
          apiKey: config.geminiApiKey,
          // Không chờ thử lại lâu: hết lượt thì chuyển model dự phòng ngay, người dùng không phải đợi
          httpOptions: { retryOptions: { attempts: 2, initialDelay: 0.5, maxDelay: 2 } },
        })
      : null;
    this.thinkingLevel = THINKING_LEVELS[config.assistantThinkingLevel.toUpperCase()];
  }

  get configured(): boolean {
    return this.ai !== null;
  }

  start(options: LlmSessionOptions): LlmSession {
    if (!this.ai) throw new LlmError('Chưa có GEMINI_API_KEY.', 'not_configured', false);
    return new GeminiSession(this.ai, options, this.thinkingLevel);
  }
}
