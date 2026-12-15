import { Injectable } from '@nestjs/common';
import {
  auditIds,
  auditKey,
  auditMoney,
  type AuditTarget,
  type AuditTargetNamer,
} from '@san/nest-common';
import { PrismaService } from './prisma.service';

/**
 * Tên đối tượng trong nhật ký thao tác của payment-service (QT-25): yêu cầu rút tiền, khoản hoàn, giao dịch VNPay,
 * file và dòng đối soát COD.
 */
@Injectable()
export class PaymentAuditNames implements AuditTargetNamer {
  constructor(private readonly prisma: PrismaService) {}

  async names(targets: AuditTarget[]): Promise<Map<string, string>> {
    const ids = (type: string) => auditIds(targets, type);
    const db = this.prisma;
    const [withdrawals, refunds, payments, files, items] = await Promise.all([
      ids('WITHDRAWAL').length
        ? db.withdrawal.findMany({
            where: { id: { in: ids('WITHDRAWAL') } },
            select: { id: true, displayName: true, amount: true },
          })
        : [],
      ids('REFUND').length
        ? db.refund.findMany({
            where: { id: { in: ids('REFUND') } },
            select: { id: true, orderId: true, amount: true },
          })
        : [],
      ids('PAYMENT').length
        ? db.payment.findMany({
            where: { id: { in: ids('PAYMENT') } },
            select: { id: true, ref: true },
          })
        : [],
      ids('COD_RECONCILIATION').length
        ? db.codReconciliation.findMany({
            where: { id: { in: ids('COD_RECONCILIATION') } },
            select: { id: true, fileName: true },
          })
        : [],
      ids('COD_RECONCILIATION_ITEM').length
        ? db.codReconciliationItem.findMany({
            where: { id: { in: ids('COD_RECONCILIATION_ITEM') } },
            select: { id: true, ghnCode: true },
          })
        : [],
    ]);
    // Khoản hoàn: kèm mã đơn (bảng tiền của shop giữ mã đơn)
    const orderIds = [...new Set(refunds.map((r) => r.orderId))];
    const earnings = orderIds.length
      ? await db.sellerEarning.findMany({
          where: { orderId: { in: orderIds } },
          select: { orderId: true, orderCode: true },
          distinct: ['orderId'],
        })
      : [];
    const orderCode = new Map(earnings.map((e) => [e.orderId, e.orderCode]));

    const names = new Map<string, string>();
    for (const w of withdrawals) {
      names.set(auditKey('WITHDRAWAL', w.id), `${w.displayName} · ${auditMoney(w.amount)}`);
    }
    for (const r of refunds) {
      const code = orderCode.get(r.orderId);
      names.set(
        auditKey('REFUND', r.id),
        code ? `Đơn ${code} · ${auditMoney(r.amount)}` : auditMoney(r.amount),
      );
    }
    for (const p of payments) names.set(auditKey('PAYMENT', p.id), p.ref);
    for (const f of files) names.set(auditKey('COD_RECONCILIATION', f.id), f.fileName);
    for (const i of items) names.set(auditKey('COD_RECONCILIATION_ITEM', i.id), i.ghnCode);
    return names;
  }
}
