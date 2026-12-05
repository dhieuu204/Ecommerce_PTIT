import { Injectable, type OnModuleInit } from '@nestjs/common';
import { EventBus } from '@san/nest-common';
import {
  AFFILIATE_COMMISSION_REVERSED,
  EARNINGS_RELEASED,
  ORDER_CHECK_HELD,
  WALLET_ADJUSTED,
} from '@san/shared';
import type { Prisma } from '../../generated/prisma';
import { Notifier } from './notifier.service';

type Tx = Prisma.TransactionClient;

/**
 * Sự kiện của approval-service và payment-service chỉ dùng để báo người dùng (tài liệu 26): đơn bị giữ chờ duyệt,
 * tiền vào số dư khả dụng, hoa hồng bị trừ, ví bị điều chỉnh. Không đổi dữ liệu nghiệp vụ nào của marketplace.
 * Nhận trùng thì inbox bỏ qua nên không có thông báo trùng.
 */
@Injectable()
export class PartnerEvents implements OnModuleInit {
  constructor(
    private readonly events: EventBus,
    private readonly notifier: Notifier,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(ORDER_CHECK_HELD, (p, tx: Tx) => this.notifier.orderUnderReview(tx, p));
    this.events.subscribe(EARNINGS_RELEASED, (p, tx: Tx) => this.notifier.earningsReleased(tx, p));
    this.events.subscribe(AFFILIATE_COMMISSION_REVERSED, (p, tx: Tx) =>
      this.notifier.commissionReversed(tx, p),
    );
    this.events.subscribe(WALLET_ADJUSTED, (p, tx: Tx) => this.notifier.walletAdjusted(tx, p));
  }
}
