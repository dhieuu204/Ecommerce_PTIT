import { Injectable } from '@nestjs/common';
import { assertRealInProduction } from '@san/nest-common';

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Biến môi trường ${name} phải là số dương, đang là "${raw}"`);
  }
  return value;
}

function text(name: string, fallback = ''): string {
  return process.env[name] || fallback;
}

/** Khóa có giá trị mặc định chỉ để chạy trên máy; production bắt buộc đặt */
function secret(name: string, devDefault: string): string {
  assertRealInProduction(name, !!process.env[name]);
  return text(name, devDefault);
}

/** Cấu hình marketplace-service đọc từ .env (danh sách ở .env.example). */
@Injectable()
export class AppConfig {
  /** Token GHN môi trường dev. Để trống: dùng danh sách tỉnh/huyện/xã mẫu (mô phỏng) */
  readonly ghnToken = text('GHN_TOKEN');
  readonly ghnApiUrl = text('GHN_API_URL', 'https://dev-online-gateway.ghn.vn/shiip/public-api');

  /** MinIO (lưu ảnh). Mặc định khớp infra/docker-compose.yml */
  readonly minioEndpoint = text('MINIO_ENDPOINT', 'localhost');
  readonly minioPort = num('MINIO_PORT', 9000);
  readonly minioUseSsl = process.env.MINIO_USE_SSL === 'true';
  readonly minioAccessKey = secret('MINIO_ACCESS_KEY', 'minio');
  readonly minioSecretKey = secret('MINIO_SECRET_KEY', 'minio12345');
  /** Bucket ảnh công khai (logo, ảnh sản phẩm); ai có đường dẫn cũng xem được */
  readonly publicBucket = text('MINIO_PUBLIC_BUCKET', 'san-public');
  /** Bucket riêng tư (ảnh bằng chứng trả hàng): chỉ xem qua API có kiểm quyền */
  readonly privateBucket = text('MINIO_PRIVATE_BUCKET', 'san-market-private');
  /** Địa chỉ trình duyệt mở ảnh, ví dụ http://localhost:9000 */
  readonly publicFileUrl = text('PUBLIC_FILE_URL', 'http://localhost:9000');

  /** Logo shop tối đa (MB) */
  readonly logoMaxMb = num('SHOP_LOGO_MAX_MB', 2);
  /** Ảnh bìa gian hàng (SHP-07) */
  readonly coverMaxMb = num('SHOP_COVER_MAX_MB', 3);
  /** Ảnh banner trang chủ tối đa (MB) (ADM-03) */
  readonly bannerMaxMb = num('BANNER_MAX_MB', 3);

  /** Giỏ hàng tối đa bao nhiêu dòng (CRT-01) */
  readonly cartMaxItems = num('CART_MAX_ITEMS', 100);
  /** Voucher dài tối đa bao nhiêu ngày (VCH-01) */
  readonly voucherMaxDays = num('VOUCHER_MAX_DAYS', 180);
  /** Giờ bắt đầu các khung Flash Sale trong ngày, giờ Việt Nam (FLS-01); khung kéo tới giờ bắt đầu khung sau */
  readonly flashSaleHours = text('FLASH_SALE_HOURS', '0,9,12,15,18,21');
  /** Shop đăng ký Flash Sale được cho các khung bắt đầu trong bao nhiêu ngày tới */
  readonly flashSaleDaysAhead = num('FLASH_SALE_DAYS_AHEAD', 3);
  // ----- Con số cấu hình P2: sản phẩm (CAT-02, CAT-03, INV-01) -----
  /** Ảnh sản phẩm tối đa (MB) */
  readonly productImageMaxMb = num('PRODUCT_IMAGE_MAX_MB', 5);
  /** Số ảnh chung tối đa của một sản phẩm (chưa kể ảnh theo lựa chọn nhóm 1) */
  readonly productMaxImages = num('PRODUCT_MAX_IMAGES', 9);
  /** Số lựa chọn tối đa trong mỗi nhóm phân loại (tối đa 2 nhóm) */
  readonly variantMaxOptions = num('VARIANT_MAX_OPTIONS', 10);
  /** Giá bán thấp nhất / cao nhất của một biến thể (đồng) */
  readonly priceMin = num('PRICE_MIN', 1000);
  readonly priceMax = num('PRICE_MAX', 500000000);
  /** Khối lượng đóng gói tối đa (gram) */
  readonly weightMaxGrams = num('WEIGHT_MAX_GRAMS', 30000);
  /** Tồn kho tối đa của một biến thể */
  readonly stockMax = num('STOCK_MAX', 999999);

  // ----- P3: đặt hàng -----
  /** Đang dùng GHN môi trường thử (web hiện nhãn); địa chỉ GHN thật không có "dev-" */
  get ghnSandbox(): boolean {
    return this.ghnApiUrl.includes('//dev-');
  }
  /** Mã shop trên GHN dev (header ShopId). Bắt buộc khi có GHN_TOKEN: GHN yêu cầu khi tính phí và tạo vận đơn */
  readonly ghnShopId = text('GHN_SHOP_ID');
  /** user-service: lấy sổ địa chỉ của buyer khi checkout */
  readonly userApiUrl = text('USER_API_URL', 'http://localhost:3001/api/user/v1');
  /** payment-service: tạo lần thanh toán */
  readonly paymentApiUrl = text('PAYMENT_API_URL', 'http://localhost:3003/api/payment/v1');
  /** Bản xem trước checkout dùng được trong bao nhiêu phút (kỹ thuật, không phải luật nghiệp vụ) */
  readonly checkoutPreviewMinutes = num('CHECKOUT_PREVIEW_MINUTES', 30);

  // ----- P4: giao hàng -----
  /** Mã bí mật trong đường dẫn webhook GHN (GHN không ký dữ liệu). Bí mật: chỉ để trong .env */
  readonly ghnWebhookToken = text('GHN_WEBHOOK_TOKEN');
  /** Kích thước kiện mặc định gửi GHN (cm) */
  readonly packageLengthCm = num('PACKAGE_LENGTH_CM', 20);
  readonly packageWidthCm = num('PACKAGE_WIDTH_CM', 15);
  readonly packageHeightCm = num('PACKAGE_HEIGHT_CM', 10);

  // ----- P5: trả hàng -----
  /** Ảnh bằng chứng trả hàng/khiếu nại tối đa (MB) và số ảnh mỗi lần gửi */
  readonly returnImageMaxMb = num('RETURN_IMAGE_MAX_MB', 5);
  readonly returnMaxImages = num('RETURN_MAX_IMAGES', 6);

  // ----- P6: đánh giá, chat, báo cáo vi phạm, realtime -----
  /** Ảnh đánh giá: tối đa (MB) mỗi ảnh và số ảnh mỗi đánh giá (ENG-01) */
  readonly reviewImageMaxMb = num('REVIEW_IMAGE_MAX_MB', 5);
  readonly reviewMaxImages = num('REVIEW_MAX_IMAGES', 5);
  /** Ảnh gửi trong chat tối đa (MB) (MSG-01) */
  readonly chatImageMaxMb = num('CHAT_IMAGE_MAX_MB', 5);
  /** Ảnh bằng chứng khi báo cáo vi phạm: tối đa (MB) và số ảnh (MOD-01) */
  readonly reportImageMaxMb = num('REPORT_IMAGE_MAX_MB', 5);
  readonly reportMaxImages = num('REPORT_MAX_IMAGES', 5);
  /** Redis cho Socket.IO khi chạy nhiều bản service; để trống thì chỉ đẩy trong một bản (đủ khi dev) */
  readonly redisUrl = text('REDIS_URL');

  // ----- Trợ lý AI tư vấn mua hàng (AI-01..05, docs/phan-tich/17-quyet-dinh-tro-ly-ai.md) -----
  /** Khóa Gemini API (Google AI Studio). Bí mật: chỉ để trong .env / Secret. Để trống: trợ lý báo chưa cấu hình */
  readonly geminiApiKey = text('GEMINI_API_KEY');
  /** Model chính và model dự phòng (khi model chính hết lượt, lỗi hoặc quá tải) */
  readonly assistantModel = text('ASSISTANT_MODEL', 'gemini-4-hydrogen');
  /** Model dự phòng, cách nhau bằng dấu phẩy, thử lần lượt (AI-04) */
  readonly assistantFallbackModels = text(
    'ASSISTANT_FALLBACK_MODEL',
    'gemini-3.8-flash,gemini-3.5-flash-lite',
  )
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  /** Mức suy nghĩ của model: MINIMAL, LOW, MEDIUM, HIGH; để trống = mặc định của model. Thấp thì trả lời nhanh hơn */
  readonly assistantThinkingLevel = text('ASSISTANT_THINKING_LEVEL', 'LOW');
  /** Thời gian chờ tối đa cho một câu trả lời (giây, gồm cả các lần gọi công cụ) */
  readonly assistantTimeoutSeconds = num('ASSISTANT_TIMEOUT_SECONDS', 45);
}
