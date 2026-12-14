import { Injectable, Logger } from '@nestjs/common';
import { AppError, SettingsService, type AuthUser } from '@san/nest-common';
import type { Prisma } from '../../generated/prisma';
import type { ProductCard } from '../catalog/catalog.service';
import { CatalogService } from '../catalog/catalog.service';
import { AppConfig } from '../config';
import { PrismaService } from '../prisma.service';
import { SiteService } from '../site/site.service';
import { MarketSetting } from '../settings';
import { refsNote, systemPrompt } from './assistant.prompt';
import {
  asksAboutOrders,
  clip,
  finalizeAnswer,
  looksLeaked,
  looksUngrounded,
  promptRuns,
  stripLeak,
  vnDayStart,
} from './assistant.text';
import {
  AssistantTools,
  RefBook,
  TOOL_STATUS,
  toolDeclarations,
  type RefEntry,
  type ToolContext,
} from './assistant.tools';
import {
  LlmError,
  LlmProvider,
  type LlmHistoryTurn,
  type LlmToolResult,
  type LlmUsage,
} from './llm/llm.types';

/** Một lượt đã lưu trong assistant_chats.messages */
export interface StoredMessage {
  role: 'user' | 'assistant';
  text: string;
  /** ISO, giờ UTC */
  at: string;
  /** Câu trả lời: mã ngắn đã nhắc, câu gợi ý, đánh giá của người hỏi */
  refs?: string[];
  suggestions?: string[];
  feedback?: 'up' | 'down';
  /** Câu trả lời lỗi (không tính vào giới hạn câu hỏi trong ngày) */
  error?: boolean;
  /** Theo dõi chất lượng: model đã trả lời, công cụ đã gọi, thời gian xử lý (ms) */
  model?: string;
  tools?: string[];
  ms?: number;
}

export interface AssistantMessageView {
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

export interface AssistantChatView {
  id: string;
  messages: AssistantMessageView[];
  /** Thẻ sản phẩm còn đang bán theo mã ngắn (giá, ảnh lấy mới từ database); thiếu mã = không còn bán */
  cards: Record<string, ProductCard>;
  orders: Record<string, AssistantOrderRef>;
  /** Câu hỏi đã gửi trong cuộc này / tối đa */
  questionCount: number;
  maxQuestions: number;
  createdAt: Date;
}

export interface AssistantStatus {
  enabled: boolean;
  configured: boolean;
  questionsLeftToday: number;
  dailyLimit: number;
  maxQuestionChars: number;
}

/** Sự kiện trả dần cho web (mỗi dòng một JSON) */
export type AssistantEvent =
  | { type: 'status'; text: string }
  | { type: 'text'; delta: string }
  | { type: 'reset' }
  | { type: 'cards'; cards: Record<string, ProductCard> }
  | { type: 'orders'; orders: Record<string, AssistantOrderRef> }
  | { type: 'done'; message: AssistantMessageView; questionsLeftToday: number }
  | { type: 'error'; code: string; message: string };

/** Đã kiểm xong (giới hạn, quyền, khóa) và sẵn sàng trả lời */
export interface PreparedQuestion {
  chatId: string;
  userId: string;
  question: string;
  messages: StoredMessage[];
  refs: Record<string, RefEntry>;
  /** Sản phẩm khách đang xem (trang sản phẩm), để hiểu "máy này" */
  productId?: string;
}

/** Số vòng gọi công cụ tối đa cho một câu hỏi */
const MAX_TOOL_ROUNDS = 6;
/** Số lượt cũ gửi lại cho mô hình (đủ nhớ ngữ cảnh, không làm câu hỏi dài và chậm) */
const HISTORY_TURNS = 16;
const FAILED_ANSWER =
  'Xin lỗi, trợ lý đang bận nên chưa trả lời được. Bạn thử lại sau ít phút nhé.';
const EMPTY_ANSWER = 'Xin lỗi, mình chưa trả lời được câu này. Bạn thử hỏi lại cụ thể hơn nhé.';
const BLOCKED_ANSWER =
  'Xin lỗi, mình không trả lời được câu này. Bạn hỏi câu khác về sản phẩm trên sàn nhé.';
const STOP_TOOLS_NOTE = 'Đã đủ dữ liệu. Không gọi thêm công cụ, hãy trả lời khách ngay.';
/** Chờ bao lâu trước khi thử lại model vừa báo hết lượt trong phút (429) */
const RATE_LIMIT_WAIT_MS = 1500;
/** Ghi chú gắn sau câu hỏi khi khách đang ở trang sản phẩm (không lưu vào lịch sử, khách không thấy) */
const viewingNote = (ref: string, name: string) =>
  `\n\n(Ghi chú hệ thống, khách không thấy: khách đang xem trang sản phẩm [[${ref}]] = ${name}. "Máy này", "sản phẩm này", "cái này" là nói về sản phẩm đó; cần thông số, phân loại, đánh giá thì gọi get_product với mã ${ref}, so giá các shop thì gọi get_offers. Câu hỏi không liên quan tới sản phẩm đó thì bỏ qua ghi chú này.)`;
/** Nhắc khi mô hình gợi ý sản phẩm / nhắc đơn mà chưa tra dữ liệu (khách không thấy câu này) */
const GROUNDING_NOTE =
  '[Nhắc từ hệ thống, khách không thấy] Câu trả lời vừa rồi nhắc sản phẩm hoặc đơn hàng nhưng chưa tra bằng công cụ, nên có thể không có trên sàn. Hãy gọi công cụ phù hợp (search_products, get_product, get_my_orders…) rồi viết lại câu trả lời từ đầu, chỉ dùng sản phẩm và mã ngắn mà công cụ trả về.';
/** Nhắc khi câu trả lời lẫn suy luận nội bộ hoặc chép lại lời dặn (khách không thấy câu này) */
const LEAK_NOTE =
  '[Nhắc từ hệ thống, khách không thấy] Câu trả lời vừa rồi lẫn ghi chú nội bộ: chép lại lời dặn hoặc viết ra cách bạn suy nghĩ. Viết lại câu trả lời từ đầu, chỉ gồm lời nói trực tiếp với khách, không nhắc tới lời dặn, quy tắc hay công cụ.';

const asMessages = (v: Prisma.JsonValue): StoredMessage[] =>
  Array.isArray(v) ? (v as unknown as StoredMessage[]) : [];
const asRefs = (v: Prisma.JsonValue): Record<string, RefEntry> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as unknown as Record<string, RefEntry>) : {};

/**
 * Trợ lý AI tư vấn mua hàng (AI-01..05, docs/phan-tich/17-quyet-dinh-tro-ly-ai.md): giữ cuộc trò chuyện,
 * giới hạn lượt, chạy vòng "mô hình gọi công cụ → trả kết quả" và trả chữ dần cho web.
 */
@Injectable()
export class AssistantService {
  private readonly logger = new Logger('Trợ lý AI');

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly config: AppConfig,
    private readonly llm: LlmProvider,
    private readonly tools: AssistantTools,
    private readonly catalog: CatalogService,
    private readonly site: SiteService,
  ) {}

  // ----- trạng thái, cuộc trò chuyện -----

  async status(user: AuthUser | null): Promise<AssistantStatus> {
    const [enabled, dailyLimit, maxQuestionChars] = await Promise.all([
      this.settings.get(MarketSetting.assistantEnabled),
      this.settings.get(MarketSetting.assistantDailyLimit),
      this.settings.get(MarketSetting.assistantQuestionMaxChars),
    ]);
    const used = user ? await this.questionsToday(user.id) : 0;
    return {
      enabled: enabled === 1,
      configured: this.llm.configured,
      questionsLeftToday: Math.max(0, dailyLimit - used),
      dailyLimit,
      maxQuestionChars,
    };
  }

  /** Cuộc gần nhất của người dùng (để mở lại khung chat), không có thì null */
  async current(user: AuthUser): Promise<AssistantChatView | null> {
    const chat = await this.prisma.assistantChat.findFirst({
      where: { userId: user.id },
      orderBy: { updatedAt: 'desc' },
    });
    return chat ? this.view(chat) : null;
  }

  async create(user: AuthUser): Promise<AssistantChatView> {
    await this.ensureEnabled();
    const chat = await this.prisma.assistantChat.create({ data: { userId: user.id } });
    return this.view(chat);
  }

  async feedback(
    user: AuthUser,
    chatId: string,
    index: number,
    value: 'up' | 'down' | null,
  ): Promise<AssistantMessageView> {
    return this.prisma.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM assistant_chats WHERE id = ${chatId}::uuid AND user_id = ${user.id}::uuid FOR UPDATE`;
      if (!row) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy cuộc trò chuyện.');
      const chat = await tx.assistantChat.findUniqueOrThrow({ where: { id: chatId } });
      const messages = asMessages(chat.messages);
      const m = messages[index];
      if (!m || m.role !== 'assistant' || m.error) {
        throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy câu trả lời này.');
      }
      if (value) m.feedback = value;
      else delete m.feedback;
      await tx.assistantChat.update({
        where: { id: chatId },
        data: { messages: messages as unknown as Prisma.InputJsonValue },
      });
      return this.messageView(m, index);
    });
  }

  // ----- hỏi đáp -----

  /**
   * Kiểm trước khi trả lời (lỗi ở đây trả mã HTTP bình thường): trợ lý bật và đã cấu hình, độ dài câu hỏi,
   * đúng chủ cuộc trò chuyện, giới hạn trong cuộc và trong ngày, không có câu trước đang trả lời.
   */
  async prepare(
    user: AuthUser,
    chatId: string,
    rawText: string,
    productId?: string,
  ): Promise<PreparedQuestion> {
    await this.ensureEnabled();
    const question = rawText.replace(/\s+/g, ' ').trim();
    const [maxChars, maxQuestions, dailyLimit] = await Promise.all([
      this.settings.get(MarketSetting.assistantQuestionMaxChars),
      this.settings.get(MarketSetting.assistantChatMaxQuestions),
      this.settings.get(MarketSetting.assistantDailyLimit),
    ]);
    if (!question) throw new AppError(400, 'VALIDATION_FAILED', 'Bạn chưa nhập câu hỏi.');
    if (question.length > maxChars) {
      throw new AppError(400, 'QUESTION_TOO_LONG', `Câu hỏi dài tối đa ${maxChars} ký tự.`);
    }

    const chat = await this.prisma.assistantChat.findFirst({
      where: { id: chatId, userId: user.id },
    });
    if (!chat) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy cuộc trò chuyện.');
    if (chat.messageCount >= maxQuestions) {
      throw new AppError(
        409,
        'CHAT_FULL',
        `Cuộc trò chuyện đã đủ ${maxQuestions} câu hỏi. Bạn mở cuộc trò chuyện mới để hỏi tiếp nhé.`,
      );
    }
    if ((await this.questionsToday(user.id)) >= dailyLimit) {
      throw new AppError(
        429,
        'DAILY_LIMIT',
        `Hôm nay bạn đã hỏi đủ ${dailyLimit} câu. Trợ lý sẽ trả lời tiếp vào ngày mai.`,
      );
    }

    // Khóa cuộc trò chuyện trong lúc trả lời (khóa tự hết hạn nếu tiến trình chết giữa chừng)
    const now = new Date();
    const lock = await this.prisma.assistantChat.updateMany({
      where: { id: chatId, userId: user.id, OR: [{ busyUntil: null }, { busyUntil: { lt: now } }] },
      data: {
        busyUntil: new Date(now.getTime() + (this.config.assistantTimeoutSeconds + 15) * 1000),
      },
    });
    if (lock.count === 0) {
      throw new AppError(409, 'ASSISTANT_BUSY', 'Trợ lý đang trả lời câu trước, bạn chờ chút nhé.');
    }
    return {
      chatId,
      userId: user.id,
      question,
      messages: asMessages(chat.messages),
      refs: asRefs(chat.refs),
      productId,
    };
  }

  /**
   * Trả lời một câu hỏi đã kiểm, đẩy dần sự kiện qua `emit`. Model chính lỗi (hết lượt, quá tải…) thì chạy
   * lại cả lượt bằng model dự phòng; vẫn lỗi thì lưu câu trả lời lỗi (không tính lượt) và báo bận.
   */
  async answer(
    p: PreparedQuestion,
    emit: (e: AssistantEvent) => void,
    signal: AbortSignal,
  ): Promise<void> {
    const started = Date.now();
    const refs = new RefBook(p.refs);
    const history = this.history(p.messages, refs);
    const tree = await this.tools.categoryTree();
    const { brand, assistant } = await this.site.get();
    const system = systemPrompt(tree, new Date(), brand.name, assistant.name);
    const declarations = toolDeclarations(
      tree.flatMap((c) => [c.slug, ...c.children.map((x) => x.slug)]),
    );
    // Model chính rồi lần lượt các model dự phòng (AI-04)
    const models = [
      ...new Set(
        [this.config.assistantModel, ...this.config.assistantFallbackModels].filter(Boolean),
      ),
    ];
    const timeout = AbortSignal.any([
      signal,
      AbortSignal.timeout(this.config.assistantTimeoutSeconds * 1000),
    ]);

    // Khách đang xem trang sản phẩm: gắn mã ngắn cho sản phẩm đó để hiểu "máy này" (AI-01)
    const viewing = p.productId ? (await this.catalog.activeCards([p.productId]))[0] : undefined;
    const viewingRef = viewing ? refs.product(viewing.id, viewing.name) : null;
    const llmQuestion = viewing
      ? `${p.question}${viewingNote(viewingRef!, viewing.name)}`
      : p.question;

    let answer: StoredMessage | null = null;
    let usage: LlmUsage = { inputTokens: 0, outputTokens: 0 };
    /** Đã chờ rồi thử lại model hiện tại sau lỗi hết lượt (429) chưa */
    let waitedOnRateLimit = false;
    for (let i = 0; i < models.length && !answer;) {
      const model = models[i]!;
      const ctx: ToolContext = { userId: p.userId, refs, cards: new Map() };
      if (viewing) ctx.cards.set(viewingRef!, viewing);
      let streamed = false;
      try {
        const result = await this.runTurn(
          model,
          system,
          history,
          declarations,
          llmQuestion,
          asksAboutOrders(p.question),
          ctx,
          (e) => {
            if (e.type === 'text') streamed = true;
            emit(e);
          },
          timeout,
        );
        usage = result.usage;
        const done = finalizeAnswer(result.text, new Set(Object.keys(refs.entries)));
        answer = {
          role: 'assistant',
          text: done.text || EMPTY_ANSWER,
          at: new Date().toISOString(),
          ...(done.refs.length && { refs: done.refs }),
          ...(done.suggestions.length && { suggestions: done.suggestions }),
          ...(!done.text && { error: true }),
          model,
          tools: result.tools,
          ms: Date.now() - started,
        };
      } catch (e) {
        const err = e instanceof LlmError ? e : null;
        if (!err) throw e;
        // Hết lượt trong phút (429): chờ chút rồi thử lại đúng model này một lần trước khi đổi model
        if (err.kind === 'rate_limit' && !waitedOnRateLimit && !timeout.aborted) {
          this.logger.warn(
            `Model ${model} hết lượt (429) → chờ ${RATE_LIMIT_WAIT_MS}ms rồi thử lại`,
          );
          waitedOnRateLimit = true;
          if (streamed) emit({ type: 'reset' });
          await new Promise((r) => setTimeout(r, RATE_LIMIT_WAIT_MS));
          continue;
        }
        const canRetry = err.retryable && i < models.length - 1 && !timeout.aborted;
        this.logger.warn(
          `Model ${model} lỗi (${err.kind}): ${err.message}${canRetry ? ` → thử ${models[i + 1]}` : ''}`,
        );
        if (canRetry) {
          if (streamed) emit({ type: 'reset' });
          i++;
          waitedOnRateLimit = false;
          continue;
        }
        answer = {
          role: 'assistant',
          text: err.kind === 'blocked' ? BLOCKED_ANSWER : FAILED_ANSWER,
          at: new Date().toISOString(),
          error: true,
          model,
          ms: Date.now() - started,
        };
      }
    }

    const question: StoredMessage = {
      role: 'user',
      text: p.question,
      at: new Date(started).toISOString(),
    };
    const messages = [...p.messages, question, answer!];
    await this.prisma.assistantChat.update({
      where: { id: p.chatId },
      data: {
        messages: messages as unknown as Prisma.InputJsonValue,
        refs: refs.entries as unknown as Prisma.InputJsonValue,
        messageCount: { increment: answer!.error ? 0 : 1 },
        tokenCount: { increment: usage.inputTokens + usage.outputTokens },
        busyUntil: null,
      },
    });
    this.logger.log(
      `chat ${p.chatId}: ${answer!.error ? 'LỖI' : 'xong'} model=${answer!.model} ${answer!.ms}ms công cụ=[${(answer!.tools ?? []).join(',')}] token=${usage.inputTokens}/${usage.outputTokens}`,
    );

    const [cards, orders] = await Promise.all([
      this.cardsFor(answer!.refs ?? [], refs),
      this.ordersFor(answer!.refs ?? [], refs),
    ]);
    if (Object.keys(cards).length) emit({ type: 'cards', cards });
    if (Object.keys(orders).length) emit({ type: 'orders', orders });
    const status = await this.status({ id: p.userId } as AuthUser);
    emit({
      type: 'done',
      message: this.messageView(answer!, messages.length - 1),
      questionsLeftToday: status.questionsLeftToday,
    });
  }

  /** Gỡ khóa khi trả lời bị gián đoạn trước lúc lưu (lỗi bất ngờ) */
  async release(chatId: string): Promise<void> {
    await this.prisma.assistantChat.updateMany({
      where: { id: chatId },
      data: { busyUntil: null },
    });
  }

  /** Một lượt với một model: gọi mô hình, chạy công cụ mô hình xin, lặp tới khi viết xong */
  private async runTurn(
    model: string,
    system: string,
    history: LlmHistoryTurn[],
    declarations: ReturnType<typeof toolDeclarations>,
    question: string,
    /** Câu hỏi về đơn của khách: chưa gọi get_my_orders thì bắt tra lại (AI-03) */
    aboutOrders: boolean,
    ctx: ToolContext,
    emit: (e: AssistantEvent) => void,
    signal: AbortSignal,
  ): Promise<{ text: string; usage: LlmUsage; tools: string[] }> {
    const session = this.llm.start({ model, system, history, tools: declarations });
    const usage: LlmUsage = { inputTokens: 0, outputTokens: 0 };
    const used: string[] = [];
    const runs = promptRuns(system);
    let text = '';
    let nudged = false;
    let leakNudged = false;
    let input: { text: string } | { toolResults: LlmToolResult[] } = { text: question };
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const step = await session.step(
        input,
        (delta) => {
          text += delta;
          emit({ type: 'text', delta });
        },
        signal,
      );
      usage.inputTokens += step.usage.inputTokens;
      usage.outputTokens += step.usage.outputTokens;
      if (step.finish === 'max_tokens') text += '…';
      if (step.toolCalls.length === 0) {
        // Gợi ý hàng mà chưa tra sàn, hoặc nhắc mã không có thật: xóa chữ đã hiện, bắt tra lại (một lần)
        const ungrounded =
          looksUngrounded(text, used, new Set(Object.keys(ctx.refs.entries))) ||
          (aboutOrders && !used.includes('get_my_orders'));
        if (!nudged && ungrounded) {
          nudged = true;
          this.logger.warn(`Câu trả lời chưa tra dữ liệu (model ${model}), bắt tra lại`);
          emit({ type: 'reset' });
          text = '';
          input = { text: GROUNDING_NOTE };
          continue;
        }
        // Lộ lời dặn hoặc suy luận: bắt viết lại một lần; vẫn lộ thì bỏ các câu lộ trước khi lưu
        if (looksLeaked(text, runs)) {
          emit({ type: 'reset' });
          if (!leakNudged) {
            leakNudged = true;
            this.logger.warn(`Câu trả lời lộ lời dặn hoặc suy luận (model ${model}), bắt viết lại`);
            text = '';
            input = { text: LEAK_NOTE };
            continue;
          }
          this.logger.warn(`Viết lại vẫn lộ (model ${model}), bỏ các câu lộ`);
          text = stripLeak(text, runs) || EMPTY_ANSWER;
          emit({ type: 'text', delta: text });
        }
        break;
      }

      for (const name of new Set(step.toolCalls.map((c) => c.name))) {
        emit({ type: 'status', text: TOOL_STATUS[name] ?? 'Đang xử lý…' });
      }
      const before = new Set(ctx.cards.keys());
      const results = await Promise.all(
        step.toolCalls.map(async (call) => {
          used.push(call.name);
          return { id: call.id, name: call.name, result: await this.tools.run(call, ctx) };
        }),
      );
      // Gửi trước thẻ của sản phẩm vừa lấy, để mã [[P…]] hiện thành thẻ ngay khi mô hình viết tới
      const fresh = [...ctx.cards].filter(([ref]) => !before.has(ref));
      if (fresh.length) emit({ type: 'cards', cards: Object.fromEntries(fresh) });
      // Sắp hết số vòng: nhắc mô hình dừng gọi công cụ, trả lời bằng dữ liệu đã có
      if (round === MAX_TOOL_ROUNDS - 2) {
        const last = results[results.length - 1]!;
        last.result = { ...last.result, systemNote: STOP_TOOLS_NOTE };
      }
      input = { toolResults: results };
    }
    return { text, usage, tools: used };
  }

  // ----- quản trị (AI-05) -----

  /** Thống kê 7 ngày cho admin: số câu hỏi, tỉ lệ hữu ích, câu trả lời bị chê gần đây */
  async stats(): Promise<{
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
  }> {
    const since = new Date(Date.now() - 7 * 86_400_000);
    const todayStart = vnDayStart();
    const chats = await this.prisma.assistantChat.findMany({
      where: { updatedAt: { gte: since } },
      select: { id: true, userId: true, messages: true },
    });
    let q7 = 0;
    let qToday = 0;
    let up = 0;
    let down = 0;
    let errors = 0;
    let msSum = 0;
    let msCount = 0;
    const users7 = new Set<string>();
    const usersToday = new Set<string>();
    const bad: Array<{
      chatId: string;
      question: string;
      answer: string;
      at: string;
      model: string | null;
    }> = [];
    for (const c of chats) {
      const ms = asMessages(c.messages);
      ms.forEach((m, i) => {
        const at = new Date(m.at);
        if (at < since) return;
        if (m.role === 'user') {
          q7++;
          users7.add(c.userId);
          if (at >= todayStart) {
            qToday++;
            usersToday.add(c.userId);
          }
          return;
        }
        if (m.error) errors++;
        if (m.ms && !m.error) {
          msSum += m.ms;
          msCount++;
        }
        if (m.feedback === 'up') up++;
        if (m.feedback === 'down') {
          down++;
          bad.push({
            chatId: c.id,
            question: ms[i - 1]?.text ?? '',
            answer: clip(m.text, 400),
            at: m.at,
            model: m.model ?? null,
          });
        }
      });
    }
    bad.sort((a, b) => b.at.localeCompare(a.at));
    return {
      today: { questions: qToday, users: usersToday.size },
      last7Days: {
        questions: q7,
        users: users7.size,
        helpful: up,
        notHelpful: down,
        errors,
        avgMs: msCount ? Math.round(msSum / msCount) : null,
      },
      recentNotHelpful: bad.slice(0, 20),
    };
  }

  // ----- phụ trợ -----

  private async ensureEnabled(): Promise<void> {
    if ((await this.settings.get(MarketSetting.assistantEnabled)) !== 1) {
      throw new AppError(503, 'ASSISTANT_DISABLED', 'Trợ lý đang tạm tắt.');
    }
    if (!this.llm.configured) {
      throw new AppError(
        503,
        'ASSISTANT_NOT_CONFIGURED',
        'Trợ lý AI chưa được cấu hình trên máy chủ.',
      );
    }
  }

  /** Câu hỏi đã được trả lời trong ngày (giờ Việt Nam), cộng mọi cuộc trò chuyện; câu bị lỗi không tính */
  private async questionsToday(userId: string): Promise<number> {
    const start = vnDayStart();
    const chats = await this.prisma.assistantChat.findMany({
      where: { userId, updatedAt: { gte: start } },
      select: { messages: true },
    });
    let n = 0;
    for (const c of chats) {
      const ms = asMessages(c.messages);
      ms.forEach((m, i) => {
        if (m.role === 'user' && new Date(m.at) >= start && !ms[i + 1]?.error) n++;
      });
    }
    return n;
  }

  /** Lịch sử gửi lại cho mô hình: bỏ lượt lỗi, kèm ghi chú mã ngắn đã nhắc để hiểu "máy thứ hai" */
  private history(messages: StoredMessage[], refs: RefBook): LlmHistoryTurn[] {
    const pairs: LlmHistoryTurn[] = [];
    for (let i = 0; i + 1 < messages.length; i += 2) {
      const q = messages[i]!;
      const a = messages[i + 1]!;
      if (q.role !== 'user' || a.role !== 'assistant' || a.error) continue;
      const notes = (a.refs ?? []).flatMap((r) => {
        const e = refs.get(r);
        if (!e) return [];
        return [e.type === 'product' ? `[[${r}]] = ${e.name}` : `[[${r}]] = đơn ${e.code}`];
      });
      const tail = a.suggestions?.length ? `\n[[goi-y: ${a.suggestions.join(' | ')}]]` : '';
      pairs.push(
        { role: 'user', text: q.text },
        { role: 'model', text: a.text + tail + refsNote(notes) },
      );
    }
    return pairs.slice(-HISTORY_TURNS);
  }

  private async cardsFor(used: string[], refs: RefBook): Promise<Record<string, ProductCard>> {
    const productRefs = used.filter((r) => refs.get(r)?.type === 'product');
    const ids = productRefs.map((r) => (refs.get(r) as { id: string }).id);
    const cards = await this.catalog.activeCards([...new Set(ids)]);
    const byId = new Map(cards.map((c) => [c.id, c]));
    return Object.fromEntries(
      productRefs.flatMap((r) => {
        const card = byId.get((refs.get(r) as { id: string }).id);
        return card ? [[r, card]] : [];
      }),
    );
  }

  private async ordersFor(
    used: string[],
    refs: RefBook,
  ): Promise<Record<string, AssistantOrderRef>> {
    return Object.fromEntries(
      used.flatMap((r) => {
        const e = refs.get(r);
        return e?.type === 'order' ? [[r, { id: e.id, code: e.code }]] : [];
      }),
    );
  }

  private messageView(m: StoredMessage, index: number): AssistantMessageView {
    return {
      index,
      role: m.role,
      text: m.text,
      at: m.at,
      refs: m.refs ?? [],
      suggestions: m.suggestions ?? [],
      feedback: m.feedback ?? null,
      error: m.error ?? false,
    };
  }

  private async view(chat: {
    id: string;
    messages: Prisma.JsonValue;
    refs: Prisma.JsonValue;
    messageCount: number;
    createdAt: Date;
  }): Promise<AssistantChatView> {
    const messages = asMessages(chat.messages);
    const refs = new RefBook(asRefs(chat.refs));
    const used = [...new Set(messages.flatMap((m) => m.refs ?? []))];
    const [cards, orders, maxQuestions] = await Promise.all([
      this.cardsFor(used, refs),
      this.ordersFor(used, refs),
      this.settings.get(MarketSetting.assistantChatMaxQuestions),
    ]);
    return {
      id: chat.id,
      messages: messages.map((m, i) => this.messageView(m, i)),
      cards,
      orders,
      questionCount: chat.messageCount,
      maxQuestions,
      createdAt: chat.createdAt,
    };
  }
}
