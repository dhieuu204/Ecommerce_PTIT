/**
 * Chữ định dạng đơn giản do admin soạn (trang nội dung, khối chữ): mỗi dòng
 *   # Tiêu đề lớn    ### Tiêu đề nhỏ    - danh sách    1. danh sách số    **đậm**    [chữ](link)
 * và {{biến}} là con số lấy từ cấu hình đang dùng. Không nhận HTML: mọi thứ khác hiện đúng như đã gõ.
 * File này không phụ thuộc React để chạy test bằng `node --test`.
 */

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'link'; text: string; href: string };

export type Block =
  | { kind: 'h2' | 'h3'; inlines: Inline[] }
  | { kind: 'p'; lines: Inline[][] }
  | { kind: 'ul' | 'ol'; items: Inline[][] };

/** Các biến dùng được trong nội dung và ý nghĩa, hiện ở ô soạn thảo */
export const RICH_TEXT_VARIABLES = {
  ten_san: 'Tên sàn',
  phi_san: 'Phí sàn',
  rut_toi_thieu: 'Số tiền rút tối thiểu',
  han_thanh_toan: 'Hạn thanh toán đơn trả trước',
  han_kiem_tra_don: 'Hạn sàn kiểm tra đơn',
  han_xac_nhan: 'Hạn shop xác nhận đơn',
  han_ban_giao: 'Hạn bàn giao vận chuyển',
  han_tra_hang: 'Hạn gửi yêu cầu trả hàng',
  han_shop_tra_loi: 'Hạn shop trả lời trả hàng',
  han_gui_tra: 'Hạn gửi hàng trả',
  han_kiem_hang: 'Hạn shop kiểm hàng trả',
  han_khieu_nai: 'Hạn người mua khiếu nại',
  han_danh_gia: 'Hạn đánh giá sản phẩm',
} as const;

export type RichTextVariable = keyof typeof RICH_TEXT_VARIABLES;
export type RichTextValues = Partial<Record<RichTextVariable, string>>;

/** Thay {{biến}} bằng giá trị; biến đúng mà chưa tải xong thì hiện "…"; biến sai giữ nguyên để admin thấy */
export function fillVariables(text: string, values: RichTextValues): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (whole, key: string) =>
    Object.hasOwn(RICH_TEXT_VARIABLES, key) ? (values[key as RichTextVariable] ?? '…') : whole,
  );
}

/** Các biến gõ sai tên trong nội dung */
export function unknownVariables(text: string): string[] {
  const found = [...text.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)].map((m) => m[1]!);
  return [...new Set(found.filter((k) => !Object.hasOwn(RICH_TEXT_VARIABLES, k)))];
}

/** Link dùng được: trang trong sàn, https, mailto, tel. Còn lại (javascript:, //trang-khac…) trả null */
export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/[\s\\]/.test(h)) return null;
  if (/^\/(?!\/)/.test(h)) return h;
  return /^(https:\/\/|mailto:|tel:)/i.test(h) ? h : null;
}

const TOKEN = /\*\*([^*\n]+)\*\*|\[([^[\]\n]+)\]\(([^()\n]+)\)/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const pushText = (t: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last?.kind === 'text') last.text += t;
    else out.push({ kind: 'text', text: t });
  };
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    pushText(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1] !== undefined) out.push({ kind: 'bold', text: m[1] });
    else {
      const href = safeHref(m[3]!);
      if (href) out.push({ kind: 'link', text: m[2]!, href });
      // Link không an toàn: chỉ hiện chữ
      else pushText(m[2]!);
    }
  }
  pushText(text.slice(at));
  return out;
}

export function parseRichText(text: string): Block[] {
  const out: Block[] = [];
  let gap = true;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) {
      gap = true;
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    const ul = /^[-*•]\s+(.+)$/.exec(line);
    const ol = /^\d+[.)]\s+(.+)$/.exec(line);
    const last = out[out.length - 1];
    if (heading) {
      out.push({
        kind: heading[1]!.length === 3 ? 'h3' : 'h2',
        inlines: parseInline(heading[2]!),
      });
    } else if (ul || ol) {
      const kind = ul ? 'ul' : 'ol';
      const item = parseInline((ul ?? ol)![1]!);
      if (last && last.kind === kind) last.items.push(item);
      else out.push({ kind, items: [item] });
    } else if (last?.kind === 'p' && !gap) {
      last.lines.push(parseInline(line));
    } else {
      out.push({ kind: 'p', lines: [parseInline(line)] });
    }
    gap = false;
  }
  return out;
}
