import { Injectable } from '@nestjs/common';
import { SettingsService } from '@san/nest-common';
import type { ProductCard, ProductDetail } from '../catalog/catalog.service';
import { CatalogService } from '../catalog/catalog.service';
import type { ProductSearchQuery } from '../catalog/dto/catalog.dto';
import { CategoriesService, type CategoryNode } from '../categories/categories.service';
import { OrdersService } from '../orders/orders.service';
import { PrismaService } from '../prisma.service';
import { ReviewsService } from '../reviews/reviews.service';
import { MarketSetting } from '../settings';
import { VouchersService } from '../vouchers/vouchers.service';
import { parseDescriptionSpecs, type ProductSpec } from '../catalog/specs';
import { clip, descriptionExcerpt, vnDateTime } from './assistant.text';
import type { LlmToolCall, LlmToolDeclaration } from './llm/llm.types';

/** Số dòng thông số gửi kèm mỗi sản phẩm trong kết quả tìm (đủ nêu lợi ích, không làm kết quả quá dài) */
const KEY_SPECS = 8;

// ----- mã ngắn -----

export type RefEntry =
  { type: 'product'; id: string; name: string } | { type: 'order'; id: string; code: string };

/**
 * Sổ mã ngắn của một cuộc trò chuyện: sản phẩm P1, P2…, đơn D1, D2… Mô hình chỉ thấy mã ngắn (dễ chép đúng,
 * ít token); máy chủ đổi lại mã thật. Mã chỉ sinh ra khi công cụ trả dữ liệu thật, nên mô hình không bịa được.
 */
export class RefBook {
  constructor(readonly entries: Record<string, RefEntry> = {}) {}

  product(id: string, name: string): string {
    return this.add('P', (e) => e.type === 'product' && e.id === id, { type: 'product', id, name });
  }

  order(id: string, code: string): string {
    return this.add('D', (e) => e.type === 'order' && e.id === id, { type: 'order', id, code });
  }

  get(ref: string): RefEntry | undefined {
    return this.entries[ref];
  }

  productId(ref: unknown): string | undefined {
    const e = typeof ref === 'string' ? this.entries[ref.trim().toUpperCase()] : undefined;
    return e?.type === 'product' ? e.id : undefined;
  }

  private add(prefix: string, same: (e: RefEntry) => boolean, entry: RefEntry): string {
    const found = Object.entries(this.entries).find(([, e]) => same(e));
    if (found) return found[0];
    const n = Object.keys(this.entries).filter((k) => k.startsWith(prefix)).length + 1;
    const ref = `${prefix}${n}`;
    this.entries[ref] = entry;
    return ref;
  }
}

// ----- khai báo công cụ cho mô hình -----

const SORTS = ['relevance', 'best_selling', 'price_asc', 'price_desc', 'rating', 'newest'] as const;

/** Khai báo 6 công cụ (JSON Schema). `categorySlugs`: mã danh mục hợp lệ, để mô hình không đoán sai */
export function toolDeclarations(categorySlugs: string[]): LlmToolDeclaration[] {
  const ref = { type: 'string', description: 'Mã ngắn của sản phẩm, ví dụ "P3"' };
  return [
    {
      name: 'search_products',
      description:
        'Tìm sản phẩm ĐANG BÁN trên sàn. Dùng mỗi khi cần gợi ý hàng. Mỗi sản phẩm trả về kèm mã ngắn (ref) để nhắc trong câu trả lời. Có thể gọi nhiều lần với điều kiện khác (ví dụ nới giá) nếu kết quả chưa hợp.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description:
              'Từ khóa tên hàng hoặc đặc điểm, tiếng Việt, ví dụ "iphone 15", "tai nghe chống ồn", "laptop gaming". Không ghi giá vào đây.',
          },
          category: {
            type: 'string',
            enum: categorySlugs,
            description: 'Mã danh mục (slug) trong danh sách danh mục của sàn',
          },
          brand: { type: 'string', description: 'Hãng, ví dụ "Samsung", "Apple", "Xiaomi"' },
          minPrice: { type: 'integer', description: 'Giá thấp nhất, đơn vị đồng' },
          maxPrice: { type: 'integer', description: 'Giá cao nhất, đơn vị đồng' },
          minRating: { type: 'number', description: 'Số sao trung bình tối thiểu, 1 đến 5' },
          sort: {
            type: 'string',
            enum: [...SORTS],
            description:
              'relevance: hợp từ khóa nhất; best_selling: bán chạy; price_asc / price_desc: giá tăng / giảm; rating: sao cao; newest: mới',
          },
          limit: { type: 'integer', description: 'Số sản phẩm, 1 đến 8 (mặc định 6)' },
        },
      },
    },
    {
      name: 'get_product',
      description:
        'Xem chi tiết một sản phẩm: các phân loại (màu, dung lượng) kèm giá và số còn, thông số kỹ thuật, mô tả rút gọn, Flash Sale, vài đánh giá gần đây.',
      parameters: { type: 'object', properties: { ref }, required: ['ref'] },
    },
    {
      name: 'compare_products',
      description:
        'So sánh 2 đến 4 sản phẩm: thông số đặt cạnh nhau, giá, số sao, đã bán. Dùng khi khách hỏi máy nào hơn.',
      parameters: {
        type: 'object',
        properties: { refs: { type: 'array', items: ref, description: '2 đến 4 mã ngắn' } },
        required: ['refs'],
      },
    },
    {
      name: 'get_offers',
      description:
        'Các shop trên sàn cùng bán đúng mẫu sản phẩm này, giá từng shop, shop nào Chính hãng, còn hàng, hàng mới hay cũ. Dùng khi khách hỏi mua ở đâu rẻ, shop nào uy tín.',
      parameters: { type: 'object', properties: { ref }, required: ['ref'] },
    },
    {
      name: 'get_policies',
      description:
        'Chính sách đang áp dụng của sàn: thanh toán, giao hàng, hoàn tất đơn, trả hàng và hoàn tiền, Flash Sale, voucher sàn đang chạy (kể cả mã miễn phí vận chuyển).',
      parameters: { type: 'object', properties: {} },
    },
    {
      name: 'get_my_orders',
      description:
        'Đơn hàng của CHÍNH người đang trò chuyện (tối đa 5 đơn gần nhất): mã đơn, món, trạng thái, mốc thời gian, có trả hàng được không. Dùng khi khách hỏi về đơn của họ.',
      parameters: {
        type: 'object',
        properties: {
          code: {
            type: 'string',
            description: 'Mã đơn khách nêu (nếu có), ví dụ "2611263CQWLY" hoặc "2611263CQWLY-1"',
          },
        },
      },
    },
  ];
}

/** Câu trạng thái hiện cho người dùng khi trợ lý đang chạy công cụ */
export const TOOL_STATUS: Record<string, string> = {
  search_products: 'Đang tìm sản phẩm…',
  get_product: 'Đang xem chi tiết sản phẩm…',
  compare_products: 'Đang so sánh…',
  get_offers: 'Đang so giá giữa các shop…',
  get_policies: 'Đang xem chính sách của sàn…',
  get_my_orders: 'Đang xem đơn hàng của bạn…',
};

const SHOP_ORDER_STATUS: Record<string, string> = {
  PENDING: 'Chờ thanh toán / chờ sàn kiểm tra',
  TO_CONFIRM: 'Chờ shop xác nhận',
  CONFIRMED: 'Shop đã xác nhận, chờ giao cho đơn vị vận chuyển',
  CANCEL_REQUESTED: 'Đang xin hủy, chờ shop trả lời',
  CANCELLED: 'Đã hủy',
  SHIPPING: 'Đang giao',
  DELIVERED: 'Đã giao',
  COMPLETED: 'Hoàn tất',
  RETURNING: 'Giao không thành công, đang hoàn hàng về shop',
  RETURNED: 'Hàng đã hoàn về shop',
  FAILED: 'Giao không thành công',
  INCIDENT: 'Sự cố vận chuyển, sàn đang xử lý',
  INCIDENT_RESOLVED: 'Đã xử lý sự cố vận chuyển',
};

// ----- chạy công cụ -----

export interface ToolContext {
  userId: string;
  refs: RefBook;
  /** Thẻ sản phẩm đã lấy trong lượt này (mã ngắn → thẻ), để gửi cho web */
  cards: Map<string, ProductCard>;
}

const int = (v: unknown, min: number, max: number): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : undefined;
};
const str = (v: unknown, max = 100): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;

/**
 * Chạy công cụ trợ lý gọi. Chỉ đọc, qua đúng các hàm của trang công khai (chỉ hàng đang bán, shop đang hoạt
 * động) và đơn của chính người hỏi. Lỗi trả về dạng { error } để mô hình biết mà nói lại với khách.
 */
@Injectable()
export class AssistantTools {
  private categoriesCache: { at: number; tree: CategoryNode[] } | null = null;

  constructor(
    private readonly catalog: CatalogService,
    private readonly categories: CategoriesService,
    private readonly reviews: ReviewsService,
    private readonly vouchers: VouchersService,
    private readonly orders: OrdersService,
    private readonly settings: SettingsService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Danh mục đang hiện VÀ có hàng đang bán (giữ 5 phút; dùng cho lời dặn và công cụ tìm). Bỏ danh mục trống để
   * mô hình không tìm vào chỗ không có hàng.
   */
  async categoryTree(): Promise<CategoryNode[]> {
    if (!this.categoriesCache || Date.now() - this.categoriesCache.at > 5 * 60_000) {
      const [tree, counts] = await Promise.all([
        this.categories.tree(),
        this.prisma.$queryRaw<Array<{ id: string }>>`
          SELECT DISTINCT p.category_id AS id FROM products p JOIN shops s ON s.id = p.shop_id
          WHERE p.status = 'ACTIVE' AND s.status = 'ACTIVE'`,
      ]);
      const has = new Set(counts.map((c) => c.id));
      const kept = tree
        .map((c) => ({ ...c, children: c.children.filter((x) => has.has(x.id)) }))
        .filter((c) => c.children.length > 0 || has.has(c.id));
      this.categoriesCache = { at: Date.now(), tree: kept };
    }
    return this.categoriesCache.tree;
  }

  async run(call: LlmToolCall, ctx: ToolContext): Promise<Record<string, unknown>> {
    try {
      switch (call.name) {
        case 'search_products':
          return await this.search(call.args, ctx);
        case 'get_product':
          return await this.product(call.args.ref, ctx);
        case 'compare_products':
          return await this.compare(call.args.refs, ctx);
        case 'get_offers':
          return await this.offers(call.args.ref, ctx);
        case 'get_policies':
          return await this.policies();
        case 'get_my_orders':
          return await this.myOrders(call.args.code, ctx);
        default:
          return { error: `Không có công cụ ${call.name}.` };
      }
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 404) return { error: 'Sản phẩm không còn bán hoặc không tồn tại.' };
      throw e;
    }
  }

  /** Thẻ gọn cho mô hình đọc (giá là số đồng) */
  private brief(
    card: ProductCard,
    ctx: ToolContext,
    /** Thông số chính (do shop nhập), để mô hình nêu lợi ích có căn cứ mà không phải gọi thêm get_product */
    specs?: Record<string, string>,
  ): Record<string, unknown> {
    const ref = ctx.refs.product(card.id, card.name);
    ctx.cards.set(ref, card);
    return {
      ref,
      name: card.name,
      price: card.minPrice,
      ...(card.maxPrice !== card.minPrice && { maxPrice: card.maxPrice }),
      ...(card.originalPrice &&
        card.originalPrice > card.minPrice && { originalPrice: card.originalPrice }),
      ...(card.flash && {
        flashSalePrice: card.flash.price,
        flashSaleEnds: vnDateTime(card.flash.endAt),
      }),
      rating: card.ratingAvg,
      ratingCount: card.ratingCount,
      sold: card.soldCount,
      inStock: card.inStock,
      shop: card.shop.name,
      officialShop: card.shop.official,
      shipsFrom: card.shop.location,
      ...(card.option1Values.length > 0 && { [card.option1Name ?? 'options']: card.option1Values }),
      ...(specs && Object.keys(specs).length > 0 && { sellerText: { specs } }),
    };
  }

  /** Thông số chính của các sản phẩm trong kết quả tìm, một câu truy vấn cho cả trang */
  private async keySpecs(ids: string[]): Promise<Map<string, Record<string, string>>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, specs: true, description: true },
    });
    return new Map(
      rows.map((r) => {
        const stored = Array.isArray(r.specs) ? (r.specs as unknown as ProductSpec[]) : [];
        const list = stored.length > 0 ? stored : parseDescriptionSpecs(r.description);
        return [
          r.id,
          Object.fromEntries(list.slice(0, KEY_SPECS).map((s) => [s.label, clip(s.value, 60)])),
        ];
      }),
    );
  }

  private async search(args: Record<string, unknown>, ctx: ToolContext) {
    const tree = await this.categoryTree();
    const slug = str(args.category);
    const category = slug
      ? tree.flatMap((c) => [c, ...c.children]).find((c) => c.slug === slug)
      : undefined;
    const brand = str(args.brand, 40);
    const query = [str(args.query), brand].filter(Boolean).join(' ') || undefined;
    const limit = int(args.limit, 1, 8) ?? 6;
    const sort = SORTS.find((s) => s === args.sort);
    const q = {
      q: query,
      categoryId: category?.id,
      minPrice: int(args.minPrice, 0, 1_000_000_000),
      maxPrice: int(args.maxPrice, 0, 1_000_000_000),
      minRating:
        typeof args.minRating === 'number' ? Math.min(5, Math.max(1, args.minRating)) : undefined,
      sort: sort ?? (query ? 'relevance' : 'best_selling'),
      page: 1,
      pageSize: limit,
    } as ProductSearchQuery;
    const page = await this.catalog.search(q);
    const specs = await this.keySpecs(page.items.map((c) => c.id));
    return {
      total: page.total,
      ...(page.search?.corrected && { correctedQuery: page.search.corrected }),
      ...(page.search?.relaxed && { note: page.search.relaxed }),
      ...(slug &&
        !category && { warning: `Không có danh mục "${slug}", đã tìm trên mọi danh mục.` }),
      products: page.items.map((c) => this.brief(c, ctx, specs.get(c.id))),
    };
  }

  /** Thông tin chi tiết gọn: phần chữ do seller viết nằm trong `sellerText`, chỉ là dữ liệu */
  private detail(p: ProductDetail, ctx: ToolContext) {
    const ref = ctx.refs.product(p.id, p.name);
    const variants = p.variants.slice(0, 16).map((v) => ({
      option: [v.option1Value, v.option2Value].filter(Boolean).join(' / ') || 'Mặc định',
      price: v.price,
      ...(v.originalPrice && v.originalPrice > v.price && { originalPrice: v.originalPrice }),
      available: v.available,
    }));
    const flash = p.flashSale?.running
      ? {
          flashSale: {
            endsAt: vnDateTime(p.flashSale.endAt),
            perUserLimit: p.flashSale.perUserLimit,
            variants: p.flashSale.variants.map((fv) => {
              const v = p.variants.find((x) => x.id === fv.variantId);
              return {
                option:
                  [v?.option1Value, v?.option2Value].filter(Boolean).join(' / ') || 'Mặc định',
                flashPrice: fv.flashPrice,
                remaining: fv.remaining,
              };
            }),
          },
        }
      : {};
    return {
      ref,
      name: p.name,
      category: p.category.parent
        ? `${p.category.parent.name} › ${p.category.name}`
        : p.category.name,
      ...(p.brand && { brand: p.brand.name }),
      shop: p.shop.name,
      officialShop: p.shop.official,
      ...(p.shop.vacation && { shopOnVacation: 'Shop đang tạm nghỉ, chưa đặt được' }),
      ...(p.shop.freeShip && { shopFreeShipFrom: p.shop.freeShip.minOrder }),
      priceFrom: p.minPrice,
      priceTo: p.maxPrice,
      rating: p.ratingAvg,
      ratingCount: p.ratingCount,
      sold: p.soldCount,
      variants,
      ...flash,
      sellerText: {
        // Seller chỉ viết thông số trong mô tả thì đọc từ đó
        specs: Object.fromEntries(
          (p.specs.length > 0 ? p.specs : parseDescriptionSpecs(p.description))
            .slice(0, 30)
            .map((s) => [s.label, s.value]),
        ),
        description: descriptionExcerpt(p.description),
      },
    };
  }

  private async product(refArg: unknown, ctx: ToolContext) {
    const id = ctx.refs.productId(refArg);
    if (!id) return { error: 'Mã sản phẩm không đúng. Hãy tìm lại bằng search_products.' };
    const [p, reviews] = await Promise.all([
      this.catalog.product(id),
      this.reviews.forProduct(id, { page: 1, pageSize: 4 } as never).catch(() => null),
    ]);
    const cards = await this.catalog.activeCards([id]);
    if (cards[0]) ctx.cards.set(ctx.refs.product(id, p.name), cards[0]);
    return {
      ...this.detail(p, ctx),
      recentReviews: (reviews?.items ?? []).map((r) => ({
        stars: r.rating,
        ...(r.variantName && { option: r.variantName }),
        buyerText: clip(r.content, 220),
      })),
    };
  }

  private async compare(refsArg: unknown, ctx: ToolContext) {
    const refs = Array.isArray(refsArg) ? refsArg.slice(0, 4) : [];
    const ids = [
      ...new Set(refs.map((r) => ctx.refs.productId(r)).filter((x): x is string => !!x)),
    ];
    if (ids.length < 2) return { error: 'Cần ít nhất 2 mã sản phẩm hợp lệ để so sánh.' };
    const details = await Promise.all(ids.map((id) => this.catalog.product(id).catch(() => null)));
    const live = details.filter((d): d is ProductDetail => d !== null);
    for (const c of await this.catalog.activeCards(live.map((d) => d.id))) {
      ctx.cards.set(ctx.refs.product(c.id, c.name), c);
    }
    return {
      products: live.map((p) => {
        const { sellerText, ...rest } = this.detail(p, ctx);
        return { ...rest, sellerText: { specs: sellerText.specs } };
      }),
      ...(live.length < ids.length && {
        note: 'Có sản phẩm không còn bán nên đã bỏ khỏi bảng so sánh.',
      }),
    };
  }

  private async offers(refArg: unknown, ctx: ToolContext) {
    const id = ctx.refs.productId(refArg);
    if (!id) return { error: 'Mã sản phẩm không đúng. Hãy tìm lại bằng search_products.' };
    const listings = await this.catalog.sellers(id);
    if (listings.length === 0) {
      return { note: 'Chỉ có một shop bán mẫu này trên sàn.', offers: [] };
    }
    return {
      offers: listings.map((l) => ({
        ...this.brief(l, ctx),
        used: l.used,
        bestPrice: l.bestPrice,
        isAskedProduct: l.current,
      })),
    };
  }

  private async policies() {
    const s = (k: string) => this.settings.get(k);
    const [
      paymentMinutes,
      confirmHours,
      handoverHours,
      completeDays,
      returnResponseHours,
      returnShipDays,
      reviewDays,
      flashLimit,
      platform,
    ] = await Promise.all([
      s(MarketSetting.paymentMinutes),
      s(MarketSetting.confirmHours),
      s(MarketSetting.handoverHours),
      s(MarketSetting.completeDays),
      s(MarketSetting.returnResponseHours),
      s(MarketSetting.returnShipDays),
      s(MarketSetting.reviewDays),
      s(MarketSetting.flashSalePerUserLimit),
      this.vouchers.publicPlatformList(),
    ]);
    return {
      payment: {
        methods: [
          'VNPay (trả trước)',
          'COD (trả tiền khi nhận hàng, chỉ khi mọi shop trong đơn đều nhận COD)',
        ],
        prepaidDeadlineMinutes: paymentMinutes,
        note: 'Đơn giá trị lớn có thể được sàn kiểm tra trước khi shop xử lý; quá hạn kiểm tra thì đơn tự hủy và hoàn tiền nếu đã trả.',
      },
      shipping: {
        carrier: 'Giao Hàng Nhanh (GHN), phí tính theo khối lượng và địa chỉ, mỗi shop một kiện',
        shopConfirmWithinHours: confirmHours,
        handoverToCarrierWithinHours: handoverHours,
      },
      afterDelivery: {
        autoCompleteAfterDays: completeDays,
        note: `Sau khi giao, người mua bấm "Đã nhận hàng" hoặc đơn tự hoàn tất sau ${completeDays} ngày.`,
      },
      returns: {
        window: `Gửi yêu cầu trả hàng trước khi đơn hoàn tất (trong ${completeDays} ngày kể từ khi giao).`,
        acceptedReasons: [
          'Hàng lỗi, không hoạt động',
          'Hư hỏng, bể vỡ',
          'Giao sai mẫu, màu, dung lượng',
          'Thiếu hàng hoặc phụ kiện',
          'Không đúng mô tả',
          'Hàng giả',
        ],
        notAccepted: 'Không nhận trả hàng vì đổi ý.',
        evidence: 'Cần mô tả và 1 đến 6 ảnh bằng chứng.',
        shopRespondWithinHours: returnResponseHours,
        returnShipping: `Sàn tạo vận đơn trả hàng GHN và chịu phí; người mua giao hàng trả trong ${returnShipDays} ngày.`,
        disputes: 'Shop từ chối thì người mua khiếu nại, sàn phân xử.',
      },
      reviews: { reviewWithinDays: reviewDays },
      flashSale: {
        perUserLimitPerOption: flashLimit,
        note: 'Giá Flash áp cho cả dòng hàng nếu còn đủ suất và chưa vượt giới hạn mỗi người.',
      },
      platformVouchers: platform.slice(0, 8).map((v) => ({
        code: v.code,
        name: v.name,
        type:
          v.discountType === 'SHIPPING'
            ? 'Miễn phí vận chuyển'
            : v.discountType === 'PERCENT'
              ? 'Giảm theo %'
              : 'Giảm số tiền',
        value: v.value,
        ...(v.maxDiscount && { maxDiscount: v.maxDiscount }),
        minOrder: v.minOrder,
        endsAt: vnDateTime(v.endAt),
      })),
    };
  }

  /** Đơn của chính người hỏi: chỉ mã, món, trạng thái, mốc thời gian (không gửi tên, điện thoại, địa chỉ, tiền) */
  private async myOrders(codeArg: unknown, ctx: ToolContext) {
    const code = str(codeArg, 30)?.toUpperCase();
    const page = await this.orders.buyerList(ctx.userId, {
      tab: 'ALL',
      page: 1,
      pageSize: code ? 20 : 5,
    } as never);
    const shopOrders = page.items
      .flatMap((o) => o.shopOrders.map((so) => ({ o, so })))
      .filter(({ o, so }) => !code || so.code === code || o.code === code)
      .slice(0, 5);
    if (shopOrders.length === 0) {
      return {
        orders: [],
        note: code ? `Không thấy đơn ${code} trong tài khoản này.` : 'Bạn chưa có đơn hàng nào.',
      };
    }
    return {
      orders: shopOrders.map(({ o, so }) => ({
        ref: ctx.refs.order(o.id, so.code),
        code: so.code,
        shop: so.shop.name,
        status: SHOP_ORDER_STATUS[so.status] ?? so.status,
        placedAt: vnDateTime(o.createdAt),
        items: so.items.map(
          (i) =>
            `${clip(i.productName, 60)}${i.variantName ? ` (${i.variantName})` : ''} x${i.quantity}`,
        ),
        paymentMethod: o.paymentMethod === 'COD' ? 'COD' : 'VNPay',
        ...(so.deliveredAt && { deliveredAt: vnDateTime(so.deliveredAt) }),
        ...(so.completeBefore &&
          so.status === 'DELIVERED' && { autoCompleteAt: vnDateTime(so.completeBefore) }),
        ...(so.cancelReason && { cancelReason: so.cancelReason }),
        canRequestReturn: so.canRequestReturn,
        ...(so.returnRequest && {
          returnRequest: { code: so.returnRequest.code, status: so.returnRequest.status },
        }),
      })),
    };
  }
}
