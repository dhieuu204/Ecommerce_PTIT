import { Injectable } from '@nestjs/common';
import { AppError, SettingsService, writeAudit, type AuthUser } from '@san/nest-common';
import type { Page } from '@san/shared';
import { PRODUCT_CARD_INCLUDE, toProductCard, type ProductCard } from '../catalog/catalog.service';
import { AppConfig } from '../config';
import { NotificationsService } from '../notifications/notifications.service';
import { vnTime } from '../notifications/notifier.service';
import { PrismaService } from '../prisma.service';
import { requireSellerShop } from '../products/seller-shop';
import { MarketSetting } from '../settings';
import type {
  FlashSaleListQuery,
  ModerateFlashItemDto,
  RegisterFlashSaleDto,
} from './dto/flash-sale.dto';
import { FlashHoursService } from './flash-hours.service';
import { slotAt, slotStarting, upcomingSlots, type HoursOf, type Slot } from './slots';

/** Một khung Flash Sale */
export interface FlashSlotView {
  startAt: Date;
  endAt: Date;
  /** Đang chạy (false = sắp tới) */
  running: boolean;
  /** Số sản phẩm đang bán được trong khung */
  productCount: number;
}

/** Khung Flash Sale ở Kênh người bán: thêm số sản phẩm shop đã đăng ký, khung đã bắt đầu thì khóa */
export interface SellerFlashSlot extends FlashSlotView {
  myProductCount: number;
  /** Đã bắt đầu: không sửa, không bỏ đăng ký được */
  locked: boolean;
}

/** Trang Flash Sale của shop: luật đang áp dụng và các khung */
export interface SellerFlashOverview {
  rules: {
    /** Giá Flash thấp hơn giá bán ít nhất bao nhiêu % */
    minDiscountPercent: number;
    /** Mỗi người mua tối đa bao nhiêu món giá Flash mỗi phân loại */
    perUserLimit: number;
  };
  slots: SellerFlashSlot[];
}

/** Thẻ sản phẩm trong khu Flash Sale: thêm giá Flash thấp nhất và số suất của cả sản phẩm */
export interface FlashSaleCard extends ProductCard {
  flashSale: {
    /** Giá Flash thấp nhất và giá gạch ngang của chính phân loại đó */
    flashPrice: number;
    originalPrice: number;
    quantity: number;
    sold: number;
  };
}

/** Sản phẩm shop đã đăng ký trong một khung */
export interface SellerFlashProduct {
  productId: string;
  name: string;
  image: string | null;
  /** ACTIVE: đang bán; khác = đã ẩn/bị gỡ, không bán giá Flash */
  status: string;
  /** Lý do sàn gỡ khỏi khung này (FLS-05); null = đang tham gia */
  removedReason: string | null;
  variants: Array<{
    variantId: string;
    variantName: string;
    /** Giá bán thường hiện tại và số còn bán được */
    price: number;
    available: number;
    flashPrice: number;
    quantity: number;
    sold: number;
  }>;
}

/** Sản phẩm trong một khung ở trang quản trị (FLS-05) */
export interface AdminFlashProduct extends SellerFlashProduct {
  shop: { id: string; name: string; ownerId: string };
  removedAt: Date | null;
}

export const variantName = (v: { option1Value: string; option2Value: string }) =>
  [v.option1Value, v.option2Value].filter(Boolean).join(', ');

const invalid = (fields: Record<string, string>) =>
  new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu chưa hợp lệ.', { fields });

/** Dòng đăng ký còn bán được: sàn chưa gỡ, sản phẩm, shop đang bán và phân loại chưa bị bỏ */
const SELLABLE = {
  removedAt: null,
  variant: { active: true },
  product: { status: 'ACTIVE', shop: { status: 'ACTIVE' } },
} as const;

/** Giờ bắt đầu phải đúng một khung */
export function slotOrFail(startAt: string, hours: HoursOf): Slot {
  const slot = slotStarting(new Date(startAt), hours);
  if (!slot) throw invalid({ startAt: 'Không có khung Flash Sale bắt đầu lúc này.' });
  return slot;
}

/**
 * Flash Sale (FLS-01, FLS-03): khung giờ cố định mỗi ngày, shop tự đăng ký phân loại kèm giá Flash và số suất,
 * hệ thống tự kiểm luật (docs/phan-tich/16). Giá Flash áp vào giỏ và đơn ở flash-pricing.ts.
 */
@Injectable()
export class FlashSalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly hours: FlashHoursService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Khung đang chạy và các khung sắp tới, kèm số sản phẩm mỗi khung */
  async slots(now = new Date()): Promise<FlashSlotView[]> {
    const list = upcomingSlots(now, await this.hours.hours(), this.config.flashSaleDaysAhead);
    const counts = await this.productCounts(list, {});
    return list.map((s) => this.slotView(s, now, counts));
  }

  /** Các khung cho trang Flash Sale của shop: đang chạy (đã khóa) và sắp tới */
  async sellerSlots(user: AuthUser, now = new Date()): Promise<SellerFlashOverview> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const list = upcomingSlots(now, await this.hours.hours(), this.config.flashSaleDaysAhead);
    const [all, mine, minDiscountPercent, perUserLimit] = await Promise.all([
      this.productCounts(list, {}),
      this.productCounts(list, { shopId: shop.id }),
      this.settings.get(MarketSetting.flashSaleMinDiscount),
      this.settings.get(MarketSetting.flashSalePerUserLimit),
    ]);
    return {
      rules: { minDiscountPercent, perUserLimit },
      slots: list.map((s) => ({
        ...this.slotView(s, now, all),
        myProductCount: mine.get(s.startAt.getTime()) ?? 0,
        locked: s.startAt <= now,
      })),
    };
  }

  /** Sản phẩm của một khung (mặc định khung đang chạy): giảm nhiều trước, hết suất xếp cuối */
  async list(q: FlashSaleListQuery, now = new Date()): Promise<Page<FlashSaleCard>> {
    const hours = await this.hours.hours();
    const slot = q.startAt ? slotOrFail(q.startAt, hours) : slotAt(now, hours);
    const rows = await this.prisma.flashSaleItem.findMany({
      where: { startAt: slot.startAt, ...SELLABLE },
      include: { variant: { select: { price: true, originalPrice: true } } },
    });
    const byProduct = new Map<
      string,
      { flashPrice: number; originalPrice: number; quantity: number; sold: number; off: number }
    >();
    for (const r of rows) {
      // Shop đã hạ giá bán xuống dưới giá Flash: dòng này bán giá thường (giống flash-pricing.ts)
      if (r.flashPrice >= r.variant.price) continue;
      const original = r.variant.originalPrice ?? r.variant.price;
      const g = byProduct.get(r.productId) ?? {
        flashPrice: r.flashPrice,
        originalPrice: original,
        quantity: 0,
        sold: 0,
        off: 0,
      };
      if (r.flashPrice < g.flashPrice) {
        g.flashPrice = r.flashPrice;
        g.originalPrice = original;
      }
      g.quantity += r.quantity;
      g.sold += r.sold;
      g.off = Math.max(g.off, 1 - r.flashPrice / r.variant.price);
      byProduct.set(r.productId, g);
    }
    const ordered = [...byProduct.entries()].sort(
      ([, a], [, b]) =>
        Number(a.sold >= a.quantity) - Number(b.sold >= b.quantity) || b.off - a.off,
    );
    const pageIds = ordered.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
    const products = await this.prisma.product.findMany({
      where: { id: { in: pageIds.map(([id]) => id) } },
      include: PRODUCT_CARD_INCLUDE,
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    const items = pageIds.map(([id, g]) => ({
      ...toProductCard(byId.get(id)!),
      flashSale: {
        flashPrice: g.flashPrice,
        originalPrice: g.originalPrice,
        quantity: g.quantity,
        sold: g.sold,
      },
    }));
    return { items, total: ordered.length, page: q.page, pageSize: q.pageSize };
  }

  // ----- Kênh người bán -----

  /** Sản phẩm shop đã đăng ký trong một khung */
  async sellerList(user: AuthUser, startAt: string): Promise<SellerFlashProduct[]> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const slot = slotOrFail(startAt, await this.hours.hours());
    return this.productsOf({ shopId: shop.id, startAt: slot.startAt });
  }

  private async productsOf(where: {
    shopId?: string;
    startAt: Date;
  }): Promise<AdminFlashProduct[]> {
    const rows = await this.prisma.flashSaleItem.findMany({
      where,
      include: {
        variant: true,
        product: {
          select: {
            id: true,
            name: true,
            status: true,
            images: { select: { url: true, option1Value: true }, orderBy: { sort: 'asc' } },
            shop: { select: { id: true, name: true, ownerId: true } },
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const out = new Map<string, AdminFlashProduct>();
    for (const r of rows) {
      let p = out.get(r.productId);
      if (!p) {
        const img = r.product.images.find((i) => i.option1Value === null) ?? r.product.images[0];
        p = {
          productId: r.productId,
          name: r.product.name,
          image: img?.url ?? null,
          status: r.product.status,
          removedReason: r.removedAt ? (r.removedReason ?? '') : null,
          removedAt: r.removedAt,
          shop: { ...r.product.shop, name: r.product.shop.name ?? '' },
          variants: [],
        };
        out.set(r.productId, p);
      }
      p.variants.push({
        variantId: r.variantId,
        variantName: variantName(r.variant),
        price: r.variant.price,
        available: Math.max(0, r.variant.stock - r.variant.reserved),
        flashPrice: r.flashPrice,
        quantity: r.quantity,
        sold: r.sold,
      });
    }
    return [...out.values()];
  }

  /**
   * Đăng ký hoặc sửa một sản phẩm trong một khung (FLS-01). Luật: shop đang hoạt động, khung là giờ bắt đầu
   * hợp lệ chưa tới và trong số ngày được đăng ký trước, sản phẩm của shop đang bán, mỗi phân loại giá Flash
   * thấp hơn giá bán ít nhất `flash_sale_min_discount_percent` %, số suất không vượt số còn bán được.
   */
  async register(
    user: AuthUser,
    dto: RegisterFlashSaleDto,
    now = new Date(),
  ): Promise<SellerFlashProduct[]> {
    const shop = await requireSellerShop(this.prisma, user.id);
    if (shop.status !== 'ACTIVE') {
      throw new AppError(
        409,
        'SHOP_NOT_ACTIVE',
        'Shop đang bị đình chỉ nên chưa đăng ký Flash Sale được.',
      );
    }
    this.openSlotOrFail(dto.startAt, await this.hours.hours(), now);
    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, shopId: shop.id },
      include: { variants: true },
    });
    if (!product) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy sản phẩm của shop.');
    if (product.status !== 'ACTIVE') {
      throw invalid({ productId: 'Chỉ đăng ký được sản phẩm đang bán.' });
    }
    const minOff = await this.settings.get(MarketSetting.flashSaleMinDiscount);
    const seen = new Set<string>();
    const errors: Record<string, string> = {};
    dto.variants.forEach((d, i) => {
      const v = product.variants.find((x) => x.id === d.variantId && x.active);
      if (!v) {
        errors[`variants.${i}.variantId`] = 'Phân loại không thuộc sản phẩm này hoặc đã ngừng bán.';
        return;
      }
      if (seen.has(v.id)) {
        errors[`variants.${i}.variantId`] = 'Phân loại bị chọn hai lần.';
        return;
      }
      seen.add(v.id);
      const maxPrice = Math.floor((v.price * (100 - minOff)) / 100);
      if (d.flashPrice < this.config.priceMin) {
        errors[`variants.${i}.flashPrice`] =
          `Giá Flash thấp nhất là ${this.config.priceMin.toLocaleString('vi-VN')}đ.`;
      } else if (d.flashPrice > maxPrice) {
        errors[`variants.${i}.flashPrice`] =
          `Giá Flash phải thấp hơn giá bán ít nhất ${minOff}% (tối đa ${maxPrice.toLocaleString('vi-VN')}đ).`;
      }
      const available = Math.max(0, v.stock - v.reserved);
      if (d.quantity > available) {
        errors[`variants.${i}.quantity`] = available
          ? `Số suất không vượt số còn bán được (${available}).`
          : 'Phân loại này đã hết hàng.';
      }
    });
    if (Object.keys(errors).length) throw invalid(errors);

    await this.prisma.$transaction(async (tx) => {
      // Admin đang đổi khung giờ thì chờ; đổi xong mà khung này bị bỏ thì báo lỗi
      const slot = this.openSlotOrFail(dto.startAt, await this.hours.lockForRegister(tx), now);
      const removed = await tx.flashSaleItem.findFirst({
        where: { productId: product.id, startAt: slot.startAt, removedAt: { not: null } },
        select: { removedReason: true },
      });
      if (removed) {
        throw new AppError(
          409,
          'FLASH_SALE_REMOVED',
          `Sàn đã gỡ sản phẩm này khỏi khung. Lý do: ${removed.removedReason ?? ''}`,
        );
      }
      await tx.flashSaleItem.deleteMany({
        where: {
          productId: product.id,
          startAt: slot.startAt,
          variantId: { notIn: dto.variants.map((d) => d.variantId) },
        },
      });
      for (const d of dto.variants) {
        await tx.flashSaleItem.upsert({
          where: { variantId_startAt: { variantId: d.variantId, startAt: slot.startAt } },
          create: {
            shopId: shop.id,
            productId: product.id,
            variantId: d.variantId,
            startAt: slot.startAt,
            endAt: slot.endAt,
            flashPrice: d.flashPrice,
            quantity: d.quantity,
          },
          update: { flashPrice: d.flashPrice, quantity: d.quantity },
        });
      }
    });
    return this.sellerList(user, dto.startAt);
  }

  /** Bỏ cả sản phẩm khỏi một khung chưa bắt đầu */
  async remove(
    user: AuthUser,
    productId: string,
    startAt: string,
    now = new Date(),
  ): Promise<SellerFlashProduct[]> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const slot = this.openSlotOrFail(startAt, await this.hours.hours(), now);
    await this.prisma.flashSaleItem.deleteMany({
      where: { shopId: shop.id, productId, startAt: slot.startAt, removedAt: null },
    });
    return this.sellerList(user, startAt);
  }

  // ----- Quản trị (FLS-05) -----

  /** Mọi sản phẩm đăng ký trong một khung, kể cả sản phẩm đã gỡ */
  async adminList(startAt: string): Promise<AdminFlashProduct[]> {
    return this.productsOf({ startAt: slotOrFail(startAt, await this.hours.hours()).startAt });
  }

  /**
   * Gỡ một sản phẩm khỏi khung đang chạy hoặc sắp tới: hết bán giá Flash ngay, giá thường vẫn bán. Đơn đã đặt
   * giữ nguyên giá. Shop không đăng ký lại sản phẩm đó vào khung này được. Báo chủ shop, ghi nhật ký.
   */
  async moderate(
    admin: AuthUser,
    action: 'REMOVE' | 'RESTORE',
    dto: ModerateFlashItemDto,
    now = new Date(),
  ): Promise<AdminFlashProduct[]> {
    const slot = slotOrFail(dto.startAt, await this.hours.hours());
    if (slot.endAt <= now) {
      throw new AppError(409, 'FLASH_SALE_ENDED', 'Khung Flash Sale này đã kết thúc.');
    }
    const remove = action === 'REMOVE';
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.flashSaleItem.findFirst({
        where: { productId: dto.productId, startAt: slot.startAt },
        include: {
          product: { select: { name: true, shop: { select: { ownerId: true } } } },
        },
      });
      if (!row) throw new AppError(404, 'NOT_FOUND', 'Sản phẩm không có trong khung này.');
      if (row.product.shop.ownerId === admin.id) {
        throw new AppError(
          403,
          'SELF_MODERATION_FORBIDDEN',
          'Bạn không thể tự xử lý sản phẩm của shop mình.',
        );
      }
      const { count } = await tx.flashSaleItem.updateMany({
        where: {
          productId: dto.productId,
          startAt: slot.startAt,
          removedAt: remove ? null : { not: null },
        },
        data: remove
          ? { removedAt: now, removedReason: dto.reason }
          : { removedAt: null, removedReason: null },
      });
      if (count === 0) {
        throw remove
          ? new AppError(409, 'ALREADY_REMOVED', 'Sản phẩm này đã bị gỡ khỏi khung.')
          : new AppError(409, 'NOT_REMOVED', 'Sản phẩm này không bị gỡ.');
      }
      await writeAudit(tx, {
        actor: admin,
        action: remove ? 'REMOVE_FLASH_ITEM' : 'RESTORE_FLASH_ITEM',
        targetType: 'PRODUCT',
        targetId: dto.productId,
        reason: dto.reason,
        before: { slot: slot.startAt, removed: !remove },
        after: { slot: slot.startAt, removed: remove },
      });
      await this.notifications.notify(tx, {
        userId: row.product.shop.ownerId,
        type: 'SHOP_FLASH_REMOVED',
        title: remove ? 'Sản phẩm bị gỡ khỏi Flash Sale' : 'Sản phẩm được trả lại Flash Sale',
        content: remove
          ? `"${row.product.name}" bị gỡ khỏi khung ${vnTime(slot.startAt)}. Lý do: ${dto.reason}`
          : `"${row.product.name}" được trả lại khung ${vnTime(slot.startAt)}.`,
        link: '/kenh-nguoi-ban/flash-sale',
      });
    });
    return this.adminList(dto.startAt);
  }

  // ----- nội bộ -----

  private slotView(s: Slot, now: Date, counts: Map<number, number>): FlashSlotView {
    return {
      startAt: s.startAt,
      endAt: s.endAt,
      running: s.startAt <= now,
      productCount: counts.get(s.startAt.getTime()) ?? 0,
    };
  }

  /** Số sản phẩm còn bán được trong mỗi khung (khóa: giờ bắt đầu) */
  private async productCounts(
    list: Slot[],
    where: { shopId?: string },
  ): Promise<Map<number, number>> {
    if (!list.length) return new Map();
    const rows = await this.prisma.flashSaleItem.findMany({
      where: { ...where, startAt: { in: list.map((s) => s.startAt) }, ...SELLABLE },
      select: { startAt: true, productId: true },
      distinct: ['startAt', 'productId'],
    });
    const out = new Map<number, number>();
    for (const r of rows) out.set(r.startAt.getTime(), (out.get(r.startAt.getTime()) ?? 0) + 1);
    return out;
  }

  /** Khung còn sửa được: chưa bắt đầu và trong số ngày được đăng ký trước */
  private openSlotOrFail(startAt: string, hours: HoursOf, now: Date): Slot {
    const slot = slotOrFail(startAt, hours);
    if (slot.startAt <= now) {
      throw new AppError(
        409,
        'FLASH_SALE_STARTED',
        'Khung Flash Sale này đã bắt đầu, không sửa được nữa.',
      );
    }
    const last = now.getTime() + this.config.flashSaleDaysAhead * 86_400_000;
    if (slot.startAt.getTime() > last) {
      throw invalid({
        startAt: `Chỉ đăng ký được các khung trong ${this.config.flashSaleDaysAhead} ngày tới.`,
      });
    }
    return slot;
  }
}
