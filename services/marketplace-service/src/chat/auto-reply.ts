import { foldText } from '../catalog/search/parse-query';
import { isOnVacation, type VacationFields } from '../shops/shop-policy';

/** Trả lời chat tự động shop tự đặt (SHP-11), lưu ở shops.auto_reply. Hàm thuần để test đủ trường hợp. */
export interface AutoReplyConfig {
  /** Lời chào khi khách nhắn lần đầu hoặc sau một thời gian dài; null = tắt */
  welcome: string | null;
  /** Ngoài giờ làm việc; null = tắt. `from`, `to` là giờ Việt Nam HH:mm, qua đêm được (22:00 → 08:00) */
  away: { text: string; from: string; to: string } | null;
  /** Câu hỏi thường gặp: khách bấm hoặc gõ đúng câu hỏi thì nhận câu trả lời */
  faqs: Array<{ question: string; answer: string }>;
}

export const EMPTY_AUTO_REPLY: AutoReplyConfig = { welcome: null, away: null, faqs: [] };

export function autoReplyOf(raw: unknown): AutoReplyConfig {
  const v = raw && typeof raw === 'object' ? (raw as Partial<AutoReplyConfig>) : {};
  return { welcome: v.welcome ?? null, away: v.away ?? null, faqs: v.faqs ?? [] };
}

export type AutoKind = 'faq' | 'away' | 'welcome';

export interface AutoContext {
  /** Câu khách vừa gửi (tin chữ); null với ảnh, thẻ sản phẩm */
  text: string | null;
  now: Date;
  /** Tin gần nhất phía shop, kể cả tin tự động; null = chưa có */
  lastShopMessageAt: Date | null;
  /** Lần gần nhất tự trả lời ngoài giờ trong cuộc trò chuyện này */
  lastAwayAt: Date | null;
}

/** Không chào lại trong vòng */
const WELCOME_GAP_MS = 24 * 3_600_000;
/** Không nhắc lại câu ngoài giờ trong vòng */
const AWAY_GAP_MS = 6 * 3_600_000;

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};

/** Giờ hiện tại (Việt Nam) có nằm trong khoảng từ `from` tới `to` không; `from` > `to` là qua đêm */
export function inHours(now: Date, from: string, to: string): boolean {
  const vn = new Date(now.getTime() + 7 * 3_600_000);
  const at = vn.getUTCHours() * 60 + vn.getUTCMinutes();
  const [a, b] = [minutes(from), minutes(to)];
  return a <= b ? at >= a && at < b : at >= a || at < b;
}

const fold = (s: string) =>
  foldText(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Câu tự trả lời cho một tin của khách; null = không trả lời. Ưu tiên: câu hỏi thường gặp, rồi tạm nghỉ / ngoài giờ,
 * rồi lời chào.
 */
export function pickAutoReply(
  config: AutoReplyConfig,
  shop: VacationFields,
  ctx: AutoContext,
): { kind: AutoKind; text: string } | null {
  if (ctx.text) {
    const asked = fold(ctx.text);
    const faq = config.faqs.find((f) => fold(f.question) === asked);
    if (faq && asked) return { kind: 'faq', text: faq.answer };
  }
  const recent = (at: Date | null, gap: number) => !!at && ctx.now.getTime() - at.getTime() < gap;
  const awayText = isOnVacation(shop, ctx.now)
    ? (shop.vacationNote ?? 'Shop đang tạm nghỉ, sẽ trả lời bạn khi mở bán lại.')
    : config.away && inHours(ctx.now, config.away.from, config.away.to)
      ? config.away.text
      : null;
  if (awayText) {
    return recent(ctx.lastAwayAt, AWAY_GAP_MS) ? null : { kind: 'away', text: awayText };
  }
  if (config.welcome && !recent(ctx.lastShopMessageAt, WELCOME_GAP_MS)) {
    return { kind: 'welcome', text: config.welcome };
  }
  return null;
}
