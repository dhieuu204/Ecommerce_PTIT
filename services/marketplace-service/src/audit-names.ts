import { Injectable } from '@nestjs/common';
import { auditIds, auditKey, type AuditTarget, type AuditTargetNamer } from '@san/nest-common';
import { REASON_GROUPS, type ReasonGroup } from '@san/shared';
import { PrismaService } from './prisma.service';
import type { SiteKey } from './site/site-defaults';

type Row = { id: string; name: string | null };

/** Tên các mục Thông tin sàn, như tiêu đề trên trang quản trị */
const SITE_NAMES: Record<SiteKey, string> = {
  brand: 'Tên sàn và logo',
  contact: 'Liên hệ',
  footer: 'Chân trang',
  theme: 'Màu chủ đạo',
  assistant: 'Trợ lý AI',
};

/** Đối tượng không có bảng riêng, mã là chữ cố định: đặt tên theo mã */
function fixedName({ targetType, targetId }: AuditTarget): string | undefined {
  switch (targetType) {
    case 'REASONS':
      return Object.hasOwn(REASON_GROUPS, targetId)
        ? REASON_GROUPS[targetId as ReasonGroup].label
        : undefined;
    case 'SITE':
      return Object.hasOwn(SITE_NAMES, targetId) ? SITE_NAMES[targetId as SiteKey] : undefined;
    case 'FLASH_SALE':
      return targetId === 'hours' ? 'Khung giờ' : undefined;
    case 'PAGE_SECTION':
      return targetId === 'home' ? '(cả trang)' : undefined;
    default:
      return undefined;
  }
}

/**
 * Tên đối tượng trong nhật ký thao tác của marketplace-service (QT-25): shop, đơn, sản phẩm, voucher, nội dung sàn…
 * Danh sách lý do, mục thông tin sàn, khung giờ Flash Sale không có bảng riêng: đặt tên theo mã. Mục cấu hình thì trang
 * web lấy tên từ trang Cấu hình chính sách.
 */
@Injectable()
export class MarketAuditNames implements AuditTargetNamer {
  constructor(private readonly prisma: PrismaService) {}

  async names(targets: AuditTarget[]): Promise<Map<string, string>> {
    const ids = (type: string) => auditIds(targets, type);
    const db = this.prisma;
    const lookups: Array<[string, (ids: string[]) => Promise<Row[]>]> = [
      [
        'SHOP',
        (id) => db.shop.findMany({ where: { id: { in: id } }, select: { id: true, name: true } }),
      ],
      [
        'ORDER',
        (id) =>
          db.order
            .findMany({ where: { id: { in: id } }, select: { id: true, code: true } })
            .then((r) => r.map((o) => ({ id: o.id, name: o.code }))),
      ],
      [
        'SHOP_ORDER',
        (id) =>
          db.shopOrder
            .findMany({ where: { id: { in: id } }, select: { id: true, code: true } })
            .then((r) => r.map((o) => ({ id: o.id, name: o.code }))),
      ],
      [
        'PRODUCT',
        (id) =>
          db.product.findMany({ where: { id: { in: id } }, select: { id: true, name: true } }),
      ],
      [
        'RETURN',
        (id) =>
          db.returnRequest
            .findMany({ where: { id: { in: id } }, select: { id: true, code: true } })
            .then((r) => r.map((o) => ({ id: o.id, name: o.code }))),
      ],
      [
        'CATEGORY',
        (id) =>
          db.category.findMany({ where: { id: { in: id } }, select: { id: true, name: true } }),
      ],
      [
        'VOUCHER',
        (id) =>
          db.voucher
            .findMany({ where: { id: { in: id } }, select: { id: true, code: true } })
            .then((r) => r.map((v) => ({ id: v.id, name: v.code }))),
      ],
      [
        'BRAND',
        (id) => db.brand.findMany({ where: { id: { in: id } }, select: { id: true, name: true } }),
      ],
      [
        'BANNER',
        (id) =>
          db.banner
            .findMany({ where: { id: { in: id } }, select: { id: true, alt: true } })
            .then((r) => r.map((b) => ({ id: b.id, name: b.alt }))),
      ],
      [
        'PAGE_SECTION',
        (id) =>
          db.pageSection
            .findMany({ where: { id: { in: id } }, select: { id: true, title: true } })
            .then((r) => r.map((s) => ({ id: s.id, name: s.title }))),
      ],
      [
        'PAGE',
        (id) =>
          db.page
            .findMany({ where: { id: { in: id } }, select: { id: true, title: true } })
            .then((r) => r.map((p) => ({ id: p.id, name: p.title }))),
      ],
      [
        'SHIPMENT',
        (id) =>
          db.shipment
            .findMany({ where: { id: { in: id } }, select: { id: true, clientCode: true } })
            .then((r) => r.map((s) => ({ id: s.id, name: s.clientCode }))),
      ],
      [
        'ANNOUNCEMENT',
        (id) =>
          db.announcement
            .findMany({ where: { id: { in: id } }, select: { id: true, title: true } })
            .then((r) => r.map((a) => ({ id: a.id, name: a.title }))),
      ],
    ];
    const found = await Promise.all(
      lookups.map(async ([type, find]) => {
        const list = ids(type);
        return list.length ? (await find(list)).map((r) => [type, r] as const) : [];
      }),
    );
    const names = new Map<string, string>();
    for (const [type, r] of found.flat()) if (r.name) names.set(auditKey(type, r.id), r.name);
    for (const target of targets) {
      const name = fixedName(target);
      if (name) names.set(auditKey(target.targetType, target.targetId), name);
    }
    return names;
  }
}
