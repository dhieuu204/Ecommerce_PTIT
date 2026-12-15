import { Injectable } from '@nestjs/common';
import type {
  AffiliateCommissionReversedPayload,
  DisputeDecidedPayload,
  EarningsReleasedPayload,
  OrderCheckHeldPayload,
  RefundUpdatedPayload,
  WalletAdjustedPayload,
  WithdrawalUpdatedPayload,
} from '@san/shared';
import type {
  ApplicationType,
  CancelActor,
  Prisma,
  ReturnRequest,
  ShopOrderStatus,
} from '../../generated/prisma';
import { buyerShippingFee } from '../checkout/pricing';
import { NotificationsService } from './notifications.service';

type Tx = Prisma.TransactionClient;

/** Tiền dạng 1.250.000đ */
export const money = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/** Giờ Việt Nam ngắn gọn, ví dụ 14:30 21/10 */
export function vnTime(d: Date): string {
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('hour')}:${get('minute')} ${get('day')}/${get('month')}`;
}

/** Đường dẫn trên web (apps/web/src/router.tsx) */
export const links = {
  buyerOrder: (orderId: string) => `/tai-khoan/don-mua/${orderId}`,
  buyerReturn: (returnId: string) => `/tai-khoan/tra-hang/${returnId}`,
  sellerOrder: (shopOrderId: string) => `/kenh-nguoi-ban/don-hang/${shopOrderId}`,
  sellerReturn: (returnId: string) => `/kenh-nguoi-ban/tra-hang/${returnId}`,
  sellerHome: '/kenh-nguoi-ban',
  sellerProfile: '/kenh-nguoi-ban/ho-so-shop',
  sellerFinance: '/kenh-nguoi-ban/tai-chinh',
  myShop: '/tai-khoan/shop',
  affiliateHome: '/cong-tac-vien',
  affiliateOrders: '/cong-tac-vien/don-hang',
  affiliateWallet: '/cong-tac-vien/vi',
  affiliateApply: '/cong-tac-vien/dang-ky',
};

const byWhom: Record<CancelActor, string> = {
  BUYER: 'người mua',
  SELLER: 'shop',
  ADMIN: 'quản trị viên',
  SYSTEM: 'hệ thống',
};

/** Trạng thái đơn con có thông báo khi chuyển tới */
const NOTIFIED_STATUSES: ShopOrderStatus[] = [
  'TO_CONFIRM',
  'CONFIRMED',
  'CANCEL_REQUESTED',
  'CANCELLED',
  'SHIPPING',
  'DELIVERED',
  'COMPLETED',
  'RETURNING',
];

type NotifyType = Parameters<NotificationsService['notify']>[1]['type'];

/** Câu lý do gọn: bỏ dấu chấm cuối để ghép câu */
const reasonText = (s: string | null | undefined) => (s ?? '').trim().replace(/[.。]+$/, '');

/**
 * Soạn nội dung thông báo theo từng việc nghiệp vụ (MSG-02, bảng ở docs/phan-tich/13-quyet-dinh-p6.md mục 3)
 * rồi tạo thông báo trong cùng giao dịch của người gọi. Nội dung tiếng Việt cụ thể: mã đơn, tên shop, số tiền.
 */
@Injectable()
export class Notifier {
  constructor(private readonly notifications: NotificationsService) {}

  // ===== Đơn con (gọi từ OrderLifecycle.history: mọi lần đổi trạng thái đơn con) =====

  async orderTransition(
    tx: Tx,
    shopOrderId: string,
    from: ShopOrderStatus | null,
    to: ShopOrderStatus,
    actor: { type: CancelActor },
    note: string | null,
  ): Promise<void> {
    if (!NOTIFIED_STATUSES.includes(to)) return;
    const so = await tx.shopOrder.findUniqueOrThrow({
      where: { id: shopOrderId },
      include: {
        order: { select: { buyerId: true } },
        shop: { select: { ownerId: true, name: true } },
        returnRequest: { select: { status: true } },
      },
    });
    const shopName = so.shop.name ?? so.shopName;
    const buyer = (type: NotifyType, title: string, content: string) =>
      this.notifications.notify(tx, {
        userId: so.order.buyerId,
        type,
        title,
        content,
        link: links.buyerOrder(so.orderId),
      });
    const seller = (type: NotifyType, title: string, content: string) =>
      this.notifications.notify(tx, {
        userId: so.shop.ownerId,
        type,
        title,
        content,
        link: links.sellerOrder(so.id),
      });

    switch (to) {
      case 'TO_CONFIRM':
        await seller(
          'SHOP_ORDER_NEW',
          'Có đơn hàng mới',
          `Đơn ${so.code} (${money(so.subtotal)} tiền hàng) đang chờ shop xác nhận` +
            (so.confirmBefore ? `, hạn xác nhận ${vnTime(so.confirmBefore)}.` : '.'),
        );
        return;
      case 'CONFIRMED':
        if (from === 'CANCEL_REQUESTED') {
          const why = reasonText(note?.replace(/^Từ chối yêu cầu hủy:\s*/, ''));
          await buyer(
            'ORDER_CONFIRMED',
            'Shop từ chối yêu cầu hủy đơn',
            `${shopName} từ chối yêu cầu hủy đơn ${so.code}${why ? `: ${why}` : ''}. Đơn vẫn được giao như bình thường.`,
          );
          return;
        }
        await buyer(
          'ORDER_CONFIRMED',
          'Shop đã xác nhận đơn hàng',
          `${shopName} đã xác nhận đơn ${so.code} và đang chuẩn bị hàng để giao cho GHN.`,
        );
        return;
      case 'CANCEL_REQUESTED':
        await seller(
          'SHOP_ORDER_CANCEL_REQUESTED',
          'Người mua xin hủy đơn',
          `Người mua xin hủy đơn ${so.code}${note ? `: ${reasonText(note)}` : ''}. Hãy đồng ý hoặc từ chối trước khi GHN lấy hàng.`,
        );
        return;
      case 'CANCELLED': {
        const refund =
          so.refundStatus === 'PROCESSING' ? ` Sàn sẽ hoàn ${money(so.total)} cho bạn.` : '';
        // Người mua tự hủy thì không báo người mua; shop tự hủy thì không báo shop
        if (actor.type !== 'BUYER') {
          if (from === 'CANCEL_REQUESTED' && actor.type === 'SELLER') {
            await buyer(
              'ORDER_CANCELLED',
              'Shop đã đồng ý hủy đơn',
              `${shopName} đã đồng ý yêu cầu hủy đơn ${so.code} của bạn.${refund}`,
            );
          } else {
            const by = actor.type === 'SYSTEM' ? '' : ` bởi ${byWhom[actor.type]}`;
            await buyer(
              'ORDER_CANCELLED',
              'Đơn hàng đã bị hủy',
              `Đơn ${so.code} của ${shopName} đã bị hủy${by}. Lý do: ${reasonText(note) || 'không ghi'}.${refund}`,
            );
          }
        }
        // Đơn chưa thanh toán/chưa qua kiểm tra (PENDING) shop chưa thấy nên không báo shop
        if (actor.type !== 'SELLER' && from !== 'PENDING') {
          await seller(
            'SHOP_ORDER_CANCELLED',
            'Đơn hàng đã bị hủy',
            `Đơn ${so.code} đã bị hủy bởi ${byWhom[actor.type]}. Lý do: ${reasonText(note) || 'không ghi'}.`,
          );
        }
        return;
      }
      case 'SHIPPING':
        await buyer(
          'ORDER_SHIPPING',
          'Đơn hàng đang được giao',
          `GHN đã lấy hàng đơn ${so.code} của ${shopName} và đang giao tới bạn.`,
        );
        return;
      case 'DELIVERED':
        await buyer(
          'ORDER_DELIVERED',
          'Giao hàng thành công',
          `Đơn ${so.code} của ${shopName} đã được giao tới bạn. Nếu hàng có vấn đề, bạn có thể yêu cầu trả hàng trước khi đơn hoàn tất.`,
        );
        return;
      case 'COMPLETED':
        // Đơn hoàn tất vì yêu cầu trả hàng đã có kết quả: người mua đã nhận thông báo của yêu cầu đó
        if (so.returnRequest && so.returnRequest.status !== 'CANCELLED') return;
        await buyer(
          'ORDER_COMPLETED',
          'Đơn hàng đã hoàn tất',
          `Đơn ${so.code} của ${shopName} đã hoàn tất. Hãy đánh giá sản phẩm để giúp người mua khác nhé!`,
        );
        return;
      case 'RETURNING': {
        const refund =
          so.refundStatus === 'PROCESSING'
            ? ` Sàn sẽ hoàn ${money(so.total - buyerShippingFee(so))} tiền hàng cho bạn.`
            : '';
        await buyer(
          'ORDER_FAILED',
          'Giao hàng không thành công',
          `Đơn ${so.code} của ${shopName} giao không thành công, hàng đang được hoàn về shop.${refund}`,
        );
        await seller(
          'SHOP_DELIVERY_FAILED',
          'Giao hàng không thành công',
          `GHN giao đơn ${so.code} không thành công${note ? ` (${reasonText(note)})` : ''}, hàng đang được hoàn về shop. Kiểm tra hàng khi nhận lại.`,
        );
        return;
      }
      default:
        return;
    }
  }

  /** Khoản hoàn tiền vừa xong (refund.updated sang SUCCEEDED / MANUAL_DONE) */
  async refundDone(tx: Tx, p: RefundUpdatedPayload): Promise<void> {
    const order = await tx.order.findUnique({
      where: { id: p.orderId },
      select: { buyerId: true, code: true },
    });
    if (!order) return;
    const how = p.status === 'MANUAL_DONE' ? 'đã chuyển khoản hoàn' : 'đã hoàn';
    if (p.returnId) {
      const ret = await tx.returnRequest.findUnique({
        where: { id: p.returnId },
        select: { code: true },
      });
      await this.notifications.notify(tx, {
        userId: order.buyerId,
        type: 'REFUND_DONE',
        title: 'Hoàn tiền thành công',
        content: `Sàn ${how} ${money(p.amount)} cho yêu cầu trả hàng ${ret?.code ?? ''} (đơn ${order.code}).`,
        link: links.buyerReturn(p.returnId),
      });
      return;
    }
    const so = p.shopOrderId
      ? await tx.shopOrder.findUnique({ where: { id: p.shopOrderId }, select: { code: true } })
      : null;
    await this.notifications.notify(tx, {
      userId: order.buyerId,
      type: 'REFUND_DONE',
      title: 'Hoàn tiền thành công',
      content: `Sàn ${how} ${money(p.amount)} cho đơn ${so?.code ?? order.code}.`,
      link: links.buyerOrder(p.orderId),
    });
  }

  // ===== Trả hàng (gọi từ ReturnLifecycle) =====

  /** Có yêu cầu trả hàng mới: báo chủ shop */
  async returnRequested(tx: Tx, ret: ReturnRequest): Promise<void> {
    const so = await this.returnContext(tx, ret);
    await this.notifications.notify(tx, {
      userId: so.shop.ownerId,
      type: 'SHOP_RETURN_REQUESTED',
      title: 'Có yêu cầu trả hàng mới',
      content:
        `Người mua yêu cầu trả hàng ${ret.code} cho đơn ${so.code}, xin hoàn ${money(ret.refundAmount)}.` +
        (ret.deadline ? ` Hãy trả lời trước ${vnTime(ret.deadline)}.` : ''),
      link: links.sellerReturn(ret.id),
    });
  }

  /** Yêu cầu được chấp nhận: gửi hàng về qua GHN, hoặc hoàn tiền ngay không cần gửi trả */
  async returnAccepted(
    tx: Tx,
    ret: ReturnRequest,
    mode: { refundNow: number } | { shipBefore: Date | null },
  ): Promise<void> {
    const so = await this.returnContext(tx, ret);
    const content =
      'refundNow' in mode
        ? `Yêu cầu trả hàng ${ret.code} đã được chấp nhận: sàn hoàn ${money(mode.refundNow)} cho bạn, không cần gửi trả hàng.`
        : `Yêu cầu trả hàng ${ret.code} đã được chấp nhận. GHN sẽ tới lấy hàng, bạn hãy gửi hàng` +
          (mode.shipBefore ? ` trước ${vnTime(mode.shipBefore)}.` : '.');
    await this.notifications.notify(tx, {
      userId: so.order.buyerId,
      type: 'RETURN_ACCEPTED',
      title: 'Yêu cầu trả hàng được chấp nhận',
      content,
      link: links.buyerReturn(ret.id),
    });
  }

  async returnRejected(tx: Tx, ret: ReturnRequest, reason: string, disputeBefore: Date) {
    const so = await this.returnContext(tx, ret);
    await this.notifications.notify(tx, {
      userId: so.order.buyerId,
      type: 'RETURN_REJECTED',
      title: 'Shop từ chối yêu cầu trả hàng',
      content: `${so.shop.name ?? so.shopName} từ chối yêu cầu ${ret.code}: ${reasonText(reason)}. Bạn có thể khiếu nại trước ${vnTime(disputeBefore)}.`,
      link: links.buyerReturn(ret.id),
    });
  }

  async returnRefunding(tx: Tx, ret: ReturnRequest, amount: number): Promise<void> {
    const so = await this.returnContext(tx, ret);
    await this.notifications.notify(tx, {
      userId: so.order.buyerId,
      type: 'RETURN_REFUNDING',
      title: 'Yêu cầu trả hàng được hoàn tiền',
      content: `Yêu cầu ${ret.code} được hoàn ${money(amount)}. Tiền đang được chuyển về cho bạn.`,
      link: links.buyerReturn(ret.id),
    });
  }

  /** Yêu cầu đóng/hủy không hoàn tiền mà không phải do chính người mua hủy */
  async returnClosed(tx: Tx, ret: ReturnRequest, cancelled: boolean, note: string) {
    const so = await this.returnContext(tx, ret);
    await this.notifications.notify(tx, {
      userId: so.order.buyerId,
      type: 'RETURN_CLOSED',
      title: cancelled ? 'Yêu cầu trả hàng đã hủy' : 'Yêu cầu trả hàng đã đóng',
      content: `Yêu cầu ${ret.code} ${cancelled ? 'đã hủy' : 'đã đóng'}, không hoàn tiền. ${reasonText(note)}.`,
      link: links.buyerReturn(ret.id),
    });
  }

  /** Admin phân xử tranh chấp: báo chủ shop kết quả */
  async disputeDecided(tx: Tx, p: DisputeDecidedPayload): Promise<void> {
    const ret = await tx.returnRequest.findUnique({ where: { id: p.returnId } });
    if (!ret) return;
    const so = await this.returnContext(tx, ret);
    const result =
      p.decision === 'ACCEPT_RETURN'
        ? 'chấp nhận trả hàng, người mua gửi hàng về shop'
        : p.decision === 'REFUND' && (p.refundAmount ?? 0) > 0
          ? `hoàn ${money(Math.min(p.refundAmount ?? 0, ret.refundAmount))} cho người mua`
          : 'không hoàn tiền cho người mua';
    await this.notifications.notify(tx, {
      userId: so.shop.ownerId,
      type: 'SHOP_RETURN_RESULT',
      title: 'Kết quả phân xử trả hàng',
      content: `Admin đã phân xử yêu cầu ${ret.code} (đơn ${so.code}): ${result}. ${reasonText(p.note)}.`,
      link: links.sellerReturn(ret.id),
    });
  }

  // ===== Shop =====

  /** Hồ sơ mở shop / đổi thông tin được duyệt hoặc bị từ chối */
  async shopApplication(
    tx: Tx,
    shopId: string,
    type: ApplicationType,
    status: 'APPROVED' | 'REJECTED',
    shopName: string,
    reason: string | null,
  ): Promise<void> {
    const shop = await tx.shop.findUniqueOrThrow({
      where: { id: shopId },
      select: { ownerId: true },
    });
    const register = type === 'REGISTER';
    const approved = status === 'APPROVED';
    await this.notifications.notify(tx, {
      userId: shop.ownerId,
      type: approved ? 'SHOP_APPROVED' : 'SHOP_REJECTED',
      title: register
        ? approved
          ? 'Shop đã được duyệt'
          : 'Hồ sơ mở shop chưa được duyệt'
        : approved
          ? 'Yêu cầu đổi thông tin shop đã được duyệt'
          : 'Yêu cầu đổi thông tin shop bị từ chối',
      content: register
        ? approved
          ? `Chúc mừng! Shop ${shopName} đã được duyệt. Bạn vào Kênh người bán để đăng sản phẩm nhé.`
          : `Hồ sơ mở shop ${shopName} bị từ chối: ${reasonText(reason)}. Bạn sửa lại hồ sơ rồi nộp lại nhé.`
        : approved
          ? `Thông tin mới của shop ${shopName} đã được áp dụng.`
          : `Yêu cầu đổi thông tin shop ${shopName} bị từ chối: ${reasonText(reason)}.`,
      link: register ? (approved ? links.sellerHome : links.myShop) : links.sellerProfile,
      // Kết quả hồ sơ mở shop ở khu mua hàng (lúc đó chưa vào được Kênh người bán); đổi thông tin ở Kênh người bán
      area: register ? 'BUYER' : 'SELLER',
    });
  }

  async shopSuspension(
    tx: Tx,
    shopId: string,
    action: 'SUSPEND' | 'RESTORE',
    reason: string,
  ): Promise<void> {
    const shop = await tx.shop.findUniqueOrThrow({
      where: { id: shopId },
      select: { ownerId: true, name: true },
    });
    const suspended = action === 'SUSPEND';
    await this.notifications.notify(tx, {
      userId: shop.ownerId,
      type: suspended ? 'SHOP_SUSPENDED' : 'SHOP_RESTORED',
      title: suspended ? 'Shop bị tạm ngừng bán' : 'Shop đã được khôi phục',
      content: suspended
        ? `Shop ${shop.name ?? ''} bị đình chỉ: ${reasonText(reason)}. Sản phẩm tạm ẩn khỏi sàn, các đơn chưa giao cho GHN đã được hủy.`
        : `Shop ${shop.name ?? ''} đã hoạt động trở lại. Ghi chú của quản trị viên: ${reasonText(reason)}.`,
      link: links.sellerProfile,
    });
  }

  // ===== Cộng tác viên (P7) =====

  /** Hồ sơ CTV được duyệt / bị từ chối, CTV bị khóa / được mở */
  async affiliateDecision(
    tx: Tx,
    userId: string,
    action: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'RESTORE',
    reason: string | null,
  ): Promise<void> {
    const text = {
      APPROVE: {
        type: 'AFFILIATE_APPROVED',
        title: 'Bạn đã là cộng tác viên',
        content:
          'Hồ sơ cộng tác viên đã được duyệt. Bạn vào khu Cộng tác viên để lấy link tiếp thị sản phẩm nhé.',
        link: links.affiliateHome,
      },
      REJECT: {
        type: 'AFFILIATE_REJECTED',
        title: 'Hồ sơ cộng tác viên chưa được duyệt',
        content: `Hồ sơ cộng tác viên bị từ chối: ${reasonText(reason)}. Bạn sửa lại hồ sơ rồi nộp lại nhé.`,
        link: links.affiliateApply,
      },
      SUSPEND: {
        type: 'AFFILIATE_SUSPENDED',
        title: 'Tài khoản cộng tác viên bị khóa',
        content: `Tài khoản cộng tác viên bị khóa: ${reasonText(reason)}. Link của bạn tạm ngừng tính đơn mới, các đơn đã có vẫn được tính hoa hồng.`,
        link: links.affiliateHome,
      },
      RESTORE: {
        type: 'AFFILIATE_RESTORED',
        title: 'Tài khoản cộng tác viên đã được mở',
        content: `Tài khoản cộng tác viên hoạt động trở lại. Ghi chú của quản trị viên: ${reasonText(reason)}.`,
        link: links.affiliateHome,
      },
    } as const;
    await this.notifications.notify(tx, { userId, ...text[action] });
  }

  /** Có đơn mới qua link của CTV */
  async affiliateOrder(
    tx: Tx,
    userId: string,
    shopOrderCode: string,
    commission: number,
  ): Promise<void> {
    await this.notifications.notify(tx, {
      userId,
      type: 'AFFILIATE_ORDER',
      title: 'Có đơn mới qua link của bạn',
      content: `Đơn ${shopOrderCode} được đặt qua link của bạn, hoa hồng dự kiến ${money(commission)}. Hoa hồng sang khả dụng khi đơn hoàn tất.`,
      link: links.affiliateOrders,
    });
  }

  /** Yêu cầu rút tiền đổi trạng thái (withdrawal.updated) */
  async withdrawal(tx: Tx, p: WithdrawalUpdatedPayload): Promise<void> {
    const amount = money(p.amount);
    const whose = p.owner.type === 'SHOP' ? 'của shop' : 'của bạn';
    const text = {
      APPROVED: {
        type: 'WITHDRAWAL_APPROVED',
        title: 'Yêu cầu rút tiền đã được duyệt',
        content: `Yêu cầu rút ${amount} đã được duyệt, sàn sẽ chuyển khoản tới tài khoản ${whose}.`,
      },
      REJECTED: {
        type: 'WITHDRAWAL_REJECTED',
        title: 'Yêu cầu rút tiền bị từ chối',
        content: `Yêu cầu rút ${amount} bị từ chối${p.reason ? `: ${reasonText(p.reason)}` : ''}. Số tiền đã trở lại số dư khả dụng.`,
      },
      PAID: {
        type: 'WITHDRAWAL_PAID',
        title: 'Đã chuyển tiền rút',
        content: `Sàn đã chuyển khoản ${amount} tới tài khoản ngân hàng ${whose}.`,
      },
      FAILED: {
        type: 'WITHDRAWAL_FAILED',
        title: 'Chuyển tiền rút không thành công',
        content: `Chuyển khoản ${amount} không thành công${p.reason ? `: ${reasonText(p.reason)}` : ''}. Số tiền đã được mở khóa về số dư khả dụng, bạn có thể gửi yêu cầu mới.`,
      },
    } as const;
    await this.notifications.notify(tx, {
      userId: p.owner.userId,
      ...text[p.status],
      link: p.owner.type === 'SHOP' ? links.sellerFinance : links.affiliateWallet,
      group: p.owner.type === 'SHOP' ? 'SELLER' : 'AFFILIATE',
      area: p.owner.type === 'SHOP' ? 'SELLER' : 'AFFILIATE',
    });
  }

  // ===== Bộ thông báo đầy đủ (tài liệu 26) =====

  /**
   * Đặt hàng: một thông báo (và email) cho cả đơn tổng. Đơn VNPay chưa trả tiền thì báo "đang chờ thanh toán" (đặt xong
   * chưa phải là xong); trả xong có thông báo riêng (paymentSucceeded). Đơn COD: đặt hàng thành công.
   */
  async orderPlaced(
    tx: Tx,
    o: {
      id: string;
      code: string;
      buyerId: string;
      total: number;
      paymentMethod: string;
      payBefore: Date | null;
      shopNames: string[];
    },
  ): Promise<void> {
    const shops = o.shopNames.length === 1 ? o.shopNames[0]! : `${o.shopNames.length} shop`;
    const pay =
      o.paymentMethod === 'COD'
        ? 'Bạn trả tiền khi nhận hàng.'
        : `Hãy thanh toán qua VNPay${o.payBefore ? ` trước ${vnTime(o.payBefore)}` : ''}, quá hạn đơn sẽ tự hủy.`;
    await this.notifications.notify(tx, {
      userId: o.buyerId,
      type: 'ORDER_PLACED',
      title:
        o.paymentMethod === 'COD'
          ? `Đặt hàng thành công: đơn ${o.code}`
          : `Đơn ${o.code} đang chờ thanh toán`,
      content: `Đơn ${o.code} từ ${shops}, tổng ${money(o.total)}. ${pay}`,
      link: links.buyerOrder(o.id),
    });
  }

  /** Thanh toán VNPay thành công (biên nhận) */
  async paymentSucceeded(
    tx: Tx,
    o: { id: string; code: string; buyerId: string },
    amount: number,
    paidAt: Date,
  ): Promise<void> {
    await this.notifications.notify(tx, {
      userId: o.buyerId,
      type: 'PAYMENT_SUCCEEDED',
      title: `Đã nhận thanh toán đơn ${o.code}`,
      content: `Sàn đã nhận ${money(amount)} qua VNPay lúc ${vnTime(paidAt)} cho đơn ${o.code}. Shop sẽ xác nhận và giao hàng cho bạn.`,
      link: links.buyerOrder(o.id),
    });
  }

  /** Đơn bị giữ để sàn kiểm tra thêm (order_check.held) */
  async orderUnderReview(tx: Tx, p: OrderCheckHeldPayload): Promise<void> {
    const order = await tx.order.findUnique({
      where: { id: p.orderId },
      select: { id: true, code: true, buyerId: true },
    });
    if (!order) throw new Error(`Chưa có đơn ${p.orderId}`);
    await this.notifications.notify(tx, {
      userId: order.buyerId,
      type: 'ORDER_UNDER_REVIEW',
      title: `Đơn ${order.code} đang được kiểm tra`,
      content: `Đơn ${order.code} có giá trị lớn nên sàn kiểm tra thêm trước khi chuyển cho shop. Kết quả có trước ${vnTime(new Date(p.deadline))}, thường sớm hơn nhiều.`,
      link: links.buyerOrder(order.id),
    });
  }

  /** Người mua khiếu nại yêu cầu trả hàng lên sàn: báo shop nộp bằng chứng */
  async disputeOpened(
    tx: Tx,
    ret: Pick<ReturnRequest, 'id' | 'code' | 'shopOrderId'>,
    deadline: Date | null,
  ): Promise<void> {
    const so = await this.returnContext(tx, ret);
    await this.notifications.notify(tx, {
      userId: so.shop.ownerId,
      type: 'SHOP_DISPUTE_OPENED',
      title: `Người mua khiếu nại yêu cầu ${ret.code}`,
      content: `Người mua đã khiếu nại yêu cầu trả hàng ${ret.code} (đơn ${so.code}) lên sàn. Bổ sung lời giải trình và bằng chứng${deadline ? ` trước ${vnTime(deadline)}` : ''} để admin phân xử.`,
      link: links.sellerReturn(ret.id),
    });
  }

  /** Tiền đơn hàng (và hoa hồng CTV) vào số dư khả dụng (earnings.released) */
  async earningsReleased(tx: Tx, p: EarningsReleasedPayload): Promise<void> {
    if (p.sellerAmount > 0) {
      const shop = await tx.shop.findUnique({ where: { id: p.shopId }, select: { ownerId: true } });
      if (shop) {
        await this.notifications.notify(tx, {
          userId: shop.ownerId,
          type: 'SHOP_EARNING_RELEASED',
          title: 'Tiền đơn hàng đã vào số dư khả dụng',
          content: `${money(p.sellerAmount)} của đơn ${p.shopOrderCode} đã vào số dư khả dụng, rút được ngay.`,
          link: links.sellerFinance,
        });
      }
    }
    if (p.affiliate) {
      const aff = await tx.affiliate.findUnique({
        where: { id: p.affiliate.affiliateId },
        select: { userId: true },
      });
      if (aff) {
        await this.notifications.notify(tx, {
          userId: aff.userId,
          type: 'AFFILIATE_COMMISSION_RELEASED',
          title: 'Hoa hồng đã vào số dư khả dụng',
          content: `Hoa hồng ${money(p.affiliate.commission)} của đơn ${p.shopOrderCode} đã vào số dư khả dụng, rút được ngay.`,
          link: links.affiliateWallet,
        });
      }
    }
  }

  /** Hoa hồng của CTV bị hủy hoặc giảm (affiliate_commission.reversed) */
  async commissionReversed(tx: Tx, p: AffiliateCommissionReversedPayload): Promise<void> {
    const aff = await tx.affiliate.findUnique({
      where: { id: p.affiliateId },
      select: { userId: true },
    });
    if (!aff) return;
    const why =
      p.reason === 'CANCELLED'
        ? 'đơn đã bị hủy hoặc không giao được'
        : 'người mua trả lại một phần hoặc toàn bộ hàng';
    await this.notifications.notify(tx, {
      userId: aff.userId,
      type: 'AFFILIATE_COMMISSION_REVERSED',
      title: 'Hoa hồng bị trừ',
      content: `Hoa hồng ${money(p.amount)} của đơn ${p.shopOrderCode} bị trừ vì ${why}.`,
      link: links.affiliateOrders,
    });
  }

  /** Admin điều chỉnh ví (wallet.adjusted) */
  async walletAdjusted(tx: Tx, p: WalletAdjustedPayload): Promise<void> {
    if (p.owner.type !== 'SHOP') return;
    const shop = await tx.shop.findUnique({
      where: { id: p.owner.shopId },
      select: { ownerId: true },
    });
    if (!shop) return;
    const plus = p.amount > 0;
    await this.notifications.notify(tx, {
      userId: shop.ownerId,
      type: 'SHOP_WALLET_ADJUSTED',
      title: plus ? 'Ví được cộng tiền' : 'Ví bị trừ tiền',
      content: `Sàn đã ${plus ? 'cộng' : 'trừ'} ${money(Math.abs(p.amount))} ${plus ? 'vào' : 'khỏi'} số dư khả dụng. Lý do: ${reasonText(p.reason)}.`,
      link: links.sellerFinance,
    });
  }

  /** Một phân loại vừa chạm ngưỡng sắp hết hàng shop đặt */
  async lowStock(
    tx: Tx,
    v: {
      ownerId: string;
      productId: string;
      productName: string;
      variantName: string;
      available: number;
      threshold: number;
    },
  ): Promise<void> {
    const name = v.variantName ? `"${v.productName}" (${v.variantName})` : `"${v.productName}"`;
    await this.notifications.notify(tx, {
      userId: v.ownerId,
      type: 'SHOP_LOW_STOCK',
      title: 'Sản phẩm sắp hết hàng',
      content:
        v.available > 0
          ? `${name} chỉ còn ${v.available} sản phẩm (ngưỡng báo ${v.threshold}). Nhập thêm hàng để không bị hết.`
          : `${name} đã hết hàng. Nhập thêm hàng để tiếp tục bán.`,
      link: `/kenh-nguoi-ban/san-pham/${v.productId}`,
    });
  }

  private returnContext(tx: Tx, ret: Pick<ReturnRequest, 'shopOrderId'>) {
    return tx.shopOrder.findUniqueOrThrow({
      where: { id: ret.shopOrderId },
      select: {
        code: true,
        shopName: true,
        order: { select: { buyerId: true } },
        shop: { select: { ownerId: true, name: true } },
      },
    });
  }
}
