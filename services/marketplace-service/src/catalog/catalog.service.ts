import { Injectable } from '@nestjs/common';
import { AppError, SettingsService, skipTake, toPage } from '@san/nest-common';
import type { Page } from '@san/shared';
import {
  productFlashSale,
  withFlash,
  type CardFlash,
  type ProductFlashSale,
} from '../flash-sales/flash-cards';
import { PrismaService } from '../prisma.service';
import { MarketSetting } from '../settings';
import { sortImages, type CategoryRef, type ProductImageView } from '../products/products.service';
import { Prisma, type Shop } from '../../generated/prisma';
import type { BrandRef } from '../brands/brands.service';
import type { ProductFiltersQuery, ProductSearchQuery, ShopListQuery } from './dto/catalog.dto';
import { compareListings, sameProductKey, type ComparedListing } from './same-product';
import { toPrefixQuery } from './search';
import { hasSearchIntent, parseQuery } from './search/parse-query';
import { ShopGroupsService, type PublicGroup } from '../shop-page/shop-groups.service';
import { SearchEngine, type SearchMeta } from './search/search-engine.service';
import { specConditions } from './spec-sql';
import {
  buildCategoryFilters,
  displaySpecs,
  parseBrandList,
  parseSpecSelection,
  specsOf,
  templateOf,
  type CategoryFilters,
} from './specs';
import { locationLabel, provinceOfLabel, shopLocation } from './shop-location';
import { ratingAvg, ratingTenthsSql } from '../reviews/rating';
import {
  freeShipView,
  vacationView,
  type FreeShipView,
  type VacationView,
} from '../shops/shop-policy';

export { shopLocation };

/** Thẻ sản phẩm ở trang chủ, danh mục, kết quả tìm, trang shop */
export interface ProductCard {
  id: string;
  name: string;
  /** Ảnh chung đầu tiên */
  image: string | null;
  minPrice: number;
  maxPrice: number;
  /** Giá gốc của biến thể rẻ nhất (để hiện nhãn -%), null nếu không giảm */
  originalPrice: number | null;
  option1Name: string | null;
  /** Các lựa chọn nhóm 1 đang bán, theo thứ tự (ô chọn phiên bản trên thẻ) */
  option1Values: string[];
  soldCount: number;
  /** Còn biến thể nào bán được không */
  inStock: boolean;
  /** Shop bán: logo và nơi gửi hàng (tỉnh/thành) để người mua phân biệt các shop cùng bán một món */
  shop: {
    id: string;
    name: string;
    logoUrl: string | null;
    location: string | null;
    /** Nhãn "Chính hãng" do sàn gắn (SHP-05) */
    official: boolean;
  };
  createdAt: Date;
  /** Sao trung bình làm tròn 1 chữ số, null khi chưa có đánh giá (P6) */
  ratingAvg: number | null;
  ratingCount: number;
  /** Giá Flash Sale đang chạy (FLS-03); null khi không có. Chỉ có ở trang tìm kiếm, danh mục, trang shop */
  flash?: CardFlash | null;
}

/** Nạp kèm khi dựng thẻ sản phẩm (toProductCard) */
export const PRODUCT_CARD_INCLUDE = {
  variants: { where: { active: true }, orderBy: { sort: 'asc' } },
  // Ảnh đại diện: ảnh chung đầu tiên; sản phẩm chỉ có ảnh theo màu thì lấy ảnh đầu tiên
  images: { select: { url: true, option1Value: true }, orderBy: { sort: 'asc' } },
  shop: { select: { id: true, name: true, logoUrl: true, pickupAddress: true, official: true } },
} satisfies Prisma.ProductInclude;

/** Dựng thẻ sản phẩm từ sản phẩm đã nạp PRODUCT_CARD_INCLUDE (dùng cả ở danh sách đã thả tim) */
export function toProductCard(
  p: Prisma.ProductGetPayload<{ include: typeof PRODUCT_CARD_INCLUDE }>,
): ProductCard {
  // Biến thể rẻ nhất (bằng giá thì lấy biến thể đứng trước)
  const cheapest = p.variants.reduce<(typeof p.variants)[number] | undefined>(
    (best, v) => (!best || v.price < best.price ? v : best),
    undefined,
  );
  return {
    id: p.id,
    name: p.name,
    image: (p.images.find((i) => i.option1Value === null) ?? p.images[0])?.url ?? null,
    minPrice: p.minPrice,
    maxPrice: p.maxPrice,
    originalPrice: cheapest?.originalPrice ?? null,
    option1Name: p.option1Name,
    option1Values: [...new Set(p.variants.map((v) => v.option1Value).filter(Boolean))],
    soldCount: p.soldCount,
    inStock: p.variants.some((v) => v.stock - v.reserved > 0),
    shop: {
      id: p.shop.id,
      name: p.shop.name ?? '',
      logoUrl: p.shop.logoUrl,
      location: shopLocation(p.shop.pickupAddress),
      official: p.shop.official,
    },
    createdAt: p.createdAt,
    ratingAvg: ratingAvg(p.ratingTotal, p.ratingCount),
    ratingCount: p.ratingCount,
  };
}

/** Biến thể ở trang sản phẩm: chỉ số còn bán được, không lộ tồn và lượng đang giữ */
export interface PublicVariant {
  id: string;
  option1Value: string | null;
  option2Value: string | null;
  price: number;
  originalPrice: number | null;
  /** Số còn bán được (tồn - đang giữ) */
  available: number;
}

/** Trang sản phẩm (CAT-04) */
export interface ProductDetail {
  id: string;
  name: string;
  description: string;
  status: 'ACTIVE';
  weight: number;
  soldCount: number;
  createdAt: Date;
  minPrice: number;
  maxPrice: number;
  option1Name: string | null;
  option2Name: string | null;
  category: CategoryRef & { parent: CategoryRef | null };
  /** Thương hiệu (CAT-05); null = không có, hoặc hãng chưa được duyệt / đã ẩn */
  brand: BrandRef | null;
  /** Thông số theo thứ tự hiển thị (CAT-06) */
  specs: Array<{ label: string; value: string }>;
  images: ProductImageView[];
  variants: PublicVariant[];
  shop: {
    id: string;
    name: string;
    logoUrl: string | null;
    productCount: number;
    joinedAt: Date;
    /** Nhãn "Chính hãng" (SHP-05) */
    official: boolean;
    /** Đang tạm nghỉ (SHP-09): không đặt được; null khi đang bán */
    vacation: VacationView | null;
    /** Điều kiện miễn phí ship của shop (SHP-10); null khi không bật */
    freeShip: FreeShipView | null;
  };
  /** Hoa hồng cộng tác viên (P7, phần vạn); null = shop không bật. Web chỉ hiện cho CTV */
  commissionRate: number | null;
  /** P6: sao trung bình (null khi chưa có đánh giá), số đánh giá, số lượt thả tim, người xem đã thả tim chưa */
  ratingAvg: number | null;
  ratingCount: number;
  likeCount: number;
  liked: boolean;
  /** Flash Sale đang chạy hoặc sắp tới gần nhất (FLS-03); null khi không có */
  flashSale: ProductFlashSale | null;
}

/** Trang shop (CAT-04) */
export interface PublicShop {
  id: string;
  name: string;
  logoUrl: string | null;
  /** Ảnh bìa gian hàng do seller tải (SHP-07); null thì web dùng nền ghép từ ảnh sản phẩm */
  coverUrl: string | null;
  description: string | null;
  /** Tỉnh/thành lấy hàng */
  provinceName: string | null;
  /** Số sản phẩm đang bán (0 khi shop bị đình chỉ) */
  productCount: number;
  /** Ngày được duyệt mở shop */
  joinedAt: Date;
  status: 'ACTIVE' | 'SUSPENDED';
  /** true: hiện "Shop đang tạm ngừng bán" */
  suspended: boolean;
  /** P6: sao shop = trung bình sao mọi sản phẩm (null khi chưa có đánh giá), số người theo dõi */
  ratingAvg: number | null;
  ratingCount: number;
  followerCount: number;
  /** Người xem đang theo dõi shop (false khi chưa đăng nhập) */
  following: boolean;
  /** Nhãn "Chính hãng" do sàn gắn (SHP-05) */
  official: boolean;
  /** Đang tạm nghỉ (SHP-09); null khi đang bán */
  vacation: VacationView | null;
  /** Điều kiện miễn phí ship của shop (SHP-10); null khi không bật */
  freeShip: FreeShipView | null;
  /** Danh mục shop đang bán, nhiều sản phẩm trước (SHP-07); rỗng khi shop bị đình chỉ */
  categories: Array<CategoryRef & { productCount: number }>;
  /** Nhóm hàng riêng của shop đang hiện và có hàng bán (SHP-08) */
  groups: PublicGroup[];
}

/** Kết quả GET /products; có từ khóa thì kèm `search`: bộ tìm kiếm đã hiểu gì, số đếm bộ lọc (SRC-02) */
export type ProductSearchPage = Page<ProductCard> & { search?: SearchMeta };

/** Một shop trong danh sách shop đang bán */
export interface ShopSummary {
  id: string;
  name: string;
  logoUrl: string | null;
  /** Nơi gửi hàng (tỉnh/thành) */
  location: string | null;
  ratingAvg: number | null;
  ratingCount: number;
  /** Số sản phẩm đang bán */
  productCount: number;
  /** Tổng số đã bán của các sản phẩm đang bán */
  soldCount: number;
  /** Số sản phẩm khớp từ khóa (không có từ khóa thì bằng productCount) */
  matchedCount: number;
  /** Nhãn "Chính hãng" (SHP-05) */
  official: boolean;
  /** Số người theo dõi */
  followerCount: number;
  /** Ngày tham gia sàn */
  joinedAt: Date;
  /** Sản phẩm bán chạy của shop, khi gọi kèm `products` (không gọi thì mảng rỗng) */
  topProducts: Array<{ id: string; name: string; image: string | null; minPrice: number }>;
}

/** GET /shops: trang shop kèm số đếm để lọc (mỗi bộ lọc đếm trên các bộ lọc còn lại) */
export type ShopListPage = Page<ShopSummary> & {
  facets: {
    locations: Array<{ value: string; label: string; count: number }>;
    /** Số shop có nhãn "Chính hãng" */
    official: number;
  };
};

/** Tỉnh/thành ở cuối địa chỉ lấy hàng, bỏ "Thành phố"/"Tỉnh" (giống shopLocation nhưng trong SQL) */
const PROVINCE_SQL = Prisma.sql`regexp_replace(regexp_replace(coalesce(s.pickup_address, ''), '^.*,\\s*', ''), '^(Thành phố|Tỉnh|TP\\.?)\\s+', '', 'i')`;

/** Tối đa bao nhiêu shop khác trong bảng so giá, và số sản phẩm cùng danh mục đem ra so tên */
const MAX_OTHER_SELLERS = 8;
const MAX_SELLER_CANDIDATES = 500;

const notFound = (what = 'sản phẩm') => new AppError(404, 'NOT_FOUND', `Không tìm thấy ${what}.`);

/** Điều kiện chung của trang danh mục: đang bán, danh mục (gồm danh mục con), khoảng giá, sao (bảng p, s) */
function listConditions(q: {
  categoryId?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
}): Prisma.Sql[] {
  const conditions: Prisma.Sql[] = [Prisma.sql`p.status = 'ACTIVE' AND s.status = 'ACTIVE'`];
  if (q.categoryId) {
    conditions.push(
      Prisma.sql`p.category_id IN (SELECT id FROM categories WHERE id = ${q.categoryId}::uuid OR parent_id = ${q.categoryId}::uuid)`,
    );
  }
  if (q.minPrice !== undefined) conditions.push(Prisma.sql`p.min_price >= ${q.minPrice}::int`);
  if (q.maxPrice !== undefined) conditions.push(Prisma.sql`p.min_price <= ${q.maxPrice}::int`);
  // Sao trung bình (đã làm tròn 1 chữ số, như số hiển thị) ≥ minRating; chưa có đánh giá thì không ra
  if (q.minRating !== undefined) {
    conditions.push(Prisma.sql`${ratingTenthsSql} >= ${q.minRating * 10}::int`);
  }
  return conditions;
}

/**
 * Xem hàng công khai (CAT-04, SRC-01). Chỉ "hàng đang bán" = sản phẩm ACTIVE của shop ACTIVE;
 * chỉ trả số còn bán được, không trả tồn và lượng đang giữ.
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: SearchEngine,
    private readonly settings: SettingsService,
    private readonly groups: ShopGroupsService,
  ) {}

  /** Nạp thẻ sản phẩm, giữ đúng thứ tự mã */
  private async cards(ids: string[]): Promise<ProductCard[]> {
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      include: PRODUCT_CARD_INCLUDE,
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    return withFlash(
      this.prisma,
      ids.map((id) => toProductCard(byId.get(id)!)),
    );
  }

  /** Thẻ của các sản phẩm còn đang bán, giữ thứ tự mã (trợ lý AI dựng thẻ từ database, AI-01) */
  async activeCards(ids: string[]): Promise<ProductCard[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids }, status: 'ACTIVE', shop: { status: 'ACTIVE' } },
      select: { id: true },
    });
    const active = new Set(rows.map((r) => r.id));
    return this.cards(ids.filter((id) => active.has(id)));
  }

  /**
   * Có từ khóa: qua bộ tìm kiếm SRC-02. Không có (trang danh mục, trang shop): lọc và sắp xếp bằng SQL,
   * lấy mã + tổng rồi nạp chi tiết bằng Prisma.
   */
  async search(q: ProductSearchQuery): Promise<ProductSearchPage> {
    const parsed = parseQuery(q.q);
    if (hasSearchIntent(parsed)) {
      const found = await this.engine.find(q, parsed);
      return { ...toPage(await this.cards(found.ids), found.total, q), search: found.meta };
    }

    const conditions = listConditions(q);
    if (q.shopId) conditions.push(Prisma.sql`p.shop_id = ${q.shopId}::uuid`);
    const brands = parseBrandList(q.brand);
    if (brands.length) {
      conditions.push(
        Prisma.sql`p.brand_id IN (SELECT id FROM brands WHERE slug = ANY(${brands}::text[]) AND status = 'ACTIVE')`,
      );
    }
    conditions.push(...specConditions(q.specs));
    if (q.groupId) {
      conditions.push(
        Prisma.sql`p.id = ANY((SELECT g.product_ids FROM shop_groups g WHERE g.id = ${q.groupId}::uuid AND g.shop_id = p.shop_id AND NOT g.hidden)::uuid[])`,
      );
    }
    if (q.pinned) conditions.push(Prisma.sql`p.pinned_at IS NOT NULL`);
    const where = Prisma.join(conditions, ' AND ');

    const sort = !q.sort || q.sort === 'relevance' ? 'newest' : q.sort;
    const natural = q.groupId
      ? Prisma.sql`array_position((SELECT g.product_ids FROM shop_groups g WHERE g.id = ${q.groupId}::uuid), p.id),`
      : q.pinned
        ? Prisma.sql`p.pinned_at DESC,`
        : Prisma.empty;
    const orderBy = {
      newest: q.sort ? Prisma.empty : natural,
      price_asc: Prisma.sql`p.min_price ASC,`,
      price_desc: Prisma.sql`p.min_price DESC,`,
      best_selling: Prisma.sql`p.sold_count DESC,`,
      rating: Prisma.sql`${ratingTenthsSql} DESC NULLS LAST, p.rating_count DESC,`,
    }[sort];

    const { skip, take } = skipTake(q);
    const [countRows, idRows] = await Promise.all([
      this.prisma.$queryRaw<Array<{ total: bigint }>>`
        SELECT count(*) AS total FROM products p JOIN shops s ON s.id = p.shop_id WHERE ${where}`,
      this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT p.id FROM products p JOIN shops s ON s.id = p.shop_id WHERE ${where}
        ORDER BY ${orderBy} p.created_at DESC, p.id LIMIT ${take} OFFSET ${skip}`,
    ]);
    const items = await this.cards(idRows.map((r) => r.id));
    return toPage(items, Number(countRows[0]?.total ?? 0), q);
  }

  /** Thương hiệu và thông số lọc được của hàng đang bán trong danh mục, đếm theo bộ lọc đang chọn */
  async filters(q: ProductFiltersQuery): Promise<CategoryFilters> {
    const category = await this.prisma.category.findUnique({
      where: { id: q.categoryId },
      include: { parent: true },
    });
    if (!category) throw notFound('danh mục');
    const rows = await this.prisma.$queryRaw<
      Array<{ specs: unknown; slug: string | null; name: string | null }>
    >`
      SELECT p.specs, b.slug, b.name
      FROM products p
      JOIN shops s ON s.id = p.shop_id
      LEFT JOIN brands b ON b.id = p.brand_id AND b.status = 'ACTIVE'
      WHERE ${Prisma.join(listConditions(q), ' AND ')}`;
    return buildCategoryFilters(
      rows.map((r) => ({
        brand: r.slug ? { slug: r.slug, name: r.name ?? r.slug } : null,
        specs: specsOf(r.specs),
      })),
      templateOf(category),
      { brands: parseBrandList(q.brand), specs: (q.specs && parseSpecSelection(q.specs)) || {} },
    );
  }

  /** Chi tiết hàng đang bán; sản phẩm ẩn hoặc shop không hoạt động → 404. `viewerId`: để biết đã thả tim chưa */
  async product(productId: string, viewerId?: string): Promise<ProductDetail> {
    const p = await this.prisma.product.findFirst({
      where: { id: productId, status: 'ACTIVE', shop: { status: 'ACTIVE' } },
      include: {
        category: { include: { parent: true } },
        brand: true,
        variants: { where: { active: true }, orderBy: { sort: 'asc' } },
        images: { orderBy: { sort: 'asc' } },
        shop: true,
      },
    });
    if (!p) throw notFound();
    const [productCount, joinedAt, likeCount, liked, flashSale] = await Promise.all([
      this.sellableCount(p.shop),
      this.joinedAt(p.shop),
      this.prisma.productLike.count({ where: { productId: p.id } }),
      viewerId
        ? this.prisma.productLike.count({ where: { productId: p.id, userId: viewerId } })
        : 0,
      this.settings
        .get(MarketSetting.flashSalePerUserLimit)
        .then((limit) => productFlashSale(this.prisma, p.id, limit)),
    ]);
    const ref = (c: { id: string; name: string; slug: string }): CategoryRef => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
    });
    return {
      id: p.id,
      name: p.name,
      description: p.description,
      status: 'ACTIVE',
      weight: p.weight,
      soldCount: p.soldCount,
      createdAt: p.createdAt,
      minPrice: p.minPrice,
      maxPrice: p.maxPrice,
      option1Name: p.option1Name,
      option2Name: p.option2Name,
      category: { ...ref(p.category), parent: p.category.parent && ref(p.category.parent) },
      brand:
        p.brand?.status === 'ACTIVE'
          ? { name: p.brand.name, slug: p.brand.slug, logoUrl: p.brand.logoUrl }
          : null,
      specs: displaySpecs(specsOf(p.specs), templateOf(p.category)).map(({ label, value }) => ({
        label,
        value,
      })),
      images: sortImages(p.images),
      variants: p.variants.map((v) => ({
        id: v.id,
        option1Value: v.option1Value || null,
        option2Value: v.option2Value || null,
        price: v.price,
        originalPrice: v.originalPrice,
        available: Math.max(0, v.stock - v.reserved),
      })),
      shop: {
        id: p.shop.id,
        name: p.shop.name ?? '',
        logoUrl: p.shop.logoUrl,
        productCount,
        joinedAt,
        official: p.shop.official,
        vacation: vacationView(p.shop),
        freeShip: freeShipView(p.shop),
      },
      ratingAvg: ratingAvg(p.ratingTotal, p.ratingCount),
      ratingCount: p.ratingCount,
      likeCount,
      liked: liked > 0,
      commissionRate: p.commissionRate,
      flashSale,
    };
  }

  /**
   * Các shop cùng bán sản phẩm này, gồm cả sản phẩm đang xem, để so giá. Shop khác hết hàng thì bỏ.
   * Không có shop nào khác → mảng rỗng.
   */
  async sellers(productId: string): Promise<Array<ComparedListing<ProductCard>>> {
    const active = { status: 'ACTIVE', shop: { status: 'ACTIVE' } } as const;
    const source = await this.prisma.product.findFirst({
      where: { id: productId, ...active },
      select: { id: true, name: true, categoryId: true, shopId: true },
    });
    if (!source) throw notFound();
    const key = sameProductKey(source.name);
    if (!key) return [];
    const candidates = await this.prisma.product.findMany({
      where: { ...active, categoryId: source.categoryId, shopId: { not: source.shopId } },
      select: { id: true, name: true },
      orderBy: [{ soldCount: 'desc' }, { id: 'asc' }],
      take: MAX_SELLER_CANDIDATES,
    });
    const ids = candidates.filter((c) => sameProductKey(c.name) === key).map((c) => c.id);
    if (!ids.length) return [];

    const rows = await this.prisma.product.findMany({
      where: { id: { in: [source.id, ...ids] } },
      include: PRODUCT_CARD_INCLUDE,
    });
    // So theo giá mua được thật: chỉ tính phân loại còn hàng, không lấy giá của bản đã hết
    const cards = rows
      .map((p) => {
        const card = toProductCard(p);
        const available = p.variants.filter((v) => v.stock - v.reserved > 0);
        if (!available.length) return card;
        const cheapest = available.reduce((best, v) => (v.price < best.price ? v : best));
        return {
          ...card,
          minPrice: cheapest.price,
          maxPrice: Math.max(...available.map((v) => v.price)),
          originalPrice: cheapest.originalPrice,
        };
      })
      .filter((c) => c.inStock || c.id === source.id);
    if (cards.length < 2) return [];
    const compared = compareListings(cards, source.id);
    const others = new Set(
      compared
        .filter((c) => !c.current)
        .slice(0, MAX_OTHER_SELLERS)
        .map((c) => c.id),
    );
    return compared.filter((c) => c.current || others.has(c.id));
  }

  /**
   * Shop đang bán (có ít nhất 1 sản phẩm đang bán). Có từ khóa: shop khớp tên hoặc có sản phẩm khớp; shop khớp
   * tên lên đầu, sau đó theo số đã bán của các sản phẩm khớp. Lọc nơi bán, nhãn "Chính hãng"; sắp xếp bán
   * chạy, sao cao, mới tham gia. `ids`: chỉ các shop này (khối trang chủ admin tự chọn). Kèm số đếm để lọc và (tùy chọn) vài sản phẩm bán chạy của mỗi shop.
   */
  async shops(q: ShopListQuery & { ids?: string[] }): Promise<ShopListPage> {
    const tsq = toPrefixQuery(q.q);
    // Sản phẩm khớp theo bộ tìm kiếm (hiểu viết tắt, sửa chính tả, tính cả dung lượng, màu, giá);
    // tên shop khớp theo chữ khách gõ
    const parsed = parseQuery(q.q);
    const matched = hasSearchIntent(parsed)
      ? await this.engine.matchedIds(q.q ?? '', parsed)
      : null;
    const productMatch = matched
      ? Prisma.sql`p.id::text = ANY(${matched}::text[])`
      : Prisma.sql`TRUE`;
    const nameMatch = tsq
      ? Prisma.sql`to_tsvector('simple', f_unaccent(lower(s.name))) @@ to_tsquery('simple', ${tsq})`
      : Prisma.sql`FALSE`;
    const base = Prisma.sql`
      SELECT s.id, s.name, s.logo_url, s.pickup_address, s.rating_count, s.rating_total, s.official,
        s.created_at, ${PROVINCE_SQL} AS province,
        count(*)::int AS product_count,
        coalesce(sum(p.sold_count), 0)::bigint AS sold_count,
        (count(*) FILTER (WHERE ${productMatch}))::int AS matched_count,
        coalesce(sum(p.sold_count) FILTER (WHERE ${productMatch}), 0)::bigint AS matched_sold,
        (${nameMatch}) AS name_hit
      FROM shops s JOIN products p ON p.shop_id = s.id AND p.status = 'ACTIVE'
      WHERE s.status = 'ACTIVE' AND ${q.ids ? Prisma.sql`s.id::text = ANY(${q.ids}::text[])` : Prisma.sql`TRUE`}
      GROUP BY s.id
      HAVING count(*) FILTER (WHERE ${productMatch}) > 0 OR ${nameMatch}`;

    const byLocation = q.location
      ? Prisma.sql`province = ${provinceOfLabel(q.location)}`
      : Prisma.sql`TRUE`;
    const byOfficial = q.official ? Prisma.sql`official` : Prisma.sql`TRUE`;
    const order = {
      best_selling: Prisma.sql`${tsq ? Prisma.sql`name_hit DESC,` : Prisma.empty} matched_sold DESC`,
      rating: Prisma.sql`CASE WHEN rating_count > 0 THEN rating_total::float / rating_count END DESC NULLS LAST, rating_count DESC`,
      newest: Prisma.sql`created_at DESC`,
    }[q.sort ?? 'best_selling'];
    const { skip, take } = skipTake(q);

    type Row = {
      id: string;
      name: string | null;
      logo_url: string | null;
      pickup_address: string | null;
      rating_count: number;
      rating_total: number;
      official: boolean;
      created_at: Date;
      product_count: number;
      sold_count: bigint;
      matched_count: number;
    };
    const [rows, countRows, locationRows, officialRows] = await Promise.all([
      this.prisma.$queryRaw<Row[]>`
        WITH base AS (${base})
        SELECT * FROM base WHERE ${byLocation} AND ${byOfficial}
        ORDER BY ${order}, id LIMIT ${take} OFFSET ${skip}`,
      this.prisma.$queryRaw<Array<{ total: bigint }>>`
        WITH base AS (${base})
        SELECT count(*) AS total FROM base WHERE ${byLocation} AND ${byOfficial}`,
      this.prisma.$queryRaw<Array<{ province: string; count: bigint }>>`
        WITH base AS (${base})
        SELECT province, count(*) AS count FROM base
        WHERE ${byOfficial} AND province <> '' GROUP BY province ORDER BY count(*) DESC, province`,
      this.prisma.$queryRaw<Array<{ count: bigint }>>`
        WITH base AS (${base})
        SELECT count(*) AS count FROM base WHERE ${byLocation} AND official`,
    ]);

    const ids = rows.map((r) => r.id);
    const [joined, followers, tops] = await Promise.all([
      this.joinedAtMany(rows),
      ids.length
        ? this.prisma.shopFollow.groupBy({
            by: ['shopId'],
            where: { shopId: { in: ids } },
            _count: true,
          })
        : [],
      this.topProducts(ids, q.products ?? 0, matched),
    ]);
    const followerOf = new Map(followers.map((f) => [f.shopId, f._count]));

    const items: ShopSummary[] = rows.map((r) => ({
      id: r.id,
      name: r.name ?? '',
      logoUrl: r.logo_url,
      location: shopLocation(r.pickup_address),
      ratingAvg: ratingAvg(r.rating_total, r.rating_count),
      ratingCount: r.rating_count,
      productCount: r.product_count,
      soldCount: Number(r.sold_count),
      matchedCount: r.matched_count,
      official: r.official,
      followerCount: followerOf.get(r.id) ?? 0,
      joinedAt: joined.get(r.id) ?? r.created_at,
      topProducts: tops.get(r.id) ?? [],
    }));
    return {
      ...toPage(items, Number(countRows[0]?.total ?? 0), q),
      facets: {
        locations: locationRows.map((l) => ({
          value: locationLabel(l.province),
          label: locationLabel(l.province),
          count: Number(l.count),
        })),
        official: Number(officialRows[0]?.count ?? 0),
      },
    };
  }

  /** Ngày tham gia của nhiều shop (lúc hồ sơ mở shop được duyệt) */
  private async joinedAtMany(shops: Array<{ id: string }>): Promise<Map<string, Date>> {
    if (!shops.length) return new Map();
    const apps = await this.prisma.shopApplication.findMany({
      where: { shopId: { in: shops.map((s) => s.id) }, type: 'REGISTER', status: 'APPROVED' },
      select: { shopId: true, decidedAt: true },
    });
    return new Map(apps.filter((a) => a.decidedAt).map((a) => [a.shopId, a.decidedAt!]));
  }

  /**
   * `limit` sản phẩm bán chạy nhất của mỗi shop, ảnh như thẻ sản phẩm (ảnh chung đầu tiên). Có `matched`
   * (đang tìm theo từ khóa) thì sản phẩm khớp đứng trước, để thẻ shop cho thấy đúng hàng khách đang tìm.
   */
  private async topProducts(
    shopIds: string[],
    limit: number,
    matched: string[] | null = null,
  ): Promise<Map<string, ShopSummary['topProducts']>> {
    const out = new Map<string, ShopSummary['topProducts']>();
    if (!shopIds.length || limit <= 0) return out;
    const matchedFirst = matched
      ? Prisma.sql`(p.id::text = ANY(${matched}::text[])) DESC,`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<
      Array<{ id: string; shop_id: string; name: string; min_price: number; image: string | null }>
    >`
      SELECT x.id, x.shop_id, x.name, x.min_price,
        (SELECT i.url FROM product_images i WHERE i.product_id = x.id
          ORDER BY (i.option1_value IS NOT NULL), i.sort LIMIT 1) AS image
      FROM (
        SELECT p.id, p.shop_id, p.name, p.min_price,
          row_number() OVER (
            PARTITION BY p.shop_id ORDER BY ${matchedFirst} p.sold_count DESC, p.id
          ) AS rn
        FROM products p
        WHERE p.status = 'ACTIVE' AND p.shop_id::text = ANY(${shopIds}::text[])
      ) x
      WHERE x.rn <= ${limit}
      ORDER BY x.shop_id, x.rn`;
    for (const r of rows) {
      const list = out.get(r.shop_id) ?? [];
      list.push({ id: r.id, name: r.name, image: r.image, minPrice: r.min_price });
      out.set(r.shop_id, list);
    }
    return out;
  }

  /** Trang shop: shop đang hoạt động hoặc bị đình chỉ; shop chưa được duyệt → 404. `viewerId`: để biết đang theo dõi chưa */
  async shop(shopId: string, viewerId?: string): Promise<PublicShop> {
    const shop = await this.prisma.shop.findUnique({ where: { id: shopId } });
    if (!shop || (shop.status !== 'ACTIVE' && shop.status !== 'SUSPENDED')) {
      throw notFound('shop');
    }
    const [province, productCount, joinedAt, followerCount, following, categories, groups] =
      await Promise.all([
        shop.pickupProvinceId
          ? this.prisma.province.findUnique({ where: { id: shop.pickupProvinceId } })
          : null,
        this.sellableCount(shop),
        this.joinedAt(shop),
        this.prisma.shopFollow.count({ where: { shopId: shop.id } }),
        viewerId
          ? this.prisma.shopFollow.count({ where: { shopId: shop.id, userId: viewerId } })
          : 0,
        this.shopCategories(shop),
        this.groups.publicList(shop.id),
      ]);
    return {
      id: shop.id,
      name: shop.name ?? '',
      logoUrl: shop.logoUrl,
      coverUrl: shop.coverUrl,
      description: shop.description,
      provinceName: province?.name ?? null,
      productCount,
      joinedAt,
      status: shop.status,
      suspended: shop.status === 'SUSPENDED',
      ratingAvg: ratingAvg(shop.ratingTotal, shop.ratingCount),
      ratingCount: shop.ratingCount,
      followerCount,
      following: following > 0,
      official: shop.official,
      vacation: vacationView(shop),
      freeShip: freeShipView(shop),
      categories,
      groups,
    };
  }

  /** Danh mục (cấp lá) shop đang có sản phẩm bán, kèm số sản phẩm; shop không hoạt động thì rỗng */
  private async shopCategories(shop: Shop): Promise<PublicShop['categories']> {
    if (shop.status !== 'ACTIVE') return [];
    const groups = await this.prisma.product.groupBy({
      by: ['categoryId'],
      where: { shopId: shop.id, status: 'ACTIVE' },
      _count: true,
    });
    const cats = await this.prisma.category.findMany({
      where: { id: { in: groups.map((g) => g.categoryId) } },
      select: { id: true, name: true, slug: true },
    });
    const count = new Map(groups.map((g) => [g.categoryId, g._count]));
    return cats
      .map((c) => ({ ...c, productCount: count.get(c.id) ?? 0 }))
      .sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name, 'vi'));
  }

  /** Số sản phẩm đang bán của shop (shop không hoạt động thì 0) */
  private async sellableCount(shop: Shop): Promise<number> {
    if (shop.status !== 'ACTIVE') return 0;
    return this.prisma.product.count({ where: { shopId: shop.id, status: 'ACTIVE' } });
  }

  /** Ngày tham gia = lúc hồ sơ mở shop được duyệt (không có thì ngày tạo shop) */
  private async joinedAt(shop: Shop): Promise<Date> {
    const approved = await this.prisma.shopApplication.findFirst({
      where: { shopId: shop.id, type: 'REGISTER', status: 'APPROVED' },
      orderBy: { version: 'asc' },
      select: { decidedAt: true },
    });
    return approved?.decidedAt ?? shop.createdAt;
  }
}
