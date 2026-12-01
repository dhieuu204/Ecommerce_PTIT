import { Injectable, Logger } from '@nestjs/common';
import { AppError } from '@san/nest-common';

/** Sản phẩm đang bán theo API công khai GET /products/{productId} của marketplace (phần dùng tới) */
export interface PublicProductInfo {
  id: string;
  name: string;
  /** Ảnh chung đầu tiên */
  image: string | null;
  shopId: string;
}

/** Sản phẩm theo API quản trị của marketplace (mọi trạng thái) */
export interface AdminProductInfo extends PublicProductInfo {
  ownerId: string;
}

/** Đánh giá theo API quản trị của marketplace */
export interface AdminReviewInfo {
  id: string;
  /** Nội dung rút gọn để xem lại lịch sử */
  summary: string;
  image: string | null;
  productId: string;
  shopId: string;
  /** Chủ shop được đánh giá và người viết: admin trùng một trong hai thì không được xử lý */
  ownerId: string;
  buyerId: string;
}

/** Phần dùng tới trong trả lời của marketplace */
interface ProductDetailBody {
  id: string;
  name: string;
  images: Array<{ url: string; option1Value: string | null }>;
  shop: { id: string };
}

const DEFAULT_URL = 'http://localhost:3002/api/market/v1';

/**
 * Gọi API công khai của marketplace-service lấy tên, ảnh và shop của sản phẩm khi người mua báo cáo vi phạm
 * (MOD-01, quyết định P6 mục 2 số 11). Không gửi vé đăng nhập: chỉ đọc dữ liệu ai cũng xem được.
 */
@Injectable()
export class MarketplaceClient {
  private readonly logger = new Logger(MarketplaceClient.name);
  private readonly baseUrl = (process.env.MARKETPLACE_API_URL || DEFAULT_URL).replace(/\/+$/, '');

  /** Sản phẩm đang bán; không có hoặc không đang bán → 404 NOT_FOUND; marketplace lỗi → 503 */
  async product(productId: string): Promise<PublicProductInfo> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/products/${encodeURIComponent(productId)}`, {
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) {
      this.logger.error(`Không gọi được marketplace-service: ${(e as Error).message}`);
      throw unavailable();
    }
    if (res.status === 404) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy sản phẩm hoặc sản phẩm không còn bán.');
    }
    if (!res.ok) {
      this.logger.error(`marketplace-service trả HTTP ${res.status} khi lấy sản phẩm ${productId}`);
      throw unavailable();
    }
    const body = (await res.json().catch(() => null)) as ProductDetailBody | null;
    if (!body?.id || !body.shop?.id) {
      this.logger.error(`marketplace-service trả dữ liệu sản phẩm ${productId} không đúng dạng`);
      throw unavailable();
    }
    const general = body.images?.find((img) => img.option1Value === null) ?? body.images?.[0];
    return { id: body.id, name: body.name, image: general?.url ?? null, shopId: body.shop.id };
  }

  /**
   * Sản phẩm bất kỳ trạng thái (MOD-02). Gọi bằng vé của chính admin nên marketplace tự kiểm bộ quyền
   * MODERATION.
   */
  async adminProduct(authorization: string, productId: string): Promise<AdminProductInfo> {
    const body = await this.admin<{
      id: string;
      name: string;
      image: string | null;
      shop: { id: string; ownerId: string };
    }>(authorization, `/admin/products/${encodeURIComponent(productId)}`, 'sản phẩm');
    return {
      id: body.id,
      name: body.name,
      image: body.image,
      shopId: body.shop.id,
      ownerId: body.shop.ownerId,
    };
  }

  /** Đánh giá (MOD-03), gọi bằng vé của chính admin */
  async adminReview(authorization: string, reviewId: string): Promise<AdminReviewInfo> {
    const body = await this.admin<{
      id: string;
      rating: number;
      content: string;
      buyer: { id: string; name: string };
      product: { id: string; name: string; image: string | null };
      shop: { id: string; ownerId: string };
    }>(authorization, `/admin/reviews/${encodeURIComponent(reviewId)}`, 'đánh giá');
    return {
      id: body.id,
      summary: `${body.rating} sao: ${text(body.content) || body.product.name}`.slice(0, 150),
      image: body.product.image,
      productId: body.product.id,
      shopId: body.shop.id,
      ownerId: body.shop.ownerId,
      buyerId: body.buyer.id,
    };
  }

  /** Chữ của lý do báo cáo đang dùng (ADM-07); không còn trong danh sách → null */
  async reportReason(code: string): Promise<string | null> {
    const lists = await this.get<{ REPORT?: Array<{ code: string; label: string }> }>('/reasons');
    if (!Array.isArray(lists.REPORT))
      throw unavailable('Chưa lấy được danh sách lý do, bạn thử lại.');
    return lists.REPORT.find((r) => r.code === code)?.label ?? null;
  }

  private async admin<T extends { id: string }>(
    authorization: string,
    path: string,
    what: string,
  ): Promise<T> {
    const body = await this.get<T>(path, authorization, what);
    if (!body?.id) throw unavailable();
    return body;
  }

  private async get<T>(path: string, authorization?: string, what = 'dữ liệu'): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        headers: authorization ? { Authorization: authorization } : {},
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) {
      this.logger.error(`Không gọi được marketplace-service: ${(e as Error).message}`);
      throw unavailable();
    }
    if (res.status === 404) throw new AppError(404, 'NOT_FOUND', `Không tìm thấy ${what}.`);
    if (!res.ok) {
      this.logger.error(`marketplace-service trả HTTP ${res.status} ở ${path}`);
      throw unavailable();
    }
    const body = (await res.json().catch(() => null)) as T | null;
    if (!body) throw unavailable();
    return body;
  }
}

const text = (s: unknown) => (typeof s === 'string' ? s : '');

function unavailable(message = 'Chưa lấy được dữ liệu từ sàn, bạn thử lại sau ít phút.'): AppError {
  return new AppError(503, 'MARKETPLACE_SERVICE_UNAVAILABLE', message);
}
