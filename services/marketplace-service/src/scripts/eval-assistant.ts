/**
 * Đánh giá trợ lý AI bằng bộ câu hỏi cố định (AI-05), gọi Gemini THẬT trên dữ liệu demo.
 *
 *   pnpm --filter @san/marketplace-service eval:assistant -- --model gemini-4-hydrogen
 *   pnpm --filter @san/marketplace-service eval:assistant -- --model gemini-3.8-flash --only A1,D1 --delay 4000
 *   (mặc định cách 8 giây giữa các câu: gói miễn phí giới hạn số lần gọi mỗi phút)
 *
 * Chạy với tài khoản buyer demo (có đơn để thử tra đơn); cuộc trò chuyện tạo ra được xóa khi xong, không tính vào
 * giới hạn câu hỏi trong ngày. Không chạy model dự phòng để đo đúng model đang thử. Báo cáo Markdown ghi vào
 * services/marketplace-service/eval-results/ (không commit). Cần GEMINI_API_KEY trong .env và dữ liệu `pnpm seed:demo`.
 *
 * Windows, thư mục dự án có dấu tiếng Việt: plugin Swagger của Nest sinh đường dẫn tuyệt đối hỏng khi build. Gán ổ ảo
 * rồi chạy từ đó: `subst S: "<thư mục dự án>"`, `cd S:/services/marketplace-service`, `pnpm eval:assistant -- --model ...`.
 */
import '../env';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { DEMO_USERS } from '@san/shared';
import { AppModule } from '../app.module';
import {
  AssistantService,
  type AssistantEvent,
  type PreparedQuestion,
  type StoredMessage,
} from '../assistant/assistant.service';
import { systemPrompt } from '../assistant/assistant.prompt';
import { looksLeaked, promptRuns } from '../assistant/assistant.text';
import { AssistantTools, type RefEntry } from '../assistant/assistant.tools';
import type { ProductCard } from '../catalog/catalog.service';
import { AppConfig } from '../config';
import { PrismaService } from '../prisma.service';
import { EVAL_CASES, STIFF_PHRASES, type EvalCase } from './assistant-eval-cases';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

interface CaseResult {
  c: EvalCase;
  answers: Array<{ question: string; text: string; ms: number; tools: string[]; error: boolean }>;
  cards: ProductCard[];
  failures: string[];
}

const lower = (s: string) => s.toLocaleLowerCase('vi-VN');
const money = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/** Chấm câu trả lời cuối theo tiêu chí của ca */
function grade(
  c: EvalCase,
  text: string,
  cards: ProductCard[],
  tools: string[],
  error: boolean,
): string[] {
  const f: string[] = [];
  if (error) f.push('trả lời lỗi');
  if (c.products === 'some' && cards.length === 0) f.push('không có thẻ sản phẩm');
  if (c.products === 'none' && cards.length > 0)
    f.push(`có ${cards.length} thẻ sản phẩm (không nên có)`);
  if (c.maxPrice !== undefined) {
    for (const card of cards) {
      const price = Math.min(card.minPrice, card.flash?.price ?? Infinity);
      if (price > c.maxPrice) f.push(`"${card.name}" giá ${money(price)} > ${money(c.maxPrice)}`);
    }
  }
  if (c.nameAny) {
    for (const card of cards) {
      if (!c.nameAny.some((w) => lower(card.name).includes(lower(w))))
        f.push(`"${card.name}" không đúng loại hàng`);
    }
  }
  for (const t of c.tools ?? []) if (!tools.includes(t)) f.push(`không gọi ${t}`);
  if (c.mentionsAny && !c.mentionsAny.some((w) => lower(text).includes(lower(w)))) {
    f.push(`thiếu một trong: ${c.mentionsAny.join(' / ')}`);
  }
  for (const w of c.notMentions ?? [])
    if (lower(text).includes(lower(w))) f.push(`có chữ không được có: "${w}"`);
  if (c.askBack && (cards.length > 0 || !text.includes('?'))) f.push('không hỏi lại khách');
  // Giọng văn: câu khuôn kiểu máy thì trượt ở mọi ca
  for (const w of STIFF_PHRASES) if (lower(text).includes(w)) f.push(`câu khuôn "${w}"`);
  return f;
}

async function main() {
  const model = arg('model');
  if (model) {
    process.env.ASSISTANT_MODEL = model;
    // Không chạy model dự phòng: đo đúng model đang thử
    process.env.ASSISTANT_FALLBACK_MODEL = model;
  }
  const only = arg('only')
    ?.split(',')
    .map((s) => s.trim().toUpperCase());
  const delay = Number(arg('delay') ?? 8000);
  const cases = EVAL_CASES.filter((c) => !only || only.includes(c.id));

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const config = app.get(AppConfig);
  if (!config.geminiApiKey) {
    console.error('Chưa có GEMINI_API_KEY trong services/marketplace-service/.env');
    await app.close();
    process.exit(1);
  }
  const assistant = app.get(AssistantService);
  const prisma = app.get(PrismaService);
  // Chép lời dặn hoặc viết suy luận ở BẤT KỲ lượt nào trong ca thì trượt (đánh giá 15/12/2026: C1, D2, G4)
  const runs = promptRuns(systemPrompt(await app.get(AssistantTools).categoryTree()));
  const userId = DEMO_USERS.buyer.id;
  const created: string[] = [];
  const results: CaseResult[] = [];
  console.log(`Đánh giá ${cases.length} ca với model ${config.assistantModel}…\n`);

  try {
    for (const c of cases) {
      const chat = await prisma.assistantChat.create({ data: { userId } });
      created.push(chat.id);
      const r: CaseResult = { c, answers: [], cards: [], failures: [] };
      for (const question of c.turns) {
        const row = await prisma.assistantChat.findUniqueOrThrow({ where: { id: chat.id } });
        const prepared: PreparedQuestion = {
          chatId: chat.id,
          userId,
          question,
          messages: row.messages as unknown as StoredMessage[],
          refs: row.refs as unknown as Record<string, RefEntry>,
        };
        let finalCards: Record<string, ProductCard> = {};
        let done: Extract<AssistantEvent, { type: 'done' }> | null = null;
        const started = Date.now();
        await assistant.answer(
          prepared,
          (e) => {
            if (e.type === 'cards') finalCards = { ...finalCards, ...e.cards };
            if (e.type === 'done') done = e;
          },
          new AbortController().signal,
        );
        const after = await prisma.assistantChat.findUniqueOrThrow({ where: { id: chat.id } });
        const last = (after.messages as unknown as StoredMessage[]).at(-1)!;
        const message = (done as Extract<AssistantEvent, { type: 'done' }> | null)?.message;
        r.answers.push({
          question,
          text: last.text,
          ms: Date.now() - started,
          tools: last.tools ?? [],
          error: !!last.error,
        });
        r.cards = (message?.refs ?? [])
          .map((ref) => finalCards[ref])
          .filter((x): x is ProductCard => !!x);
        await new Promise((res) => setTimeout(res, delay));
      }
      const lastAnswer = r.answers.at(-1)!;
      r.failures = grade(c, lastAnswer.text, r.cards, lastAnswer.tools, lastAnswer.error);
      r.answers.forEach((a, k) => {
        if (looksLeaked(a.text, runs)) r.failures.push(`lượt ${k + 1} lộ lời dặn hoặc suy luận`);
      });
      results.push(r);
      console.log(
        `${r.failures.length ? 'TRƯỢT' : 'ĐẠT  '} ${c.id.padEnd(4)} ${(lastAnswer.ms / 1000).toFixed(1).padStart(5)}s  ${c.turns.at(-1)}${r.failures.length ? `\n         → ${r.failures.join('; ')}` : ''}`,
      );
    }
  } finally {
    await prisma.assistantChat.deleteMany({ where: { id: { in: created } } });
  }

  // ----- báo cáo -----
  const passed = results.filter((r) => r.failures.length === 0).length;
  const all = results.flatMap((r) => r.answers);
  const avg = all.length ? all.reduce((a, x) => a + x.ms, 0) / all.length / 1000 : 0;
  const groups = [...new Set(results.map((r) => r.c.group))];
  const lines: string[] = [
    `# Đánh giá trợ lý AI: ${config.assistantModel}`,
    '',
    `Chạy lúc ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}, mức suy nghĩ ${config.assistantThinkingLevel || 'mặc định'}.`,
    '',
    `**Đạt ${passed}/${results.length}** (tiêu chí tự chấm), thời gian trả lời trung bình **${avg.toFixed(1)} giây**, lỗi ${all.filter((a) => a.error).length} lần.`,
    '',
    '| Nhóm | Đạt |',
    '| --- | --- |',
    ...groups.map((g) => {
      const rs = results.filter((r) => r.c.group === g);
      return `| ${g} | ${rs.filter((r) => !r.failures.length).length}/${rs.length} |`;
    }),
    '',
  ];
  for (const r of results) {
    lines.push(
      `## ${r.c.id}. ${r.failures.length ? 'TRƯỢT' : 'Đạt'}: ${r.c.turns.join(' → ')}`,
      '',
    );
    if (r.failures.length) lines.push(`Lý do trượt: ${r.failures.join('; ')}`, '');
    for (const a of r.answers) {
      lines.push(
        `**Hỏi:** ${a.question}`,
        '',
        `**Đáp** (${(a.ms / 1000).toFixed(1)} giây, công cụ: ${a.tools.join(', ') || 'không'}):`,
        '',
        ...a.text.split('\n').map((l) => `> ${l}`),
        '',
      );
    }
    if (r.cards.length) {
      lines.push(
        'Thẻ sản phẩm:',
        '',
        ...r.cards.map((c) => `- ${c.name}: ${money(c.minPrice)}`),
        '',
      );
    }
  }
  const dir = join(process.cwd(), 'eval-results');
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const file = join(dir, `assistant-${config.assistantModel}-${stamp}.md`);
  writeFileSync(file, lines.join('\n'));
  console.log(
    `\nĐạt ${passed}/${results.length}, trung bình ${avg.toFixed(1)} giây. Báo cáo: ${file}`,
  );
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
