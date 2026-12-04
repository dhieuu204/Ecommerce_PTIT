import { Injectable } from '@nestjs/common';
import { skipTake } from '@san/nest-common';
import { Prisma } from '../../../generated/prisma';
import { BrandsService } from '../../brands/brands.service';
import { PrismaService } from '../../prisma.service';
import { ratingTenthsSql } from '../../reviews/rating';
import type { ProductSearchQuery } from '../dto/catalog.dto';
import { specConditions } from '../spec-sql';
import { parseBrandList } from '../specs';
import {
  adjacentSwaps,
  applyFixes,
  brandOf,
  correctableWords,
  correctedText,
  toAnyTsQuery,
  toTsQuery,
  type Condition,
  type ParsedQuery,
  type TermGroup,
} from './parse-query';
import {
  applyFacets,
  buildFacets,
  matchesVariantIntent,
  sortRows,
  type FacetFilters,
  type SearchFacets,
  type SearchRow,
  type SearchSort,
} from './rank';

/** Số sản phẩm khớp nhất đem ra chấm điểm trong một lượt tìm */
const MAX_CANDIDATES = 1000;
/** Độ giống tối thiểu (pg_trgm) để coi là gõ sai chính tả */
const MIN_SIMILARITY = 0.4;
/** Gõ sai chỉ lệch vài ký tự: từ dài hơn hẳn (khongcogi, khong) không phải lỗi chính tả */
const MAX_LENGTH_GAP = 2;

export interface UnderstoodTerm {
  kind: 'brand' | 'storage' | 'color' | 'price' | 'condition';
  label: string;
}

/** Bộ tìm kiếm đã hiểu gì và đã làm gì, để web giải thích cho khách */
export interface SearchMeta {
  /** Câu đã sửa chính tả; null khi không sửa */
  corrected: string | null;
  understood: UnderstoodTerm[];
  /** Câu báo đã nới điều kiện; null khi kết quả khớp đủ */
  relaxed: string | null;
  facets: SearchFacets;
}

function moneyLabel(n: number): string {
  return n >= 1_000_000
    ? `${(n / 1_000_000).toLocaleString('vi-VN')} triệu`
    : `${n.toLocaleString('vi-VN')}đ`;
}

function priceLabel(min?: number, max?: number): string | null {
  if (min !== undefined && max !== undefined) return `${moneyLabel(min)} – ${moneyLabel(max)}`;
  if (max !== undefined) return `Dưới ${moneyLabel(max)}`;
  if (min !== undefined) return `Từ ${moneyLabel(min)}`;
  return null;
}

/** Dung lượng, màu, giá của câu tìm, dạng chữ cho khách đọc */
function variantLabels(p: ParsedQuery): UnderstoodTerm[] {
  const out: UnderstoodTerm[] = p.storage.map((s) => ({
    kind: 'storage',
    label: s.toUpperCase(),
  }));
  if (p.color) out.push({ kind: 'color', label: `Màu ${p.color.label}` });
  const price = priceLabel(p.minPrice, p.maxPrice);
  if (price) out.push({ kind: 'price', label: price });
  return out;
}

const CONDITION_LABEL: Record<Condition, string> = { new: 'Hàng mới', used: 'Hàng cũ' };

/**
 * Bộ tìm kiếm SRC-02 (docs/phan-tich/15-quyet-dinh-tim-kiem.md): tìm theo từ khóa đã hiểu, sửa chính tả và nới
 * điều kiện khi không có kết quả, rồi lọc, chấm điểm, phân trang.
 */
@Injectable()
export class SearchEngine {
  constructor(
    private readonly prisma: PrismaService,
    private readonly brands: BrandsService,
  ) {}

  /** Một trang kết quả */
  async find(
    q: ProductSearchQuery,
    parsed: ParsedQuery,
  ): Promise<{ ids: string[]; total: number; meta: SearchMeta }> {
    const { sorted, meta } = await this.resolve(q, parsed);
    const { skip, take } = skipTake(q);
    return {
      ids: sorted.slice(skip, skip + take).map((r) => r.id),
      total: sorted.length,
      meta,
    };
  }

  /** Mã mọi sản phẩm khớp câu tìm (đã tính dung lượng, màu, giá), để đếm "Shop liên quan" */
  async matchedIds(text: string, parsed: ParsedQuery): Promise<string[]> {
    const { sorted } = await this.resolve({ q: text } as ProductSearchQuery, parsed);
    return sorted.map((r) => r.id);
  }

  private async resolve(
    q: ProductSearchQuery,
    parsed: ParsedQuery,
  ): Promise<{ sorted: SearchRow[]; meta: SearchMeta }> {
    let groups = parsed.groups;
    let corrected: string | null = null;
    let relaxed: string | null = null;
    let ids = await this.retrieve(q, toTsQuery(groups));

    if (!ids.length && groups.length && !q.exact) {
      const fixes = await this.typoFixes(groups);
      if (fixes.size) {
        const fixedGroups = applyFixes(groups, fixes);
        const fixedIds = await this.retrieve(q, toTsQuery(fixedGroups));
        if (fixedIds.length) {
          groups = fixedGroups;
          ids = fixedIds;
          corrected = correctedText(q.q ?? '', fixes);
        }
      }
      if (!ids.length && groups.length >= 2) {
        const any = toAnyTsQuery(groups);
        if (any) ids = await this.retrieve(q, any);
        if (ids.length)
          relaxed = `Không có sản phẩm khớp đủ “${q.q}”, đang hiện các sản phẩm gần nhất.`;
      }
    }

    const rows = ids.length ? await this.loadRows(ids) : [];
    // Tính sau khi sửa chính tả để "ipone" vẫn nhận ra Apple
    const brand = brandOf(
      groups.flatMap((g) => g.alternatives[0] ?? []),
      await this.brands.entries(),
    );
    const understood: UnderstoodTerm[] = brand ? [{ kind: 'brand', label: brand.label }] : [];

    // Dung lượng, màu, giá: không sản phẩm nào đúng thì nới và báo cho khách
    const labels = variantLabels(parsed);
    let pool = rows;
    if (labels.length) {
      const matched = rows.filter((r) => matchesVariantIntent(r, parsed));
      if (matched.length || q.exact) {
        pool = matched;
        understood.push(...labels);
      } else if (rows.length) {
        relaxed ??= `Không có sản phẩm còn hàng đúng ${labels
          .map((l) => l.label)
          .join(', ')}, đang hiện các sản phẩm gần nhất.`;
      }
    }

    // Tình trạng: bộ lọc khách bấm được ưu tiên hơn chữ trong câu tìm
    let condition: Condition | null = q.condition ?? parsed.condition;
    if (!q.condition && parsed.condition) {
      const has = applyFacets(pool, { condition: parsed.condition }).length > 0;
      if (has || q.exact) {
        understood.push({ kind: 'condition', label: CONDITION_LABEL[parsed.condition] });
      } else {
        condition = null;
        if (pool.length) {
          relaxed ??= `Không có ${CONDITION_LABEL[parsed.condition].toLowerCase()} phù hợp, đang hiện các sản phẩm gần nhất.`;
        }
      }
    }

    const filters: FacetFilters = {
      brands: parseBrandList(q.brand),
      location: q.location,
      condition,
      inStock: q.inStock,
      official: q.official,
    };
    const facets = buildFacets(pool, filters);
    const filtered = applyFacets(pool, filters);
    const sort: SearchSort = q.sort ?? 'relevance';
    const sorted = sortRows(filtered, sort, parsed, groups);
    return { sorted, meta: { corrected, understood, relaxed, facets } };
  }

  /** Lấy mã các sản phẩm đang bán khớp từ khóa (tên, thương hiệu, danh mục) và các bộ lọc ở thanh công cụ */
  private async retrieve(q: ProductSearchQuery, tsq: string | null): Promise<string[]> {
    const conditions: Prisma.Sql[] = [Prisma.sql`p.status = 'ACTIVE' AND s.status = 'ACTIVE'`];
    if (tsq) {
      conditions.push(
        Prisma.sql`(p.search_vector || to_tsvector('simple', f_unaccent(lower(c.name || ' ' || coalesce(pc.name, '') || ' ' || coalesce(b.name, ''))))) @@ to_tsquery('simple', ${tsq})`,
      );
    }
    if (q.categoryId) {
      conditions.push(
        Prisma.sql`(c.id = ${q.categoryId}::uuid OR c.parent_id = ${q.categoryId}::uuid)`,
      );
    }
    if (q.minPrice !== undefined) conditions.push(Prisma.sql`p.min_price >= ${q.minPrice}::int`);
    if (q.maxPrice !== undefined) conditions.push(Prisma.sql`p.min_price <= ${q.maxPrice}::int`);
    if (q.shopId) conditions.push(Prisma.sql`p.shop_id = ${q.shopId}::uuid`);
    if (q.minRating !== undefined) {
      conditions.push(Prisma.sql`${ratingTenthsSql} >= ${q.minRating * 10}::int`);
    }
    conditions.push(...specConditions(q.specs));
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      SELECT p.id
      FROM products p
      JOIN shops s ON s.id = p.shop_id
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN categories pc ON pc.id = c.parent_id
      LEFT JOIN brands b ON b.id = p.brand_id AND b.status = 'ACTIVE'
      WHERE ${Prisma.join(conditions, ' AND ')}
      ORDER BY p.sold_count DESC, p.id
      LIMIT ${MAX_CANDIDATES}`;
    return rows.map((r) => r.id);
  }

  private async loadRows(ids: string[]): Promise<SearchRow[]> {
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        shopId: true,
        name: true,
        minPrice: true,
        soldCount: true,
        ratingCount: true,
        ratingTotal: true,
        createdAt: true,
        brand: { select: { slug: true, name: true, status: true } },
        category: { select: { slug: true, parent: { select: { slug: true } } } },
        shop: {
          select: { pickupAddress: true, ratingCount: true, ratingTotal: true, official: true },
        },
        variants: {
          where: { active: true },
          select: {
            option1Value: true,
            option2Value: true,
            price: true,
            stock: true,
            reserved: true,
          },
        },
      },
    });
    return rows.map((r) => ({ ...r, brand: r.brand?.status === 'ACTIVE' ? r.brand : null }));
  }

  /**
   * Từ không có trong tên hàng đang bán → từ có thật gần nhất: trước hết từ chỉ khác ở chỗ đảo 2 ký tự liền nhau
   * ("iphnoe" → "iphone"), không có thì từ giống nhất theo pg_trgm. Từ là đầu của một từ có thật ("airpo") thì
   * không phải lỗi chính tả.
   */
  private async typoFixes(groups: TermGroup[]): Promise<Map<string, string>> {
    const terms = correctableWords(groups);
    if (!terms.length) return new Map();
    // Từ sửa được chỉ gồm a–z (correctableWords) nên nối bằng dấu phẩy an toàn
    const swaps = terms.map((t) => adjacentSwaps(t).join(','));
    const rows = await this.prisma.$queryRaw<Array<{ term: string; fix: string }>>`
      WITH vocab AS MATERIALIZED (
        SELECT word, nentry
        FROM ts_stat($$SELECT search_vector FROM products WHERE status = 'ACTIVE'$$)
      )
      SELECT t.term, best.word AS fix
      FROM unnest(${terms}::text[], ${swaps}::text[]) AS t(term, swaps)
      CROSS JOIN LATERAL (
        SELECT v.word FROM vocab v
        WHERE v.word = ANY(string_to_array(t.swaps, ','))
          OR (similarity(v.word, t.term) >= ${MIN_SIMILARITY}::real
            AND abs(length(v.word) - length(t.term)) <= ${MAX_LENGTH_GAP}::int)
        ORDER BY (v.word = ANY(string_to_array(t.swaps, ','))) DESC,
          similarity(v.word, t.term) DESC, v.nentry DESC, v.word
        LIMIT 1
      ) best
      WHERE NOT EXISTS (SELECT 1 FROM vocab k WHERE k.word LIKE t.term || '%')`;
    return new Map(rows.map((r) => [r.term, r.fix]));
  }
}
