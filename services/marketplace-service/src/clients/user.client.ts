import { Injectable, Logger } from '@nestjs/common';
import { AppError } from '@san/nest-common';
import { AppConfig } from '../config';

/** Số mã tài khoản mỗi lần hỏi user-service */
const ID_PAGE = 1000;

/** Một địa chỉ trong sổ địa chỉ của buyer (user-service) */
export interface BuyerAddress {
  id: string;
  receiverName: string;
  phone: string;
  provinceId: number;
  districtId: number;
  wardCode: string;
  provinceName: string;
  districtName: string;
  wardName: string;
  street: string;
  isDefault: boolean;
}

/**
 * Gọi REST của user-service (chủ dữ liệu sổ địa chỉ) bằng vé đăng nhập của chính buyer,
 * nên user-service tự kiểm đó là địa chỉ của người đang đặt hàng.
 */
@Injectable()
export class UserClient {
  private readonly logger = new Logger(UserClient.name);

  constructor(private readonly config: AppConfig) {}

  /**
   * Mã mọi tài khoản đang hoạt động (MSG-03), gọi bằng vé của chính admin nên user-service tự kiểm bộ quyền
   * SYSTEM. Lấy theo từng đợt 1.000.
   */
  async activeUserIds(authorization: string): Promise<string[]> {
    const out: string[] = [];
    let after = '';
    for (;;) {
      let ids: string[];
      try {
        const res = await fetch(
          `${this.config.userApiUrl}/admin/users/ids?limit=${ID_PAGE}${after ? `&after=${after}` : ''}`,
          { headers: { Authorization: authorization }, signal: AbortSignal.timeout(10_000) },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        ids = ((await res.json()) as { ids: string[] }).ids;
      } catch (e) {
        this.logger.error(`Không lấy được danh sách tài khoản: ${(e as Error).message}`);
        throw new AppError(
          503,
          'USER_SERVICE_UNAVAILABLE',
          'Chưa lấy được danh sách người dùng, bạn thử lại sau ít phút.',
        );
      }
      out.push(...ids);
      if (ids.length < ID_PAGE) return out;
      after = ids[ids.length - 1]!;
    }
  }

  async addresses(authorization: string): Promise<BuyerAddress[]> {
    try {
      const res = await fetch(`${this.config.userApiUrl}/me/addresses`, {
        headers: { Authorization: authorization },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as BuyerAddress[];
    } catch (e) {
      this.logger.error(`Không lấy được sổ địa chỉ: ${(e as Error).message}`);
      throw new AppError(
        503,
        'USER_SERVICE_UNAVAILABLE',
        'Chưa lấy được sổ địa chỉ, bạn thử lại sau ít phút.',
      );
    }
  }
}
