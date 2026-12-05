import type { BrandEntry } from '../../brands/default-brands';
import {
  ACCESSORY_WORDS,
  ALIASES,
  BARE_STORAGE,
  COLORS,
  CONDITION_PHRASES,
  MAX_ALIAS_WORDS,
  STOP_WORDS,
  type Alternatives,
  type ColorEntry,
} from './dictionary';

/** Một từ khóa của khách sau khi hiểu: khớp một trong các cách viết */
export interface TermGroup {
  text: string;
  alternatives: Alternatives;
}

export type Condition = 'new' | 'used';

export interface ParsedQuery {
  groups: TermGroup[];
  /** Dung lượng, ví dụ "256gb" */
  storage: string[];
  color: ColorEntry | null;
  minPrice?: number;
  maxPrice?: number;
  condition: Condition | null;
  /** Khách đang tìm phụ kiện */
  wantsAccessory: boolean;
}

/** Tối đa bao nhiêu từ khóa, giống giới hạn cũ của toPrefixQuery */
const MAX_GROUPS = 10;
/** "dưới 30" không có đơn vị: số từ mức này trở xuống hiểu là triệu */
const BARE_MILLION_LIMIT = 200;
/** "4k" là độ phân giải, chỉ hiểu là tiền khi từ 50k trở lên */
const MIN_THOUSAND = 50;

/** Chữ thường, bỏ dấu tiếng Việt */
export function foldText(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

export const words = (s: string) => s.split(/[^a-z0-9]+/).filter(Boolean);

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const UNIT = String.raw`(trieu|tr|nghin|ngan|k)`;
const END = String.raw`(?![a-z0-9])`;

function money(value: string, unit: string | undefined): number {
  const n = Number(value.replace(',', '.'));
  return Math.round(n * (!unit || unit === 'trieu' || unit === 'tr' ? 1_000_000 : 1_000));
}

const RANGE = new RegExp(
  String.raw`(?:(?<![a-z0-9])tu\s+)?(?<![a-z0-9.,])${NUM}\s*${UNIT}?\s*(?:-|den|toi)\s*${NUM}\s*${UNIT}${END}`,
);
const AT_MOST = new RegExp(
  String.raw`(?:(?<![a-z0-9])(?:duoi|toi da|khong qua|re hon|it hon)\s*|<=?\s*)${NUM}\s*${UNIT}?${END}`,
);
const AT_LEAST_BARE = new RegExp(
  String.raw`(?:(?<![a-z0-9])tren\s*|>=?\s*)${NUM}\s*${UNIT}?${END}`,
);
const AT_LEAST = new RegExp(String.raw`(?<![a-z0-9])(?:hon|tu)\s*${NUM}\s*${UNIT}${END}`);
const ALONE = new RegExp(String.raw`(?<![a-z0-9.,])${NUM}\s*${UNIT}${END}`);

/** Số không kèm đơn vị sau "dưới/trên": nhỏ thì là triệu, lớn thì là số đồng */
function bareMoney(value: string, unit: string | undefined): number {
  if (unit) return money(value, unit);
  const n = Number(value.replace(',', '.'));
  return n <= BARE_MILLION_LIMIT ? Math.round(n * 1_000_000) : Math.round(n);
}

/** Tách khoảng giá khỏi chuỗi đã bỏ dấu */
function takePrice(input: string): { rest: string; minPrice?: number; maxPrice?: number } {
  let m = RANGE.exec(input);
  if (m) {
    const unit = m[4]!;
    const a = money(m[1]!, m[2] ?? unit);
    const b = money(m[3]!, unit);
    return {
      rest: input.replace(m[0], ' '),
      minPrice: Math.min(a, b),
      maxPrice: Math.max(a, b),
    };
  }
  m = AT_MOST.exec(input);
  if (m) return { rest: input.replace(m[0], ' '), maxPrice: bareMoney(m[1]!, m[2]) };
  m = AT_LEAST_BARE.exec(input);
  if (m) return { rest: input.replace(m[0], ' '), minPrice: bareMoney(m[1]!, m[2]) };
  m = AT_LEAST.exec(input);
  if (m) return { rest: input.replace(m[0], ' '), minPrice: money(m[1]!, m[2]) };
  m = ALONE.exec(input);
  if (m) {
    const isThousand = m[2] === 'k' || m[2] === 'nghin' || m[2] === 'ngan';
    if (!isThousand || Number(m[1]!.replace(',', '.')) >= MIN_THOUSAND) {
      return { rest: input.replace(m[0], ' '), maxPrice: money(m[1]!, m[2]) };
    }
  }
  return { rest: input };
}

const SUFFIX = 'promax|pro|plus|max|mini|air|ultra|fe|lite';

/** Tách từ viết liền: iphone17 → iphone 17, s25ultra → s25 ultra, 17promax → 17 pro max */
export function splitGlued(token: string): string[] {
  if (token === 'promax') return ['pro', 'max'];
  let m = new RegExp(`^(\\d{1,3})(${SUFFIX})$`).exec(token);
  if (m) return [m[1]!, ...splitGlued(m[2]!)];
  m = new RegExp(`^([a-z]\\d{1,3})(${SUFFIX})$`).exec(token);
  if (m) return [m[1]!, ...splitGlued(m[2]!)];
  m = /^z(flip|fold)(\d+)$/.exec(token);
  if (m) return ['z', `${m[1]}${m[2]}`];
  if (/^(flip|fold|watch|buds)\d+$/.test(token)) return [token];
  m = /^(pro|max|plus|ultra|air|mini)(\d{1,2})$/.exec(token);
  if (m) return [m[1]!, m[2]!];
  m = /^ip(\d{1,3})([a-z]*)$/.exec(token);
  if (m) return ['iphone', ...splitGlued(`${m[1]}${m[2]}`)];
  m = /^([a-z]{4,})(\d{1,3})([a-z]*)$/.exec(token);
  if (m) return [m[1]!, ...splitGlued(`${m[2]}${m[3]}`)];
  return [token];
}

/** Hãng theo các từ của câu tìm (hoặc của tên sản phẩm cũ chưa gắn hãng); `brands` xếp theo thứ tự ưu tiên */
export function brandOf(tokens: Iterable<string>, brands: BrandEntry[]): BrandEntry | null {
  const set = new Set(tokens);
  return (
    brands.find((b) => b.words.some((phrase) => phrase.split(' ').every((w) => set.has(w)))) ?? null
  );
}

/** Đọc câu tìm kiếm của khách: tách giá, dung lượng, màu, tình trạng, còn lại là các nhóm từ khóa */
export function parseQuery(raw: string | undefined): ParsedQuery {
  const parsed: ParsedQuery = {
    groups: [],
    storage: [],
    color: null,
    condition: null,
    wantsAccessory: false,
  };
  if (!raw) return parsed;

  const price = takePrice(foldText(raw));
  parsed.minPrice = price.minPrice;
  parsed.maxPrice = price.maxPrice;
  const tokens = words(price.rest).flatMap(splitGlued);
  parsed.wantsAccessory = tokens.some((t) => ACCESSORY_WORDS.has(t));

  const skipped: string[] = [];
  for (let i = 0; i < tokens.length;) {
    const token = tokens[i]!;
    const next = tokens[i + 1];

    // Cụm dài trước: "ban phim" không bị hiểu thành từ thừa "ban"
    let matched = 0;
    for (let n = Math.min(MAX_ALIAS_WORDS, tokens.length - i); n >= 1 && !matched; n--) {
      const phrase = tokens.slice(i, i + n).join(' ');
      const condition = CONDITION_PHRASES.get(phrase);
      const alias = ALIASES.get(phrase);
      if (alias) {
        for (const alternatives of alias) parsed.groups.push({ text: phrase, alternatives });
        matched = n;
      } else if (condition) {
        parsed.condition = condition;
        matched = n;
      }
    }
    if (matched) {
      i += matched;
      continue;
    }

    if (token === 'ip' && next && /^\d/.test(next)) {
      parsed.groups.push({ text: token, alternatives: [['iphone']] });
    } else if (/^(flip|fold|watch|buds)$/.test(token) && next && /^\d{1,2}$/.test(next)) {
      // Tên có thể viết "Flip 7" hoặc "Flip7"
      parsed.groups.push({
        text: `${token} ${next}`,
        alternatives: [[token, next], [`${token}${next}`]],
      });
      i += 2;
      continue;
    } else if (/^(flip|fold|watch|buds)\d+$/.test(token)) {
      const [, word, number] = /^([a-z]+)(\d+)$/.exec(token)!;
      parsed.groups.push({ text: token, alternatives: [[token], [word!, number!]] });
    } else if (/^\d+(gb|tb)$/.test(token)) {
      parsed.storage.push(token);
    } else if (BARE_STORAGE.has(token) && parsed.groups.length > 0) {
      parsed.storage.push(`${token}gb`);
    } else if (COLORS.has(token) && parsed.groups.length > 0 && !parsed.color) {
      parsed.color = COLORS.get(token)!;
    } else if (STOP_WORDS.has(token)) {
      skipped.push(token);
    } else {
      parsed.groups.push({ text: token, alternatives: [[token]] });
    }
    i += 1;
  }

  // Câu chỉ toàn từ thừa: vẫn tìm theo các từ đó
  if (!parsed.groups.length && !hasAttributes(parsed)) {
    parsed.groups = skipped.map((t) => ({ text: t, alternatives: [[t]] }));
  }
  parsed.groups = parsed.groups.slice(0, MAX_GROUPS);
  return parsed;
}

function hasAttributes(p: ParsedQuery): boolean {
  return (
    p.storage.length > 0 ||
    !!p.color ||
    p.minPrice !== undefined ||
    p.maxPrice !== undefined ||
    !!p.condition
  );
}

/** Câu tìm có nội dung để xử lý không (`&&&` thì không) */
export const hasSearchIntent = (p: ParsedQuery) => p.groups.length > 0 || hasAttributes(p);

const wayToTs = (way: string[]) => way.map((w) => `${w}:*`).join(' & ');

function groupToTs(g: TermGroup): string {
  if (g.alternatives.length === 1) return wayToTs(g.alternatives[0]!);
  return `(${g.alternatives
    .map((way) => (way.length > 1 ? `(${wayToTs(way)})` : wayToTs(way)))
    .join(' | ')})`;
}

/** Câu to_tsquery yêu cầu đủ mọi nhóm; chỉ gồm chữ a-z, số nên an toàn */
export function toTsQuery(groups: TermGroup[]): string | null {
  return groups.length ? groups.map(groupToTs).join(' & ') : null;
}

/** Câu to_tsquery chỉ cần khớp một nhóm có chữ (số đứng riêng quá rộng nên bỏ) */
export function toAnyTsQuery(groups: TermGroup[]): string | null {
  const useful = groups.filter((g) =>
    g.alternatives.some((way) => way.some((w) => /[a-z]/.test(w))),
  );
  return useful.length ? useful.map(groupToTs).join(' | ') : null;
}

/** Từ đáng thử sửa chính tả: nhóm một từ, từ 4 chữ cái trở lên */
export function correctableWords(groups: TermGroup[]): string[] {
  const out = new Set<string>();
  for (const g of groups) {
    const only = g.alternatives.length === 1 ? g.alternatives[0] : undefined;
    if (only?.length === 1 && /^[a-z]{4,}$/.test(only[0]!)) out.add(only[0]!);
  }
  return [...out];
}

/**
 * Các cách đảo 2 ký tự liền nhau của một từ ("iphnoe" → "ihpnoe", "pihnoe", ..., "iphone"). Gõ nhầm thứ tự là lỗi
 * hay gặp nhất nhưng pg_trgm chấm thấp (iphnoe/iphone chỉ khoảng 0,27), nên thử thêm cách này (Test 3, DM-14).
 */
export function adjacentSwaps(word: string): string[] {
  const out = new Set<string>();
  for (let i = 0; i < word.length - 1; i++) {
    if (word[i] === word[i + 1]) continue;
    out.add(word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2));
  }
  return [...out];
}

/** Thay các từ đã sửa trong nhóm từ khóa */
export function applyFixes(groups: TermGroup[], fixes: Map<string, string>): TermGroup[] {
  return groups.map((g) => ({
    ...g,
    alternatives: g.alternatives.map((way) => way.map((w) => fixes.get(w) ?? w)),
  }));
}

/** Câu đã sửa để hiện cho khách: "ipone 17" → "iphone 17" */
export function correctedText(raw: string, fixes: Map<string, string>): string {
  return raw
    .trim()
    .split(/\s+/)
    .map((word) => {
      const folded = foldText(word);
      for (const [typo, fix] of fixes) {
        if (folded.includes(typo)) return folded.replace(typo, fix);
      }
      return word;
    })
    .join(' ');
}
