import { Injectable } from '@nestjs/common';
import { AppError, EventBus, SettingsService, type AuthUser } from '@san/nest-common';
import { ORDER_PLACED, type BuyerHistory } from '@san/shared';
import { randomInt, randomUUID } from 'node:crypto';
import { lineCommissions, pickClick } from '../affiliates/commission';
import { AppConfig } from '../config';
import {
  activeOffers,
  boughtByBuyer,
  priceLine,
  type LineFlash,
} from '../flash-sales/flash-pricing';
import { Notifier } from '../notifications/notifier.service';
import { PrismaService } from '../prisma.service';
import { MarketSetting } from '../settings';
import {
  freeShipView,
  isOnVacation,
  POLICY_SELECT,
  shopShippingDiscount,
  type FreeShipView,
} from '../shops/shop-policy';
import { UserClient, type BuyerAddress } from '../clients/user.client';
import { saveTypedVouchers } from '../vouchers/voucher-wallet.service';
import type { Prisma, Voucher } from '../../generated/prisma';
import type { PreviewCheckoutDto } from './dto/checkout.dto';
import {
  applyPlatformVoucher,
  itemDiscounts,
  shippingVoucherDiscount,
  splitShippingDiscount,
  voucherDiscount,
} from './pricing';
import { ShippingFeeService, type ShippingQuote } from './shipping-fee.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

type Db = Prisma.TransactionClient | PrismaService;

export type LineState =
  'OK' | 'NOT_ENOUGH_STOCK' | 'OUT_OF_STOCK' | 'UNAVAILABLE' | 'OWN_PRODUCT' | 'SHOP_ON_VACATION';

/** Một dòng hàng trong bản xem trước */
export interface CheckoutLine {
  cartItemId: string;
  variantId: string;
  productId: string;
  productName: string;
  /** Ví dụ "Đen, 128GB"; '' nếu không phân loại */
  variantName: string;
  image: string | null;
  /** Giá Flash Sale khi đang áp (FLS-02), không thì giá bán */
  price: number;
  originalPrice: number | null;
  /** Phân loại đang Flash Sale: đang áp cho dòng này (itemId) hay vì sao không; null = không có */
  flash: LineFlash | null;
  quantity: number;
  /** Khối lượng 1 sản phẩm (gram) */
  weight: number;
  lineTotal: number;
  /** Số còn bán được */
  available: number;
  state: LineState;
}

/** Một voucher buyer chọn được ở checkout */
export interface VoucherOption {
  code: string;
  name: string;
  discountType: 'AMOUNT' | 'PERCENT' | 'SHIPPING';
  value: number;
  maxDiscount: number | null;
  minOrder: number;
  endAt: Date;
  /** Số tiền sẽ giảm nếu áp (0 khi chưa đủ điều kiện) */
  discount: number;
  eligible: boolean;
  /** Vì sao chưa dùng được, ví dụ "Mua thêm 50.000đ để dùng mã này" */
  reason: string | null;
  /** Đã có trong kho voucher (VCH-05). Chỉ voucher đã lưu được tự áp; chưa lưu thì web hiện "Lưu và dùng" */
  saved: boolean;
}

export interface AppliedVoucher {
  voucherId: string;
  code: string;
  name: string;
  discount: number;
}

export interface CheckoutShop {
  shop: { id: string; name: string; logoUrl: string | null };
  items: CheckoutLine[];
  subtotal: number;
  shopVoucher: AppliedVoucher | null;
  /** Voucher đang chạy của shop (dùng được hoặc chưa) */
  vouchers: VoucherOption[];
  shopDiscount: number;
  shippingFee: number;
  /** GHN: giá GHN; FALLBACK: GHN lỗi, phí dự phòng; FIXED: chưa nối GHN, phí cố định */
  shippingFeeSource: ShippingQuote['source'];
  platformDiscount: number;
  /** Phần mã miễn phí vận chuyển của đơn con này (VCH-04, sàn chịu) */
  shippingDiscount: number;
  /** Phần phí ship shop chịu (SHP-10) */
  shopShippingDiscount: number;
  /** Điều kiện miễn phí ship của shop; null khi shop không bật */
  freeShip: FreeShipView | null;
  /** Buyer trả cho shop này */
  total: number;
}

export interface CheckoutAddress {
  id: string;
  receiverName: string;
  phone: string;
  provinceId: number;
  districtId: number;
  wardCode: string;
  provinceName: string;
  /** Địa chỉ đầy đủ */
  fullAddress: string;
}

export interface CheckoutProblem {
  cartItemId: string | null;
  message: string;
}

export interface VoucherError {
  /** null = voucher sàn */
  shopId: string | null;
  code: string;
  message: string;
}

/** Bản xem trước (chưa có mã phiên) */
export interface CheckoutData {
  /** VNPAY: trả trước; COD: thanh toán khi nhận hàng */
  paymentMethod: 'VNPAY' | 'COD';
  /** Mọi shop trong đơn đều nhận COD (COD-01) */
  codAvailable: boolean;
  address: CheckoutAddress;
  shops: CheckoutShop[];
  platformVoucher: AppliedVoucher | null;
  platformVouchers: VoucherOption[];
  /** Mã miễn phí vận chuyển đang áp (VCH-04) và các mã đang chạy */
  shippingVoucher: AppliedVoucher | null;
  shippingVouchers: VoucherOption[];
  subtotal: number;
  shopDiscount: number;
  platformDiscount: number;
  shippingFee: number;
  /** Tổng phần giảm phí vận chuyển của mã sàn */
  shippingDiscount: number;
  /** Tổng phần phí ship các shop chịu (SHP-10) */
  shopShippingDiscount: number;
  total: number;
  /** Dòng hết hàng, không còn bán, vượt tồn... phải sửa giỏ trước khi đặt */
  problems: CheckoutProblem[];
  /** Mã voucher không áp được (không làm hỏng cả bản xem trước) */
  voucherErrors: VoucherError[];
  canPlace: boolean;
}

export interface CheckoutPreview extends CheckoutData {
  /** Mã phiên: gửi kèm khi đặt hàng; gửi lại cùng mã thì trả đơn đã tạo */
  checkoutId: string;
  expiresAt: Date;
}

/** Lựa chọn của buyer lưu trong checkouts.input (đã đầy đủ: mỗi shop có mã hoặc null) */
interface CheckoutInput {
  itemIds: string[];
  addressId: string;
  shopVouchers: Record<string, string | null>;
  platformVoucherCode: string | null;
  /** Bản xem trước cũ (trước VCH-04) không có trường này: coi như tự chọn */
  shippingVoucherCode?: string | null;
  paymentMethod: 'VNPAY' | 'COD';
}

/** Đầu vào của bước tính: undefined = tự chọn voucher giảm nhiều nhất */
interface ComputeInput {
  itemIds: string[];
  shopVouchers?: Record<string, string | null>;
  autoShopVouchers: boolean;
  platformVoucherCode?: string | null;
  shippingVoucherCode?: string | null;
  paymentMethod: 'VNPAY' | 'COD';
  /** Giới hạn mỗi người của Flash Sale đọc sẵn ngoài giao dịch; trống thì tự đọc cấu hình */
  perUserLimit?: number;
}

export interface PlacedOrder {
  orderId: string;
  code: string;
  total: number;
  /** Trống với đơn COD */
  payBefore: Date | null;
}

/** Đủ thông tin để giành suất, tồn, voucher sau khi đã ghi đơn (`claim`) */
interface ClaimPlan {
  cod: boolean;
  orderId: string;
  /** shopId → mã đơn con, ghi vào lịch sử tồn khi bán COD */
  shopOrderCodes: Map<string, string>;
  /** Ngưỡng sắp hết hàng theo shop (tài liệu 26), đọc trước để lúc khóa dòng không phải hỏi thêm */
  lowStock: Map<string, { ownerId: string; threshold: number }>;
}

/** CTV gắn với một shop trong đơn (P7) */
interface AttributedAffiliate {
  affiliateId: string;
  clickId: string;
  userId: string;
  name: string;
  /** Hoa hồng hiện tại của sản phẩm (phần vạn); null = không bật */
  rates: Map<string, number | null>;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const money = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/**
 * Checkout nhiều shop (ORD-01, FLOW-02). Bước xem trước tính giá hiện tại, voucher, phí ship và lưu bản
 * chụp vào `checkouts`; bước đặt hàng tính lại trong MỘT giao dịch, giữ tồn, giữ lượt voucher, tạo đơn
 * tổng + đơn con. Lỗi ở bất kỳ shop nào thì không tạo đơn nào.
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly users: UserClient,
    private readonly shipping: ShippingFeeService,
    private readonly events: EventBus,
    private readonly notifier: Notifier,
    private readonly realtime: RealtimeGateway,
  ) {}

  async preview(
    buyer: AuthUser,
    authorization: string,
    dto: PreviewCheckoutDto,
  ): Promise<CheckoutPreview> {
    const address = await this.pickAddress(authorization, dto.addressId);
    // VCH-05: mã người mua tự chọn hoặc gõ thì lưu vào kho
    await saveTypedVouchers(
      this.prisma,
      buyer.id,
      [
        ...(dto.shopVouchers ?? []).map((c) => c.code),
        dto.platformVoucherCode,
        dto.shippingVoucherCode,
      ].filter((c): c is string => Boolean(c)),
    );
    let shopVouchers: Record<string, string | null> | undefined;
    if (dto.shopVouchers) {
      shopVouchers = {};
      for (const c of dto.shopVouchers) shopVouchers[c.shopId] = c.code ?? null;
    }
    const data = await this.compute(this.prisma, buyer.id, address, undefined, {
      itemIds: dto.itemIds,
      shopVouchers,
      autoShopVouchers: true,
      platformVoucherCode: dto.platformVoucherCode,
      shippingVoucherCode: dto.shippingVoucherCode,
      paymentMethod: dto.paymentMethod ?? 'VNPAY',
    });
    const input: CheckoutInput = {
      paymentMethod: data.paymentMethod,
      itemIds: data.shops.flatMap((s) => s.items.map((i) => i.cartItemId)),
      addressId: address.id,
      shopVouchers: Object.fromEntries(
        data.shops.map((s) => [s.shop.id, s.shopVoucher?.code ?? null]),
      ),
      platformVoucherCode: data.platformVoucher?.code ?? null,
      shippingVoucherCode: data.shippingVoucher?.code ?? null,
    };
    const expiresAt = new Date(Date.now() + this.config.checkoutPreviewMinutes * 60_000);
    const row = await this.prisma.checkout.create({
      data: {
        buyerId: buyer.id,
        input: input as unknown as Prisma.InputJsonValue,
        data: data as unknown as Prisma.InputJsonValue,
        total: data.total,
        expiresAt,
      },
    });
    return { ...data, checkoutId: row.id, expiresAt };
  }

  /**
   * Đặt hàng từ một bản xem trước. Trả `created = false` khi phiên này đã đặt rồi (bấm 2 lần, mạng chập):
   * trả lại đúng đơn cũ, không tạo đơn mới.
   */
  async place(
    buyer: AuthUser,
    checkoutId: string,
    affiliateClickIds: string[] = [],
    notes: Map<string, string> = new Map(),
  ): Promise<PlacedOrder & { created: boolean }> {
    // Đọc cấu hình TRƯỚC khi mở giao dịch (tài liệu 20): cấu hình đọc bằng kết nối riêng, nếu đọc trong giao dịch
    // thì mỗi giao dịch giữ 1 kết nối lại chờ thêm 1 kết nối nữa; giờ cao điểm hết kết nối, các giao dịch chờ nhau
    const s = await this.settings.values([
      MarketSetting.flashSalePerUserLimit,
      MarketSetting.paymentMinutes,
      MarketSetting.stockHoldMinutes,
    ]);
    let soldFlash = false;
    const placed = await this.prisma.$transaction(
      async (tx) => {
        // Mọi lần đặt hàng của cùng một buyer chạy lần lượt: bấm 2 lần không tạo 2 đơn,
        // giới hạn "mỗi người dùng voucher tối đa N lần" không bị vượt
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`place-order:${buyer.id}`}))`;
        const checkout = await tx.checkout.findFirst({
          where: { id: checkoutId, buyerId: buyer.id },
          include: { order: true },
        });
        if (!checkout) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy phiên đặt hàng.');
        if (checkout.order) {
          const o = checkout.order;
          return {
            orderId: o.id,
            code: o.code,
            total: o.total,
            payBefore: o.payBefore,
            created: false,
          };
        }
        if (checkout.expiresAt < new Date()) {
          throw new AppError(
            409,
            'CHECKOUT_EXPIRED',
            'Phiên đặt hàng đã hết hạn, bạn xem lại đơn rồi đặt lại.',
          );
        }
        const input = checkout.input as unknown as CheckoutInput;
        const snapshot = checkout.data as unknown as CheckoutData;
        const fees = new Map(
          snapshot.shops.map((s) => [
            s.shop.id,
            { fee: s.shippingFee, source: s.shippingFeeSource },
          ]),
        );
        const fresh = await this.compute(tx, buyer.id, snapshot.address, fees, {
          itemIds: input.itemIds,
          shopVouchers: input.shopVouchers,
          autoShopVouchers: false,
          platformVoucherCode: input.platformVoucherCode,
          shippingVoucherCode: input.shippingVoucherCode,
          paymentMethod: input.paymentMethod ?? 'VNPAY',
          perUserLimit: s[MarketSetting.flashSalePerUserLimit],
        });
        const changes = diff(snapshot, fresh);
        if (changes.length > 0) {
          throw new AppError(
            409,
            'CHECKOUT_CHANGED',
            'Đơn hàng có thay đổi so với lúc bạn xem, bạn xem lại rồi đặt lại.',
            { problems: changes },
          );
        }

        const { order, claim } = await this.createOrder(
          tx,
          buyer,
          checkout.id,
          fresh,
          affiliateClickIds,
          notes,
          s,
        );
        await tx.cartItem.deleteMany({ where: { userId: buyer.id, id: { in: input.itemIds } } });
        await tx.checkout.update({ where: { id: checkout.id }, data: { orderId: order.orderId } });
        // Giành suất, tồn, lượt voucher là việc CUỐI CÙNG trước khi ghi (tài liệu 20): các dòng này dùng chung cho
        // mọi người mua, khóa giữ tới lúc ghi xong, nên sau câu giành không còn câu nào khác phải chờ
        await this.claim(tx, fresh, buyer.id, claim);
        soldFlash = fresh.shops.some((s) => s.items.some((l) => !!l.flash?.itemId));
        return { ...order, created: true };
      },
      // Giờ cao điểm (Flash Sale) nhiều người cùng đặt: chờ lấy kết nối tới 10 giây thay vì báo lỗi sau 2 giây
      { timeout: 20_000, maxWait: 10_000 },
    );
    // Đã ghi xong: báo trang Phòng theo dõi Flash Sale (tài liệu 20)
    if (soldFlash) this.realtime.emitFlashChanged();
    return placed;
  }

  // ----- tạo đơn trong giao dịch -----

  private async createOrder(
    tx: Prisma.TransactionClient,
    buyer: AuthUser,
    checkoutId: string,
    d: CheckoutData,
    affiliateClickIds: string[],
    notes: Map<string, string>,
    s: Record<string, number>,
  ): Promise<{ order: PlacedOrder; claim: ClaimPlan }> {
    const now = new Date();
    const cod = d.paymentMethod === 'COD';
    // COD không có hạn thanh toán; trả trước: hạn thanh toán và hạn giữ tồn
    const payBefore = cod
      ? null
      : new Date(now.getTime() + s[MarketSetting.paymentMinutes]! * 60_000);
    const holdMinutes = Math.max(
      s[MarketSetting.stockHoldMinutes]!,
      s[MarketSetting.paymentMinutes]!,
    );
    const holdUntil = cod ? null : new Date(now.getTime() + holdMinutes * 60_000);

    /** Mã đơn con của từng shop, để ghi lịch sử tồn lúc bán COD */
    const shopOrderCodes = new Map<string, string>();
    const code = await this.newOrderCode(tx, now);
    const shopRows = await tx.shop.findMany({
      where: { id: { in: d.shops.map((x) => x.shop.id) } },
      select: { id: true, ownerId: true, lowStockThreshold: true },
    });
    const owners = new Map(shopRows.map((r) => [r.id, r.ownerId]));
    // Ngưỡng sắp hết hàng (tài liệu 26): đọc trước, để lúc giữ tồn (đang khóa dòng) không phải hỏi thêm
    const lowStock = new Map(
      shopRows.flatMap((r) =>
        r.lowStockThreshold ? [[r.id, { ownerId: r.ownerId, threshold: r.lowStockThreshold }]] : [],
      ),
    );
    const affiliates = await this.attribute(tx, buyer.id, affiliateClickIds, d, owners, now);

    const order = await tx.order.create({
      data: {
        code,
        buyerId: buyer.id,
        buyerName: buyer.name,
        buyerEmail: buyer.email,
        receiverName: d.address.receiverName,
        receiverPhone: d.address.phone,
        provinceId: d.address.provinceId,
        districtId: d.address.districtId,
        wardCode: d.address.wardCode,
        address: d.address.fullAddress,
        platformVoucherId: d.platformVoucher?.voucherId ?? null,
        platformVoucherCode: d.platformVoucher?.code ?? null,
        platformDiscount: d.platformDiscount,
        shippingVoucherId: d.shippingVoucher?.voucherId ?? null,
        shippingVoucherCode: d.shippingVoucher?.code ?? null,
        shippingDiscount: d.shippingDiscount,
        subtotal: d.subtotal,
        shippingFee: d.shippingFee,
        total: d.total,
        paymentMethod: d.paymentMethod,
        paymentStatus: cod ? 'COD' : 'UNPAID',
        payBefore,
        holdUntil,
      },
    });
    if (d.platformVoucher) {
      await tx.voucherUsage.create({
        data: {
          voucherId: d.platformVoucher.voucherId,
          userId: buyer.id,
          orderId: order.id,
          amount: d.platformVoucher.discount,
        },
      });
    }
    if (d.shippingVoucher) {
      await tx.voucherUsage.create({
        data: {
          voucherId: d.shippingVoucher.voucherId,
          userId: buyer.id,
          orderId: order.id,
          amount: d.shippingVoucher.discount,
        },
      });
    }

    const placed = [];
    for (const [i, shop] of d.shops.entries()) {
      // Mã dòng sinh trước để chia voucher shop theo dòng giống hệt lúc trả hàng (P5), rồi tính hoa hồng (P7)
      const discounts = itemDiscounts(
        shop.items.map((l) => l.lineTotal),
        shop.shopDiscount + shop.platformDiscount,
      );
      const lines = shop.items.map((l, j) => ({ ...l, id: randomUUID(), discount: discounts[j]! }));
      const aff = affiliates.get(shop.shop.id) ?? null;
      const commissions = aff
        ? lineCommissions(
            lines.map((l) => ({ ...l, rate: aff.rates.get(l.productId) ?? null })),
            shop.shopDiscount,
          )
        : [];
      const commission = commissions.reduce((a, c) => a + c.commission, 0);
      // Không có món nào bật hoa hồng thì không gắn CTV (CTV không thấy đơn 0đ)
      const affiliate = aff && commission > 0 ? aff : null;
      const so = await tx.shopOrder.create({
        data: {
          code: `${code}-${i + 1}`,
          orderId: order.id,
          shopId: shop.shop.id,
          shopName: shop.shop.name,
          subtotal: shop.subtotal,
          shopVoucherId: shop.shopVoucher?.voucherId ?? null,
          shopVoucherCode: shop.shopVoucher?.code ?? null,
          shopDiscount: shop.shopDiscount,
          platformDiscount: shop.platformDiscount,
          shippingFee: shop.shippingFee,
          shippingFeeSource: shop.shippingFeeSource,
          shippingDiscount: shop.shippingDiscount,
          shopShippingDiscount: shop.shopShippingDiscount,
          total: shop.total,
          buyerNote: notes.get(shop.shop.id) || null,
          codAmount: cod ? shop.total : 0,
          affiliateId: affiliate?.affiliateId ?? null,
          affiliateClickId: affiliate?.clickId ?? null,
          commission: affiliate ? commission : 0,
        },
      });
      // COD: tồn trừ hẳn lúc đặt; lịch sử tồn và số đã bán ghi cùng câu giành tồn cuối giao dịch
      shopOrderCodes.set(shop.shop.id, so.code);
      await tx.orderItem.createMany({
        data: lines.map((l, j) => ({
          id: l.id,
          shopOrderId: so.id,
          productId: l.productId,
          variantId: l.variantId,
          productName: l.productName,
          variantName: l.variantName,
          image: l.image,
          price: l.price,
          originalPrice: l.originalPrice,
          quantity: l.quantity,
          weight: l.weight,
          discount: l.discount,
          commissionRate: affiliate ? commissions[j]!.rate : 0,
          commission: affiliate ? commissions[j]!.commission : 0,
          flashSaleItemId: l.flash?.itemId ?? null,
        })),
      });
      await tx.orderHistory.create({
        data: {
          shopOrderId: so.id,
          toStatus: 'PENDING',
          actorType: 'BUYER',
          actorId: buyer.id,
          actorName: buyer.name,
          note: 'Đặt hàng',
        },
      });
      if (shop.shopVoucher) {
        await tx.voucherUsage.create({
          data: {
            voucherId: shop.shopVoucher.voucherId,
            userId: buyer.id,
            orderId: order.id,
            shopOrderId: so.id,
            amount: shop.shopVoucher.discount,
          },
        });
      }
      placed.push({
        shopOrderId: so.id,
        code: so.code,
        shopId: shop.shop.id,
        shopName: shop.shop.name,
        ownerId: owners.get(shop.shop.id)!,
        subtotal: shop.subtotal,
        shopDiscount: shop.shopDiscount,
        platformDiscount: shop.platformDiscount,
        shippingFee: shop.shippingFee,
        shippingDiscount: shop.shippingDiscount,
        shopShippingDiscount: shop.shopShippingDiscount,
        total: shop.total,
        items: shop.items.map((l) => ({
          name: l.productName,
          variant: l.variantName,
          price: l.price,
          quantity: l.quantity,
        })),
        affiliate: affiliate
          ? {
              affiliateId: affiliate.affiliateId,
              userId: affiliate.userId,
              name: affiliate.name,
              commission,
            }
          : null,
      });
      if (affiliate) await this.notifier.affiliateOrder(tx, affiliate.userId, so.code, commission);
    }

    // Lịch sử mua để approval-service xét rủi ro (tài liệu 27); chỉ đơn COD mới cần, đơn trả trước không bị giữ
    const buyerHistory = cod ? await this.buyerHistory(tx, buyer.id, order.id, now) : undefined;
    await this.events.publish(tx, ORDER_PLACED, {
      ...(buyerHistory ? { buyerHistory } : {}),
      orderId: order.id,
      code,
      buyer: { userId: buyer.id, name: buyer.name, email: buyer.email },
      paymentMethod: d.paymentMethod,
      total: order.total,
      payBefore: payBefore?.toISOString() ?? null,
      shippingProvince: d.address.provinceName,
      shopOrders: placed,
      placedAt: order.createdAt.toISOString(),
    });
    await this.notifier.orderPlaced(tx, {
      id: order.id,
      code,
      buyerId: buyer.id,
      total: order.total,
      paymentMethod: d.paymentMethod,
      payBefore,
      shopNames: d.shops.map((x) => x.shop.name),
    });
    return {
      order: { orderId: order.id, code, total: order.total, payBefore },
      claim: { cod, orderId: order.id, shopOrderCodes, lowStock },
    };
  }

  /**
   * Lịch sử mua của người mua trước đơn này (tài liệu 27): đơn đã nhận hàng, các lần bỏ đơn COD trong 365 ngày (lúc
   * đơn chuyển sang giao thất bại), đơn COD khác đang mở.
   */
  private async buyerHistory(
    tx: Prisma.TransactionClient,
    buyerId: string,
    orderId: string,
    now: Date,
  ): Promise<BuyerHistory> {
    const [deliveredOrders, failed, openCodOrders] = await Promise.all([
      tx.order.count({
        where: { buyerId, shopOrders: { some: { status: { in: ['DELIVERED', 'COMPLETED'] } } } },
      }),
      tx.orderHistory.findMany({
        where: {
          toStatus: 'RETURNING',
          createdAt: { gte: new Date(now.getTime() - 365 * 86_400_000) },
          shopOrder: { order: { buyerId, paymentMethod: 'COD' } },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { createdAt: true },
      }),
      tx.order.count({
        where: {
          buyerId,
          paymentMethod: 'COD',
          id: { not: orderId },
          shopOrders: {
            some: {
              status: {
                in: ['PENDING', 'TO_CONFIRM', 'CONFIRMED', 'CANCEL_REQUESTED', 'SHIPPING'],
              },
            },
          },
        },
      }),
    ]);
    return {
      deliveredOrders,
      failedCodAt: failed.map((h) => h.createdAt.toISOString()),
      openCodOrders,
    };
  }

  /**
   * Giành suất Flash Sale, tồn, lượt voucher: mỗi thứ một câu SQL có điều kiện, nên nhiều người tranh cùng lúc không
   * bán quá. Gọi ở CUỐI giao dịch đặt hàng (tài liệu 20): các dòng này dùng chung cho mọi người mua và khóa dòng giữ
   * tới lúc ghi xong, nên sau khi giành không còn việc gì khác phải chờ.
   *
   * Thứ tự cố định: suất Flash → tồn → voucher, trong mỗi nhóm theo mã tăng dần, để hai giao dịch không khóa chéo
   * nhau. Suất Flash đi trước: hết suất thì báo ngay mà không phải xếp hàng chờ khóa dòng tồn (thử tải trên cụm
   * 13/12/2026: 146 lượt đặt hụt suất vẫn chờ khóa tồn rồi mới bị hủy, kéo dài hàng chờ của mọi người).
   * Không đủ thì báo CHECKOUT_CHANGED và cả giao dịch (đơn vừa tạo) bị hủy.
   */
  private async claim(
    tx: Prisma.TransactionClient,
    d: CheckoutData,
    buyerId: string,
    plan: ClaimPlan,
  ): Promise<void> {
    const { cod, orderId, shopOrderCodes, lowStock } = plan;
    const lines = d.shops.flatMap((shop) =>
      shop.items.map((l) => ({ ...l, shopId: shop.shop.id })),
    );

    // 1. Suất Flash Sale (FLS-02): chỉ tăng khi còn đủ suất và khung còn chạy
    const flash = lines
      .flatMap((l) => (l.flash?.itemId ? [{ ...l, flashItemId: l.flash.itemId }] : []))
      .sort((a, b) => a.flashItemId.localeCompare(b.flashItemId));
    for (const line of flash) {
      const ok = await tx.$executeRaw`
        UPDATE flash_sale_items SET sold = sold + ${line.quantity}, updated_at = now()
        WHERE id = ${line.flashItemId}::uuid AND sold + ${line.quantity} <= quantity
          AND start_at <= now() AND end_at > now() AND removed_at IS NULL`;
      if (ok === 0) {
        throw new AppError(
          409,
          'CHECKOUT_CHANGED',
          `"${line.productName}" vừa hết suất Flash Sale.`,
          {
            problems: [`"${line.productName}" vừa hết suất Flash Sale hoặc khung đã kết thúc.`],
          },
        );
      }
    }

    // 2. Tồn: một câu SQL có điều kiện cho mỗi phân loại, nên hai người tranh món cuối chỉ một người được.
    // Trả trước: giữ tồn (reserved). COD: trừ hẳn, ghi lịch sử tồn và cộng số đã bán ngay trong cùng câu đó, để
    // chỉ một lượt hỏi database lúc đang khóa dòng.
    type Needed = {
      quantity: number;
      name: string;
      variantName: string;
      productId: string;
      shopId: string;
    };
    const needed = new Map<string, Needed>();
    for (const line of lines) {
      const cur = needed.get(line.variantId);
      needed.set(line.variantId, {
        quantity: (cur?.quantity ?? 0) + line.quantity,
        name: line.productName,
        variantName: line.variantName,
        productId: line.productId,
        shopId: line.shopId,
      });
    }
    /** Phân loại vừa đi từ trên ngưỡng sắp hết hàng xuống bằng hoặc dưới ngưỡng (tài liệu 26) */
    const lowStockHits: Array<Needed & { available: number }> = [];
    for (const [variantId, line] of [...needed].sort(([a], [b]) => a.localeCompare(b))) {
      const { quantity, name } = line;
      const reason = `Bán đơn ${shopOrderCodes.get(line.shopId) ?? ''} (COD)`;
      // Trả về số còn bán được sau khi giữ, để báo sắp hết hàng mà không hỏi thêm
      const rows = cod
        ? await tx.$queryRaw<Array<{ available: number }>>`
            WITH v AS (
              UPDATE product_variants SET stock = stock - ${quantity}
              WHERE id = ${variantId}::uuid AND active AND stock - reserved >= ${quantity}
              RETURNING id, product_id, stock, stock - reserved AS available
            ), history AS (
              INSERT INTO stock_history (id, variant_id, change, stock_after, reason, created_by, order_id)
              SELECT gen_random_uuid(), v.id, ${-quantity}, v.stock, ${reason}, ${buyerId}::uuid, ${orderId}::uuid
              FROM v
            ), sold AS (
              UPDATE products SET sold_count = sold_count + ${quantity}
              WHERE id IN (SELECT product_id FROM v)
            )
            SELECT available FROM v`
        : await tx.$queryRaw<Array<{ available: number }>>`
            UPDATE product_variants SET reserved = reserved + ${quantity}
            WHERE id = ${variantId}::uuid AND active AND stock - reserved >= ${quantity}
            RETURNING stock - reserved AS available`;
      if (rows.length === 0) {
        throw new AppError(409, 'CHECKOUT_CHANGED', `"${name}" không còn đủ hàng.`, {
          problems: [`"${name}" không còn đủ hàng, người khác vừa mua.`],
        });
      }
      const rule = lowStock.get(line.shopId);
      const available = Number(rows[0]!.available);
      if (rule && available <= rule.threshold && available + quantity > rule.threshold) {
        lowStockHits.push({ ...line, available });
      }
    }

    // 3. Lượt voucher: chỉ tăng khi còn lượt và voucher đang chạy
    const vouchers = [
      ...d.shops.flatMap((x) => (x.shopVoucher ? [x.shopVoucher] : [])),
      ...(d.platformVoucher ? [d.platformVoucher] : []),
      ...(d.shippingVoucher ? [d.shippingVoucher] : []),
    ].sort((a, b) => a.voucherId.localeCompare(b.voucherId));
    for (const v of vouchers) {
      const ok = await tx.$executeRaw`
        UPDATE vouchers SET used_count = used_count + 1, updated_at = now()
        WHERE id = ${v.voucherId}::uuid AND used_count < quantity AND start_at <= now() AND end_at > now()`;
      if (ok === 0) {
        throw new AppError(409, 'CHECKOUT_CHANGED', `Voucher ${v.code} vừa hết lượt.`, {
          problems: [`Voucher ${v.code} vừa hết lượt hoặc hết hạn.`],
        });
      }
    }

    // Báo shop sắp hết hàng (tài liệu 26): hiếm khi xảy ra, chỉ lúc vừa chạm ngưỡng
    for (const hit of lowStockHits) {
      const rule = lowStock.get(hit.shopId)!;
      await this.notifier.lowStock(tx, {
        ownerId: rule.ownerId,
        productId: hit.productId,
        productName: hit.name,
        variantName: hit.variantName,
        available: hit.available,
        threshold: rule.threshold,
      });
    }
  }

  /**
   * Cộng tác viên của từng shop trong đơn (P7, AFF-04): lượt bấm còn hạn do trình duyệt gửi kèm hoặc gắn với
   * tài khoản người mua, chọn lượt mới nhất hợp lệ (`pickClick`). Kèm tỉ lệ hoa hồng hiện tại của sản phẩm.
   */
  private async attribute(
    tx: Prisma.TransactionClient,
    buyerId: string,
    clickIds: string[],
    d: CheckoutData,
    owners: Map<string, string>,
    now: Date,
  ): Promise<Map<string, AttributedAffiliate>> {
    const shopIds = d.shops.map((s) => s.shop.id);
    const clicks = await tx.affiliateClick.findMany({
      where: {
        shopId: { in: shopIds },
        expiresAt: { gt: now },
        OR: [...(clickIds.length ? [{ id: { in: clickIds } }] : []), { userId: buyerId }],
      },
      include: { affiliate: { select: { userId: true, status: true, displayName: true } } },
    });
    const result = new Map<string, AttributedAffiliate>();
    if (clicks.length === 0) return result;
    const productIds = d.shops.flatMap((s) => s.items.map((i) => i.productId));
    const products = await tx.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, commissionRate: true },
    });
    const rates = new Map(products.map((p) => [p.id, p.commissionRate]));
    for (const shopId of shopIds) {
      const picked = pickClick(
        clicks
          .filter((c) => c.shopId === shopId)
          .map((c) => ({
            id: c.id,
            affiliateId: c.affiliateId,
            affiliateUserId: c.affiliate.userId,
            affiliateStatus: c.affiliate.status,
            createdAt: c.createdAt,
            expiresAt: c.expiresAt,
          })),
        buyerId,
        owners.get(shopId) ?? '',
        now,
      );
      if (!picked) continue;
      const aff = clicks.find((c) => c.id === picked.id)!.affiliate;
      result.set(shopId, {
        affiliateId: picked.affiliateId,
        clickId: picked.id,
        userId: aff.userId,
        name: aff.displayName,
        rates,
      });
    }
    return result;
  }

  /** Mã đơn: ngày đặt theo giờ Việt Nam (YYMMDD) + 6 ký tự ngẫu nhiên, ví dụ 261011ABC123 */
  private async newOrderCode(tx: Prisma.TransactionClient, now: Date): Promise<string> {
    const vn = new Date(now.getTime() + 7 * 3600_000).toISOString();
    const day = vn.slice(2, 4) + vn.slice(5, 7) + vn.slice(8, 10);
    for (;;) {
      let rand = '';
      for (let i = 0; i < 6; i++) rand += CODE_CHARS[randomInt(CODE_CHARS.length)];
      const code = day + rand;
      if (!(await tx.order.findUnique({ where: { code }, select: { id: true } }))) return code;
    }
  }

  // ----- tính bản xem trước -----

  private async pickAddress(authorization: string, addressId?: string): Promise<CheckoutAddress> {
    const list = await this.users.addresses(authorization);
    if (list.length === 0) {
      throw new AppError(
        409,
        'ADDRESS_REQUIRED',
        'Bạn chưa có địa chỉ nhận hàng, hãy thêm địa chỉ.',
      );
    }
    const a: BuyerAddress | undefined = addressId
      ? list.find((x) => x.id === addressId)
      : (list.find((x) => x.isDefault) ?? list[0]);
    if (!a) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy địa chỉ này trong sổ địa chỉ.');
    return {
      id: a.id,
      receiverName: a.receiverName,
      phone: a.phone,
      provinceId: a.provinceId,
      districtId: a.districtId,
      wardCode: a.wardCode,
      provinceName: a.provinceName,
      fullAddress: [a.street, a.wardName, a.districtName, a.provinceName].join(', '),
    };
  }

  /**
   * Tính toàn bộ bản xem trước. `fees` có giá trị (lúc đặt hàng) thì dùng đúng phí ship đã chụp,
   * không gọi GHN lại.
   */
  private async compute(
    db: Db,
    buyerId: string,
    address: CheckoutAddress,
    fees: Map<string, ShippingQuote> | undefined,
    input: ComputeInput,
  ): Promise<CheckoutData> {
    const rows = await db.cartItem.findMany({
      where: { userId: buyerId, id: { in: input.itemIds } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        variant: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                status: true,
                weight: true,
                option1Name: true,
                images: {
                  select: { url: true, option1Value: true },
                  orderBy: [{ sort: 'asc' }, { id: 'asc' }],
                },
                shop: {
                  select: {
                    id: true,
                    name: true,
                    logoUrl: true,
                    status: true,
                    ownerId: true,
                    pickupDistrictId: true,
                    pickupWardCode: true,
                    codEnabled: true,
                    ...POLICY_SELECT,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (rows.length === 0) {
      throw new AppError(400, 'EMPTY_CHECKOUT', 'Chưa chọn sản phẩm nào để đặt hàng.');
    }

    // Giá Flash Sale (FLS-02): lúc đặt hàng tính lại trong cùng giao dịch, đã khóa theo người mua
    const offers = await activeOffers(
      db,
      rows.map((r) => r.variantId),
      new Date(),
    );
    const [bought, perUserLimit] = await Promise.all([
      boughtByBuyer(
        db,
        buyerId,
        [...offers.values()].map((o) => o.itemId),
      ),
      input.perUserLimit ?? this.settings.get(MarketSetting.flashSalePerUserLimit),
    ]);

    const problems: CheckoutProblem[] = [];
    const groups = new Map<
      string,
      { shop: (typeof rows)[number]['variant']['product']['shop']; items: CheckoutLine[] }
    >();
    for (const row of rows) {
      const v = row.variant;
      const p = v.product;
      const unavailable = !v.active || p.status !== 'ACTIVE' || p.shop.status !== 'ACTIVE';
      const available = unavailable ? 0 : Math.max(0, v.stock - v.reserved);
      const state: LineState =
        p.shop.ownerId === buyerId
          ? 'OWN_PRODUCT'
          : unavailable
            ? 'UNAVAILABLE'
            : isOnVacation(p.shop)
              ? 'SHOP_ON_VACATION'
              : available === 0
                ? 'OUT_OF_STOCK'
                : row.quantity > available
                  ? 'NOT_ENOUGH_STOCK'
                  : 'OK';
      const message = {
        OK: null,
        SHOP_ON_VACATION: `Shop "${p.shop.name ?? ''}" đang tạm nghỉ nên chưa đặt được "${p.name}".`,
        OWN_PRODUCT: `"${p.name}" là hàng của shop bạn, không mua được.`,
        UNAVAILABLE: `"${p.name}" hiện không còn bán.`,
        OUT_OF_STOCK: `"${p.name}" đã hết hàng.`,
        NOT_ENOUGH_STOCK: `"${p.name}" chỉ còn ${available} sản phẩm.`,
      }[state];
      if (message) problems.push({ cartItemId: row.id, message });

      const image =
        (v.option1Value && p.images.find((i) => i.option1Value === v.option1Value)) ||
        p.images.find((i) => !i.option1Value) ||
        p.images[0];
      const offer = offers.get(v.id);
      const priced = priceLine(
        v,
        row.quantity,
        offer,
        offer ? (bought.get(offer.itemId) ?? 0) : 0,
        perUserLimit,
      );
      let g = groups.get(p.shop.id);
      if (!g) {
        g = { shop: p.shop, items: [] };
        groups.set(p.shop.id, g);
      }
      g.items.push({
        cartItemId: row.id,
        variantId: v.id,
        productId: p.id,
        productName: p.name,
        variantName: [v.option1Value, v.option2Value].filter(Boolean).join(', '),
        image: image?.url ?? null,
        price: priced.price,
        originalPrice: priced.originalPrice,
        flash: priced.flash,
        quantity: row.quantity,
        weight: p.weight,
        lineTotal: priced.price * row.quantity,
        available,
        state,
      });
    }

    // Voucher đang chạy của các shop trong đơn + voucher sàn, kèm số lượt buyer đã dùng
    const now = new Date();
    const shopIds = [...groups.keys()];
    const running = await db.voucher.findMany({
      where: {
        OR: [{ shopId: { in: shopIds } }, { shopId: null }],
        startAt: { lte: now },
        endAt: { gt: now },
      },
      orderBy: [{ endAt: 'asc' }, { id: 'asc' }],
    });
    const typedCodes = [
      ...Object.values(input.shopVouchers ?? {}),
      input.platformVoucherCode ?? null,
      input.shippingVoucherCode ?? null,
    ].filter((c): c is string => Boolean(c));
    const typed = await db.voucher.findMany({ where: { code: { in: typedCodes } } });
    const allVouchers = [...running, ...typed.filter((t) => !running.some((r) => r.id === t.id))];
    const usage = await db.voucherUsage.groupBy({
      by: ['voucherId'],
      where: {
        userId: buyerId,
        returnedAt: null,
        voucherId: { in: allVouchers.map((v) => v.id) },
      },
      _count: { _all: true },
    });
    const usedByMe = new Map(usage.map((u) => [u.voucherId, u._count._all]));
    const evaluate = (v: Voucher, base: number, fee = 0) =>
      evaluateVoucher(v, base, now, usedByMe.get(v.id) ?? 0, fee);
    // VCH-05: chỉ tự áp voucher đã lưu trong kho
    const savedRows = await db.savedVoucher.findMany({
      where: { userId: buyerId, voucherId: { in: allVouchers.map((v) => v.id) } },
      select: { voucherId: true },
    });
    const saved = new Set(savedRows.map((s) => s.voucherId));
    const isSaved = (v: Voucher) => saved.has(v.id);
    const option = (v: Voucher, r: VoucherResult) => toOption(v, r, saved.has(v.id));

    const voucherErrors: VoucherError[] = [];
    const shops: CheckoutShop[] = [];
    for (const [shopId, g] of groups) {
      const subtotal = g.items.reduce((a, l) => a + l.lineTotal, 0);
      const options = running
        .filter((v) => v.shopId === shopId)
        .map((v) => option(v, evaluate(v, subtotal)));
      let applied: AppliedVoucher | null = null;
      const chosen = input.shopVouchers?.[shopId];
      if (chosen) {
        const v = typed.find((x) => x.code === chosen);
        const result = v && v.shopId === shopId ? evaluate(v, subtotal) : null;
        if (!v || v.shopId !== shopId) {
          voucherErrors.push({
            shopId,
            code: chosen,
            message: 'Mã này không phải voucher của shop.',
          });
        } else if (!result!.eligible) {
          voucherErrors.push({ shopId, code: chosen, message: result!.reason! });
        } else {
          applied = { voucherId: v.id, code: v.code, name: v.name, discount: result!.discount };
        }
      } else if (chosen === undefined && input.autoShopVouchers) {
        applied = best(
          running.filter((v) => v.shopId === shopId && isSaved(v)),
          (v) => evaluate(v, subtotal),
        );
      }

      const quote =
        fees?.get(shopId) ??
        (await this.shipping.quote({
          fromDistrictId: g.shop.pickupDistrictId ?? 0,
          fromWardCode: g.shop.pickupWardCode ?? '',
          toDistrictId: address.districtId,
          toWardCode: address.wardCode,
          weight: Math.max(
            1,
            g.items.reduce((a, l) => a + l.weight * l.quantity, 0),
          ),
        }));
      // SHP-10: shop tự miễn phí ship, tính trên tiền hàng sau voucher shop
      const shopPaysShip = shopShippingDiscount(
        g.shop,
        subtotal - (applied?.discount ?? 0),
        quote.fee,
      );
      shops.push({
        shop: { id: shopId, name: g.shop.name ?? '', logoUrl: g.shop.logoUrl },
        items: g.items,
        subtotal,
        shopVoucher: applied,
        vouchers: options,
        shopDiscount: applied?.discount ?? 0,
        shippingFee: quote.fee,
        shippingFeeSource: quote.source,
        platformDiscount: 0,
        shippingDiscount: 0,
        shopShippingDiscount: shopPaysShip,
        freeShip: freeShipView(g.shop),
        total: 0,
      });
    }

    // Voucher sàn: tính trên tổng tiền hàng sau voucher shop
    const base = shops.reduce((a, s) => a + s.subtotal - s.shopDiscount, 0);
    const platformRunning = running.filter(
      (v) => v.shopId === null && v.discountType !== 'SHIPPING',
    );
    const platformVouchers = platformRunning.map((v) => option(v, evaluate(v, base)));
    let platformVoucher: AppliedVoucher | null = null;
    const platformCode = input.platformVoucherCode;
    if (platformCode) {
      const v = typed.find((x) => x.code === platformCode);
      const result = v && v.shopId === null ? evaluate(v, base) : null;
      if (!v) {
        voucherErrors.push({
          shopId: null,
          code: platformCode,
          message: 'Mã voucher không tồn tại.',
        });
      } else if (v.shopId !== null) {
        voucherErrors.push({
          shopId: null,
          code: platformCode,
          message: 'Đây là voucher của shop, hãy chọn ở phần voucher của shop đó.',
        });
      } else if (v.discountType === 'SHIPPING') {
        voucherErrors.push({
          shopId: null,
          code: platformCode,
          message: 'Đây là mã miễn phí vận chuyển, hãy nhập ở phần mã vận chuyển.',
        });
      } else if (!result!.eligible) {
        voucherErrors.push({ shopId: null, code: platformCode, message: result!.reason! });
      } else {
        platformVoucher = {
          voucherId: v.id,
          code: v.code,
          name: v.name,
          discount: result!.discount,
        };
      }
    } else if (platformCode === undefined) {
      platformVoucher = best(platformRunning.filter(isSaved), (v) => evaluate(v, base));
    }

    // Mã miễn phí vận chuyển (VCH-04): đơn tối thiểu tính như voucher sàn, giảm trên phần phí ship còn lại sau
    // khi shop tự miễn (SHP-10)
    const restFees = shops.map((s) => s.shippingFee - s.shopShippingDiscount);
    const fee = restFees.reduce((a, f) => a + f, 0);
    const shippingRunning = running.filter(
      (v) => v.shopId === null && v.discountType === 'SHIPPING',
    );
    const shippingVouchers = shippingRunning.map((v) => option(v, evaluate(v, base, fee)));
    let shippingVoucher: AppliedVoucher | null = null;
    const shippingCode = input.shippingVoucherCode;
    if (shippingCode) {
      const v = typed.find((x) => x.code === shippingCode);
      const ok = v && v.shopId === null && v.discountType === 'SHIPPING';
      const result = ok ? evaluate(v, base, fee) : null;
      if (!v) {
        voucherErrors.push({
          shopId: null,
          code: shippingCode,
          message: 'Mã voucher không tồn tại.',
        });
      } else if (!ok) {
        voucherErrors.push({
          shopId: null,
          code: shippingCode,
          message: 'Đây không phải mã miễn phí vận chuyển.',
        });
      } else if (!result!.eligible) {
        voucherErrors.push({ shopId: null, code: shippingCode, message: result!.reason! });
      } else {
        shippingVoucher = {
          voucherId: v.id,
          code: v.code,
          name: v.name,
          discount: result!.discount,
        };
      }
    } else if (shippingCode === undefined) {
      shippingVoucher = best(shippingRunning.filter(isSaved), (v) => evaluate(v, base, fee));
    }
    const shipParts = splitShippingDiscount(shippingVoucher?.discount ?? 0, restFees);
    shops.forEach((s, i) => (s.shippingDiscount = shipParts[i]!));

    const totals = applyPlatformVoucher(shops, platformVoucher?.discount ?? 0);
    totals.shops.forEach((t, i) => {
      shops[i]!.platformDiscount = t.platformDiscount;
      shops[i]!.total = t.total;
    });

    // COD-01: chỉ chọn COD được khi mọi shop trong đơn đều nhận COD
    const noCod = [...groups.values()].filter((g) => !g.shop.codEnabled);
    if (input.paymentMethod === 'COD') {
      for (const g of noCod) {
        problems.push({
          cartItemId: null,
          message: `Shop "${g.shop.name ?? ''}" không nhận thanh toán khi nhận hàng (COD).`,
        });
      }
    }
    return {
      paymentMethod: input.paymentMethod,
      codAvailable: noCod.length === 0,
      address,
      shops,
      platformVoucher,
      platformVouchers,
      shippingVoucher,
      shippingVouchers,
      subtotal: shops.reduce((a, s) => a + s.subtotal, 0),
      shopDiscount: shops.reduce((a, s) => a + s.shopDiscount, 0),
      platformDiscount: platformVoucher?.discount ?? 0,
      shippingFee: shops.reduce((a, s) => a + s.shippingFee, 0),
      shippingDiscount: shippingVoucher?.discount ?? 0,
      shopShippingDiscount: shops.reduce((a, s) => a + s.shopShippingDiscount, 0),
      total: totals.total,
      problems,
      voucherErrors,
      canPlace: problems.length === 0,
    };
  }
}

interface VoucherResult {
  eligible: boolean;
  discount: number;
  reason: string | null;
}

/** Voucher có dùng được cho khoản `base` không, giảm bao nhiêu, nếu không thì vì sao */
/** `fee`: tổng phí ship, chỉ dùng với mã miễn phí vận chuyển (SHIPPING) */
export function evaluateVoucher(
  v: Voucher,
  base: number,
  now: Date,
  usedByMe: number,
  fee = 0,
): VoucherResult {
  const no = (reason: string): VoucherResult => ({ eligible: false, discount: 0, reason });
  if (now < v.startAt) return no('Voucher chưa bắt đầu.');
  if (now >= v.endAt) return no('Voucher đã hết hạn.');
  if (v.usedCount >= v.quantity) return no('Voucher đã hết lượt.');
  if (usedByMe >= v.perUserLimit) return no('Bạn đã dùng hết lượt của voucher này.');
  if (base < v.minOrder) return no(`Mua thêm ${money(v.minOrder - base)} để dùng mã này.`);
  const discount =
    v.discountType === 'SHIPPING'
      ? shippingVoucherDiscount(v, base, fee)
      : voucherDiscount(v, base);
  if (discount <= 0) return no('Voucher không giảm được cho đơn này.');
  return { eligible: true, discount, reason: null };
}

function toOption(v: Voucher, r: VoucherResult, saved: boolean): VoucherOption {
  return {
    code: v.code,
    name: v.name,
    discountType: v.discountType,
    value: v.value,
    maxDiscount: v.maxDiscount,
    minOrder: v.minOrder,
    endAt: v.endAt,
    discount: r.discount,
    eligible: r.eligible,
    reason: r.reason,
    saved,
  };
}

/** Voucher giảm nhiều nhất trong số dùng được (bằng nhau thì cái hết hạn sớm hơn) */
function best(list: Voucher[], evaluate: (v: Voucher) => VoucherResult): AppliedVoucher | null {
  let pick: AppliedVoucher | null = null;
  for (const v of list) {
    const r = evaluate(v);
    if (r.eligible && (!pick || r.discount > pick.discount)) {
      pick = { voucherId: v.id, code: v.code, name: v.name, discount: r.discount };
    }
  }
  return pick;
}

/** Những điểm khác giữa bản xem trước và lúc đặt (câu tiếng Việt cho buyer) */
function diff(before: CheckoutData, now: CheckoutData): string[] {
  const out: string[] = [];
  for (const p of now.problems) out.push(p.message);
  for (const e of now.voucherErrors) out.push(`Voucher ${e.code}: ${e.message}`);
  if (out.length > 0) return out;

  const key = (d: CheckoutData) =>
    JSON.stringify(
      d.shops.map((s) => [
        s.shop.id,
        s.items.map((i) => [i.variantId, i.quantity, i.price]),
        s.shopVoucher?.code ?? null,
        s.shopDiscount,
        s.platformDiscount,
        s.shippingFee,
        s.shippingDiscount ?? 0,
        s.shopShippingDiscount ?? 0,
        s.total,
      ]),
    );
  if (key(before) !== key(now) || before.total !== now.total) {
    const lines = new Map(before.shops.flatMap((s) => s.items.map((i) => [i.cartItemId, i])));
    for (const s of now.shops) {
      for (const i of s.items) {
        const old = lines.get(i.cartItemId);
        if (!old) out.push(`Giỏ hàng có thay đổi ở "${i.productName}".`);
        else if (old.flash?.itemId && !i.flash?.itemId) {
          out.push(
            `"${i.productName}" không còn giá Flash Sale (${i.flash?.note ?? 'khung giờ đã kết thúc'}).`,
          );
        } else if (old.price !== i.price) {
          out.push(`Giá "${i.productName}" đổi từ ${money(old.price)} thành ${money(i.price)}.`);
        } else if (old.quantity !== i.quantity) {
          out.push(`Số lượng "${i.productName}" trong giỏ đã đổi.`);
        }
      }
    }
    if (before.shops.flatMap((s) => s.items).length !== now.shops.flatMap((s) => s.items).length) {
      out.push('Giỏ hàng có dòng mới thêm hoặc vừa bị xóa.');
    }
    if (out.length === 0)
      out.push(`Tổng tiền đổi từ ${money(before.total)} thành ${money(now.total)}.`);
  }
  return out;
}
