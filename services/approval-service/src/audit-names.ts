import { Injectable } from '@nestjs/common';
import {
  auditIds,
  auditKey,
  auditMoney,
  type AuditTarget,
  type AuditTargetNamer,
} from '@san/nest-common';
import type { AffiliateApplicationData, ShopApplicationData } from '@san/shared';
import { PrismaService } from './prisma.service';

/**
 * Tên đối tượng trong nhật ký thao tác của approval-service (QT-25). Shop, sản phẩm, đơn… thuộc marketplace-service
 * nhưng approval-service đã giữ bản sao lúc nhận hồ sơ (tên shop, mã đơn, tên sản phẩm bị báo cáo), nên tra tại chỗ.
 */
@Injectable()
export class ApprovalAuditNames implements AuditTargetNamer {
  constructor(private readonly prisma: PrismaService) {}

  async names(targets: AuditTarget[]): Promise<Map<string, string>> {
    const ids = (type: string) => auditIds(targets, type);
    const db = this.prisma;
    const names = new Map<string, string>();
    const put = (type: string, id: string, name: string | null | undefined) => {
      const key = auditKey(type, id);
      if (name && !names.has(key)) names.set(key, name);
    };
    const shopIds = ids('SHOP');
    const productIds = ids('PRODUCT');
    const reviewIds = ids('REVIEW');
    const [shops, violations, reports, affiliates, disputes, checks, withdrawals] =
      await Promise.all([
        shopIds.length
          ? db.shopApproval.findMany({
              where: { shopId: { in: shopIds } },
              orderBy: { submittedAt: 'desc' },
              select: { shopId: true, data: true },
            })
          : [],
        shopIds.length || productIds.length || reviewIds.length
          ? db.violation.findMany({
              where: { targetId: { in: [...shopIds, ...productIds, ...reviewIds] } },
              orderBy: { createdAt: 'desc' },
              select: { targetType: true, targetId: true, targetName: true },
            })
          : [],
        ids('REPORT').length
          ? db.violation.findMany({
              where: { id: { in: ids('REPORT') } },
              select: { id: true, targetName: true },
            })
          : [],
        ids('AFFILIATE').length
          ? db.affiliateApproval.findMany({
              where: { affiliateId: { in: ids('AFFILIATE') } },
              orderBy: { submittedAt: 'desc' },
              select: { affiliateId: true, userName: true, data: true },
            })
          : [],
        ids('SHOP_ORDER').length || ids('RETURN').length
          ? db.dispute.findMany({
              where: {
                OR: [
                  { shopOrderId: { in: ids('SHOP_ORDER') } },
                  { returnId: { in: ids('RETURN') } },
                ],
              },
              select: { shopOrderId: true, shopOrderCode: true, returnId: true, returnCode: true },
            })
          : [],
        ids('ORDER').length
          ? db.orderCheck.findMany({
              where: { orderId: { in: ids('ORDER') } },
              select: { orderId: true, orderCode: true },
            })
          : [],
        ids('WITHDRAWAL').length
          ? db.withdrawalApproval.findMany({
              where: { withdrawalId: { in: ids('WITHDRAWAL') } },
              select: { withdrawalId: true, displayName: true, amount: true },
            })
          : [],
      ]);
    // Bản mới nhất đứng trước: tên shop theo hồ sơ gần nhất
    for (const s of shops) put('SHOP', s.shopId, (s.data as unknown as ShopApplicationData)?.name);
    for (const v of violations) put(v.targetType, v.targetId, v.targetName);
    for (const r of reports) put('REPORT', r.id, r.targetName);
    for (const a of affiliates) {
      const data = a.data as unknown as AffiliateApplicationData | null;
      put('AFFILIATE', a.affiliateId, data?.displayName || a.userName);
    }
    for (const d of disputes) {
      put('SHOP_ORDER', d.shopOrderId, d.shopOrderCode);
      if (d.returnId) put('RETURN', d.returnId, d.returnCode);
    }
    for (const c of checks) put('ORDER', c.orderId, c.orderCode);
    for (const w of withdrawals) {
      put('WITHDRAWAL', w.withdrawalId, `${w.displayName} · ${auditMoney(w.amount)}`);
    }
    return names;
  }
}
