/**
 * Xử lý chữ của trợ lý (AI-01). Trợ lý nhắc sản phẩm bằng mã ngắn [[P1]], đơn bằng [[D1]], và kết thúc bằng
 * khối câu gợi ý [[goi-y: câu 1 | câu 2]]. Web thay mã bằng thẻ sản phẩm lấy giá từ database, nên mô hình
 * không thể "bịa" ra sản phẩm hay giá.
 */

/** Mã ngắn: P = sản phẩm, D = đơn hàng */
export const REF_PATTERN = /\[\[([PD]\d{1,4})\]\]/g;
const SUGGESTION_PATTERN = /\[\[\s*g[oợ]i[\s-]?[yý]\s*:([^\]]*)\]\]/gi;

export const MAX_SUGGESTIONS = 3;
const MAX_SUGGESTION_CHARS = 60;

/** Mã ngắn xuất hiện trong câu trả lời, theo thứ tự, không trùng */
export function refsIn(text: string): string[] {
  return [...new Set([...text.matchAll(REF_PATTERN)].map((m) => m[1]!))];
}

/**
 * Tách khối câu gợi ý ra khỏi câu trả lời; bỏ mã ngắn không có trong `validRefs` (mô hình nhắc sản phẩm chưa
 * từng lấy từ công cụ); dọn khoảng trắng thừa.
 */
export function finalizeAnswer(
  raw: string,
  validRefs: ReadonlySet<string>,
): { text: string; refs: string[]; suggestions: string[] } {
  const suggestions: string[] = [];
  let text = raw.replace(SUGGESTION_PATTERN, (_, list: string) => {
    for (const s of list.split('|')) {
      const clean = s
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^["“]|["”]$/g, '');
      if (clean && clean.length <= MAX_SUGGESTION_CHARS && !suggestions.includes(clean)) {
        suggestions.push(clean);
      }
    }
    return '';
  });
  text = text.replace(REF_PATTERN, (whole, ref: string) => (validRefs.has(ref) ? whole : ''));
  text = text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text, refs: refsIn(text), suggestions: suggestions.slice(0, MAX_SUGGESTIONS) };
}

/** Dòng danh sách ("1. " hoặc "- ") mở đầu bằng tên in đậm: dấu hiệu đang liệt kê sản phẩm */
const LISTED_PRODUCT = /^\s*(?:\d+[.)]|[-*•])\s+\*\*[^*\n]+\*\*/m;

/**
 * Câu trả lời "chưa có căn cứ": nhắc mã ngắn không có thật, hoặc lượt này chưa gọi công cụ nào mà đã liệt kê
 * sản phẩm (dòng danh sách có tên in đậm). Gặp thì bắt mô hình tra lại (đánh giá 28/11/2026: model nhỏ hay tự
 * gợi ý máy theo hiểu biết riêng, có thể không bán trên sàn).
 */
export function looksUngrounded(
  text: string,
  toolsUsed: readonly string[],
  knownRefs: ReadonlySet<string>,
): boolean {
  if (refsIn(text).some((r) => !knownRefs.has(r))) return true;
  if (toolsUsed.length > 0) return false;
  return LISTED_PRODUCT.test(text);
}

/** Từ "đơn" theo nghĩa đơn hàng (bỏ "đơn giản", "đơn vị", "đơn lẻ"…), và các câu hỏi chuyện giao hàng */
const ORDER_WORDS =
  /(^|[^\p{L}])đơn(?!\s*(giản|vị|lẻ|sắc|thuần|điệu|độc|côi))|giao (chậm|lâu|trễ|chưa)|chưa (nhận|giao|thấy hàng)|vận đơn|bao giờ (tới|đến|giao)|shipper/iu;

/**
 * Khách hỏi hoặc than phiền về đơn của mình ("đơn mình giao chậm quá"): lượt đó phải tra đơn bằng get_my_orders
 * rồi trả lời theo trạng thái thật, không trả lời chung chung (đánh giá 28/11/2026, ca I5).
 */
export function asksAboutOrders(question: string): boolean {
  return ORDER_WORDS.test(question);
}

/** Các dòng "- Tên: giá trị" sau dòng "Thông số nổi bật" trong mô tả sản phẩm (như trang sản phẩm) */
export function parseSpecs(description: string): Array<{ label: string; value: string }> {
  const at = description.indexOf('Thông số nổi bật');
  if (at < 0) return [];
  return description
    .slice(at)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- ') && l.includes(':'))
    .map((l) => {
      const [label, ...rest] = l.slice(2).split(':');
      return { label: label!.trim(), value: rest.join(':').trim() };
    })
    .filter((s) => s.label && s.value);
}

/** Mô tả bỏ phần thông số (đã gửi riêng), rút gọn để tiết kiệm token */
export function descriptionExcerpt(description: string, max = 700): string {
  const at = description.indexOf('Thông số nổi bật');
  const body = (at < 0 ? description : description.slice(0, at)).replace(/\s+/g, ' ').trim();
  return body.length <= max ? body : `${body.slice(0, max).replace(/\s\S*$/, '')}…`;
}

/** Cắt chữ dài (tên, nội dung đánh giá) cho gọn */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max).replace(/\s\S*$/, '')}…`;
}

/** 0 giờ hôm nay theo giờ Việt Nam (UTC+7, không đổi giờ theo mùa) */
export function vnDayStart(now = new Date()): Date {
  const vn = new Date(now.getTime() + 7 * 3600_000);
  vn.setUTCHours(0, 0, 0, 0);
  return new Date(vn.getTime() - 7 * 3600_000);
}

/** Ngày giờ Việt Nam dạng 28/11/2026 14:05 để mô hình đọc */
export function vnDateTime(d: Date | null | undefined): string | null {
  if (!d) return null;
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}
