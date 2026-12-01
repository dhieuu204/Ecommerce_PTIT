import { Injectable } from '@nestjs/common';
import { AppError, type AuthUser } from '@san/nest-common';
import type { Prisma, ShopOrderStatus } from '../../generated/prisma';
import { buyerShippingFee } from '../checkout/pricing';
import { buildXlsx, vnCell, type XlsxCell } from '../common/xlsx';
import { PrismaService } from '../prisma.service';
import { requireSellerShop } from '../products/seller-shop';
import { resolveRange } from '../reports/report-range';
import type { ExportOrdersQuery } from './dto/orders.dto';
import { OrdersService } from './orders.service';

/** Kết quả xác nhận hàng loạt: đơn không xác nhận được kèm lý do, các đơn khác vẫn xác nhận */
export interface BulkConfirmResult {
  confirmed: number;
  failed: Array<{ id: string; code: string; reason: string }>;
}

const STATUS_LABEL: Record<ShopOrderStatus, string> = {
  PENDING: 'Chờ thanh toán / duyệt',
  TO_CONFIRM: 'Chờ xác nhận',
  CONFIRMED: 'Chờ lấy hàng',
  CANCEL_REQUESTED: 'Yêu cầu hủy',
  SHIPPING: 'Đang giao',
  DELIVERED: 'Đã giao',
  COMPLETED: 'Hoàn tất',
  RETURNING: 'Đang hoàn',
  RETURNED: 'Chờ nhận hàng hoàn',
  FAILED: 'Giao thất bại',
  INCIDENT: 'Sự cố',
  INCIDENT_RESOLVED: 'Đã xử lý sự cố',
  CANCELLED: 'Đã hủy',
};

/** Nhiều nhất bao nhiêu đơn trong một file xuất */
const MAX_EXPORT_ORDERS = 5000;

/** Xác nhận nhiều đơn và xuất Excel đơn của shop (SHP-12) */
@Injectable()
export class OrdersBulkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
  ) {}

  /** Lần lượt từng đơn (mỗi đơn tạo một vận đơn GHN); đơn lỗi không chặn các đơn sau */
  async confirm(user: AuthUser, ids: string[]): Promise<BulkConfirmResult> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const rows = await this.prisma.shopOrder.findMany({
      where: { id: { in: ids }, shopId: shop.id },
      select: { id: true, code: true },
    });
    const codes = new Map(rows.map((r) => [r.id, r.code]));
    const result: BulkConfirmResult = { confirmed: 0, failed: [] };
    for (const id of ids) {
      const code = codes.get(id);
      if (!code) {
        result.failed.push({ id, code: '', reason: 'Không tìm thấy đơn.' });
        continue;
      }
      try {
        await this.orders.sellerConfirm(user, id);
        result.confirmed++;
      } catch (e) {
        if (!(e instanceof AppError)) throw e;
        result.failed.push({ id, code, reason: e.message });
      }
    }
    return result;
  }

  /** Xuất Excel đơn đặt trong khoảng ngày (mặc định 30 ngày): mỗi dòng hàng một dòng */
  async export(user: AuthUser, q: ExportOrdersQuery): Promise<Buffer> {
    const shop = await requireSellerShop(this.prisma, user.id);
    const range = resolveRange(q);
    const where: Prisma.ShopOrderWhereInput = {
      shopId: shop.id,
      createdAt: { gte: range.start, lt: range.end },
      ...(q.status ? { status: q.status } : {}),
    };
    if ((await this.prisma.shopOrder.count({ where })) > MAX_EXPORT_ORDERS) {
      throw new AppError(
        409,
        'TOO_MANY_ROWS',
        `Có hơn ${MAX_EXPORT_ORDERS.toLocaleString('vi-VN')} đơn, hãy chọn khoảng ngày ngắn hơn.`,
      );
    }
    const orders = await this.prisma.shopOrder.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        items: { orderBy: { id: 'asc' } },
        order: true,
        shipments: { where: { type: 'DELIVERY' }, orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    const data = orders.flatMap((so) =>
      so.items.map((item, i): XlsxCell[] => [
        so.code,
        vnCell(so.createdAt),
        STATUS_LABEL[so.status],
        so.order.paymentMethod === 'COD' ? 'COD' : 'VNPay',
        so.order.receiverName,
        so.order.address,
        so.shipments[0]?.ghnCode,
        item.productName,
        item.variantName,
        item.quantity,
        item.price,
        // Tiền của cả đơn chỉ ghi ở dòng đầu, để cộng cột không bị lặp
        ...(i === 0
          ? [
              so.subtotal,
              so.shopDiscount,
              buyerShippingFee(so),
              so.shopShippingDiscount,
              so.platformFee,
              so.sellerAmount,
            ]
          : [null, null, null, null, null, null]),
        vnCell(so.deliveredAt),
        vnCell(so.completedAt),
        so.cancelReason,
        i === 0 ? so.buyerNote : null,
      ]),
    );
    return buildXlsx(
      'Đơn hàng',
      [
        { header: 'Mã đơn', width: 20 },
        { header: 'Ngày đặt', width: 17 },
        { header: 'Trạng thái', width: 18 },
        { header: 'Thanh toán', width: 11 },
        { header: 'Người nhận', width: 20 },
        { header: 'Địa chỉ', width: 45 },
        { header: 'Mã vận đơn', width: 16 },
        { header: 'Sản phẩm', width: 40 },
        { header: 'Phân loại', width: 20 },
        { header: 'Số lượng', width: 10 },
        { header: 'Đơn giá (đ)', width: 13 },
        { header: 'Tiền hàng (đ)', width: 14 },
        { header: 'Voucher shop (đ)', width: 16 },
        { header: 'Phí ship người mua trả (đ)', width: 24 },
        { header: 'Phí ship shop chịu (đ)', width: 21 },
        { header: 'Phí sàn (đ)', width: 12 },
        { header: 'Dự kiến nhận (đ)', width: 16 },
        { header: 'Đã giao lúc', width: 17 },
        { header: 'Hoàn tất lúc', width: 17 },
        { header: 'Lý do hủy', width: 30 },
        { header: 'Lời nhắn của người mua', width: 30 },
      ],
      data,
    );
  }
}
