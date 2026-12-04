import { Injectable, Logger } from '@nestjs/common';
import { SettingsService } from '@san/nest-common';
import { GhnClient } from '../locations/ghn.client';
import { MarketSetting } from '../settings';

export type ShippingFeeSource = 'GHN' | 'FALLBACK' | 'FIXED';

export interface ShippingQuote {
  fee: number;
  /** GHN: giá thật; FALLBACK: GHN lỗi, dùng phí dự phòng; FIXED: chưa nối GHN */
  source: ShippingFeeSource;
}

export interface ShippingRoute {
  fromDistrictId: number;
  fromWardCode: string;
  toDistrictId: number;
  toWardCode: string;
  weight: number;
}

/** Giữ giá GHN của một tuyến trong 5 phút (tài liệu 20): giá GHN đổi theo bảng giá, không đổi từng phút */
export const FEE_CACHE_MS = 5 * 60_000;
/** Số tuyến nhớ tối đa; đầy thì bỏ tuyến cũ nhất */
export const FEE_CACHE_MAX = 5_000;

const routeKey = (r: ShippingRoute) =>
  `${r.fromDistrictId}|${r.fromWardCode}|${r.toDistrictId}|${r.toWardCode}|${r.weight}`;

/**
 * Phí ship của một đơn con (SHIP-01, quyết định P3 số 3). Có GHN_TOKEN thì hỏi GHN; GHN lỗi thì dùng phí
 * dự phòng (sàn chịu chênh lệch). Chưa có token thì dùng phí cố định trong cấu hình.
 *
 * Giá GHN thật được nhớ theo tuyến (nơi gửi, nơi nhận, cân nặng) trong bộ nhớ của từng bản service, để giờ cao
 * điểm (Flash Sale) không gọi GHN hàng trăm lần cho cùng một tuyến. Phí dự phòng khi GHN lỗi không được nhớ,
 * lần sau hỏi lại GHN. Nhiều yêu cầu cùng tuyến cùng lúc chỉ gọi GHN một lần.
 */
@Injectable()
export class ShippingFeeService {
  private readonly logger = new Logger(ShippingFeeService.name);
  private readonly cache = new Map<string, { fee: number; until: number }>();
  private readonly inflight = new Map<string, Promise<number>>();

  constructor(
    private readonly ghn: GhnClient,
    private readonly settings: SettingsService,
  ) {}

  async quote(route: ShippingRoute, now = Date.now()): Promise<ShippingQuote> {
    const fixed = await this.settings.get(MarketSetting.shippingFixedFee);
    if (!this.ghn.configured) return { fee: fixed, source: 'FIXED' };
    const key = routeKey(route);
    const hit = this.cache.get(key);
    if (hit && hit.until > now) return { fee: hit.fee, source: 'GHN' };
    try {
      return { fee: await this.ghnFee(key, route, now), source: 'GHN' };
    } catch (e) {
      this.logger.warn(`GHN tính phí lỗi, dùng phí dự phòng: ${(e as Error).message}`);
      return { fee: fixed, source: 'FALLBACK' };
    }
  }

  /** Gọi GHN một lần cho mỗi tuyến dù nhiều yêu cầu tới cùng lúc; thành công thì nhớ */
  private ghnFee(key: string, route: ShippingRoute, now: number): Promise<number> {
    const running = this.inflight.get(key);
    if (running) return running;
    const call = this.ghn
      .fee(route)
      .then((fee) => {
        if (this.cache.size >= FEE_CACHE_MAX) {
          this.cache.delete(this.cache.keys().next().value as string);
        }
        this.cache.set(key, { fee, until: now + FEE_CACHE_MS });
        return fee;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, call);
    return call;
  }
}
