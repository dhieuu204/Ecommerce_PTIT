/**
 * Kiểu dữ liệu API P2 (hàng và giỏ) mà web dùng. Nguồn gốc: docs/api/README.md mục 3 và Swagger
 * marketplace-service (/api/market/v1/docs), approval-service (/api/approval/v1/docs).
 */
import type { BankAccount } from './types';

// ----- Danh mục (CAT-01) -----

/** Mức giá lọc nhanh (đồng); thiếu một đầu là "dưới" hoặc "trên" (CAT-06) */
export interface PriceRange {
  min?: number;
  max?: number;
}

/** Một ô trong mẫu thông số của danh mục (CAT-06), GET /categories/{id}/specs */
export interface SpecField {
  key: string;
  label: string;
  /** Chỉ chọn trong danh sách; không có = gõ tự do */
  options?: string[];
  filterable: boolean;
}

/** Một dòng thông số; có `key` là ô của mẫu danh mục */
export interface ProductSpec {
  key?: string;
  label: string;
  value: string;
}

/** GET /categories: cây danh mục chưa ẩn */
export interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  /** Tên icon lucide-react, ví dụ "smartphone" */
  icon: string | null;
  /** Ảnh ô danh mục; null thì hiện icon */
  imageUrl: string | null;
  /** Mức giá lọc nhanh (danh mục con chưa đặt thì theo cha) */
  priceRanges: PriceRange[];
  children?: CategoryNode[];
}

/** GET /admin/categories */
export interface AdminCategory {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  icon: string | null;
  imageUrl: string | null;
  /** Của riêng danh mục; trống thì theo danh mục cha */
  specTemplate: SpecField[];
  priceRanges: PriceRange[];
  sort: number;
  hidden: boolean;
  /** P7 (REC-04): danh mục phụ kiện đi kèm (danh mục cấp 2) */
  accessoryCategoryIds: string[];
  /** Số sản phẩm (mọi trạng thái); cấp 1 là tổng của các con */
  productCount: number;
  createdAt: string;
  children?: AdminCategory[];
}

// ----- Gợi ý sản phẩm (P7: REC-02 đến REC-05) -----

/** Ba hàng gợi ý của trang sản phẩm (GET /products/{id}/recommendations) */
export interface ProductRecommendations {
  similar: ProductCardData[];
  boughtTogether: ProductCardData[];
  accessories: ProductCardData[];
}

/** Một món gợi ý kèm lý do, ví dụ "Vì bạn đã xem iPhone 15" */
export interface RecommendedProduct {
  product: ProductCardData;
  reason: {
    type:
      | 'VIEWED_SIMILAR'
      | 'LIKED_SIMILAR'
      | 'BOUGHT_TOGETHER'
      | 'ACCESSORY'
      | 'FOLLOWED_SHOP'
      | 'TRENDING';
    text: string;
  };
}

/** Trang chủ (GET /recommendations/home) */
export interface HomeRecommendations {
  recentlyViewed: ProductCardData[];
  items: RecommendedProduct[];
}

/** Kết quả admin bấm "Tính lại gợi ý" */
export interface RebuildRecommendationsResult {
  soldRecentUpdated: number;
  purchases: number;
  relations: number;
}

// ----- Thương hiệu (CAT-05) -----

export type BrandStatus = 'ACTIVE' | 'PENDING' | 'HIDDEN';

/** GET /shops/me/brands */
export interface SellerBrand {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  /** PENDING: đề xuất của shop đang chờ duyệt */
  status: BrandStatus;
  /** Cụm từ không dấu để gợi ý hãng theo tên sản phẩm */
  keywords: string[];
}

/** GET /admin/brands */
export interface AdminBrand extends SellerBrand {
  sort: number;
  productCount: number;
  /** Shop đề xuất; null = admin tạo */
  proposedBy: { shopId: string; shopName: string } | null;
  rejectReason: string | null;
  createdAt: string;
}

// ----- Chính sách bán hàng của shop (SHP-09, SHP-10) -----

/** Shop đang tạm nghỉ; null = đang bán */
export interface VacationView {
  note: string | null;
  until: string | null;
}

/** Shop tự miễn phí ship cho đơn từ minOrder, tối đa max (null = hết phí); null = không bật */
export interface FreeShipView {
  minOrder: number;
  max: number | null;
}

// ----- Xem hàng công khai (CAT-04, SRC-01) -----

export type ProductSort =
  'relevance' | 'newest' | 'price_asc' | 'price_desc' | 'best_selling' | 'rating';

/** Một thẻ sản phẩm trong GET /products */
export interface ProductCardData {
  id: string;
  name: string;
  image: string | null;
  minPrice: number;
  maxPrice: number;
  /** Giá gốc của biến thể rẻ nhất (để hiện nhãn -%), null nếu không giảm */
  originalPrice: number | null;
  option1Name: string | null;
  /** Các lựa chọn nhóm 1 (ô chọn phiên bản trên thẻ) */
  option1Values: string[];
  soldCount: number;
  inStock: boolean;
  /** Shop bán, kèm logo và nơi gửi hàng (tỉnh/thành) để phân biệt các shop cùng bán một món */
  shop: {
    id: string;
    name: string;
    logoUrl: string | null;
    location: string | null;
    /** Nhãn "Chính hãng" do sàn gắn (SHP-05) */
    official: boolean;
  };
  createdAt: string;
  /** P6: sao trung bình (null khi chưa có đánh giá) và số đánh giá */
  ratingAvg: number | null;
  ratingCount: number;
  /** Giá Flash Sale đang chạy (FLS-03): giá Flash thấp nhất, giờ kết thúc khung; không có = giá thường */
  flash?: { price: number; endAt: string } | null;
}

/** Một khung Flash Sale (GET /flash-sales/slots) */
export interface FlashSlot {
  startAt: string;
  endAt: string;
  /** Đang chạy (false = sắp tới) */
  running: boolean;
  productCount: number;
}

/** Thẻ trong khu Flash Sale (GET /flash-sales): thêm giá Flash thấp nhất và số suất của cả sản phẩm */
export interface FlashSaleCard extends ProductCardData {
  flashSale: { flashPrice: number; originalPrice: number; quantity: number; sold: number };
}

/** Flash Sale ở trang sản phẩm: khung đang chạy hoặc sắp tới gần nhất */
export interface ProductFlashSale {
  startAt: string;
  endAt: string;
  running: boolean;
  /** Mỗi người mua tối đa bao nhiêu món giá Flash cho mỗi phân loại */
  perUserLimit: number;
  variants: Array<{ variantId: string; flashPrice: number; quantity: number; remaining: number }>;
}

/** Giá Flash của một dòng giỏ/đặt hàng: đang áp (itemId) hay vì sao không (note) */
export interface LineFlash {
  itemId: string | null;
  endAt: string;
  flashPrice: number;
  note: string | null;
}

/** Một lựa chọn của bộ lọc kèm số kết quả */
export interface FacetValue {
  value: string;
  label: string;
  count: number;
}

/** Thương hiệu và thông số lọc được của một danh mục (GET /products/filters) */
export interface CategoryFilters {
  brands: FacetValue[];
  specs: Array<{ key: string; label: string; values: FacetValue[] }>;
}

/** Bộ tìm kiếm đã hiểu gì và đã làm gì (trường `search` của GET /products khi có từ khóa, SRC-02) */
export interface SearchMeta {
  /** Câu đã sửa chính tả; null khi không sửa */
  corrected: string | null;
  understood: Array<{ kind: string; label: string }>;
  /** Câu báo đã nới điều kiện; null khi kết quả khớp đủ */
  relaxed: string | null;
  facets: {
    brands: FacetValue[];
    locations: FacetValue[];
    conditions: FacetValue[];
    inStock: number;
    /** Số sản phẩm của shop "Chính hãng" */
    official: number;
  };
}

/** Một shop trong bảng so giá ở trang sản phẩm (GET /products/{id}/sellers) */
export interface SellerListing extends ProductCardData {
  /** Hàng đã qua sử dụng */
  used: boolean;
  /** Sản phẩm đang xem */
  current: boolean;
  /** Rẻ nhất trong các shop cùng tình trạng hàng, còn hàng */
  bestPrice: boolean;
}

/** Một shop trong danh sách shop đang bán (GET /shops) */
export interface ShopSummary {
  id: string;
  name: string;
  logoUrl: string | null;
  location: string | null;
  ratingAvg: number | null;
  ratingCount: number;
  productCount: number;
  soldCount: number;
  /** Số sản phẩm khớp từ khóa */
  matchedCount: number;
  /** Nhãn "Chính hãng" (SHP-05) */
  official: boolean;
  followerCount: number;
  joinedAt: string;
  /** Sản phẩm bán chạy của shop (khi gọi kèm `products`) */
  topProducts: Array<{ id: string; name: string; image: string | null; minPrice: number }>;
}

export type ShopSort = 'best_selling' | 'rating' | 'newest';

/** GET /shops: kèm số đếm để lọc nơi bán và nhãn "Chính hãng" */
export interface ShopListPage {
  items: ShopSummary[];
  total: number;
  page: number;
  pageSize: number;
  facets: {
    locations: FacetValue[];
    official: number;
  };
}

export interface CategoryRef {
  id: string;
  name: string;
  slug: string;
  parent: { id: string; name: string; slug: string } | null;
}

export interface ProductImage {
  url: string;
  /** Ảnh riêng của một lựa chọn nhóm 1 (ví dụ một màu); null là ảnh chung */
  option1Value: string | null;
}

/** GET /products/{productId} */
export interface ProductDetail {
  id: string;
  /** Hoa hồng cộng tác viên (P7, phần vạn); null = shop không bật */
  commissionRate: number | null;
  name: string;
  description: string;
  status: 'ACTIVE';
  weight: number;
  soldCount: number;
  createdAt: string;
  minPrice: number;
  maxPrice: number;
  option1Name: string | null;
  option2Name: string | null;
  category: CategoryRef;
  /** Thương hiệu đang dùng trên sàn; null = không có (CAT-05) */
  brand: { name: string; slug: string; logoUrl: string | null } | null;
  /** Thông số theo thứ tự hiển thị (CAT-06) */
  specs: Array<{ label: string; value: string }>;
  images: ProductImage[];
  variants: Array<{
    id: string;
    option1Value: string | null;
    option2Value: string | null;
    price: number;
    originalPrice: number | null;
    /** Số còn bán được */
    available: number;
  }>;
  shop: {
    id: string;
    name: string;
    logoUrl: string | null;
    productCount: number;
    joinedAt: string;
    official: boolean;
    vacation: VacationView | null;
    freeShip: FreeShipView | null;
  };
  /** P6: sao, số đánh giá, số tim, người xem đã thả tim chưa */
  ratingAvg: number | null;
  ratingCount: number;
  likeCount: number;
  liked: boolean;
  /** Flash Sale đang chạy hoặc sắp tới gần nhất (FLS-03) */
  flashSale: ProductFlashSale | null;
}

/** GET /shops/{shopId} */
export interface PublicShop {
  id: string;
  name: string;
  logoUrl: string | null;
  /** Ảnh bìa gian hàng (SHP-07); null thì trang shop dùng nền ghép từ ảnh sản phẩm */
  coverUrl: string | null;
  description: string | null;
  provinceName: string | null;
  productCount: number;
  joinedAt: string;
  status: 'ACTIVE' | 'SUSPENDED';
  suspended: boolean;
  /** P6: sao shop, số đánh giá, số người theo dõi, người xem đang theo dõi chưa */
  ratingAvg: number | null;
  ratingCount: number;
  followerCount: number;
  following: boolean;
  /** Nhãn "Chính hãng" do sàn gắn (SHP-05) */
  official: boolean;
  vacation: VacationView | null;
  freeShip: FreeShipView | null;
  /** Danh mục shop đang bán, nhiều sản phẩm trước (SHP-07); rỗng khi shop tạm ngừng bán */
  categories: Array<{ id: string; name: string; slug: string; productCount: number }>;
  /** Nhóm hàng riêng của shop (SHP-08) */
  groups: Array<{ id: string; name: string; productCount: number }>;
}

// ----- Giỏ hàng (CRT-01) -----

/** SHOP_ON_VACATION: shop tạm nghỉ (SHP-09) */
export type CartItemState =
  'OK' | 'NOT_ENOUGH_STOCK' | 'OUT_OF_STOCK' | 'UNAVAILABLE' | 'SHOP_ON_VACATION';

export interface CartItem {
  id: string;
  variantId: string;
  productId: string;
  productName: string;
  image: string | null;
  option1Name: string | null;
  option2Name: string | null;
  /** '' nếu sản phẩm không có nhóm đó */
  option1Value: string;
  option2Value: string;
  /** Giá đang tính: giá Flash Sale khi đang áp, không thì giá bán */
  price: number;
  originalPrice: number | null;
  /** Phân loại đang Flash Sale (FLS-02); null = không có */
  flash: LineFlash | null;
  /** Số còn bán được (0 nếu không còn bán) */
  available: number;
  quantity: number;
  selected: boolean;
  state: CartItemState;
}

/** GET /cart (PATCH/DELETE dòng giỏ, chọn, xóa nhiều cũng trả về giỏ đầy đủ) */
export interface Cart {
  shops: Array<{
    shop: {
      id: string;
      name: string;
      logoUrl: string | null;
      vacation: VacationView | null;
      freeShip: FreeShipView | null;
    };
    items: CartItem[];
  }>;
  /** Chỉ tính dòng đang chọn và state = OK */
  selectedCount: number;
  selectedTotal: number;
}

// ----- Sản phẩm của seller (CAT-02, CAT-03, INV-01) -----

/** REMOVED: admin gỡ do vi phạm (P6, MOD-01), seller không tự bật bán lại được */
export type ProductStatus = 'ACTIVE' | 'HIDDEN' | 'REMOVED';

/** Một dòng trong GET /shops/me/products */
export interface SellerProductRow {
  id: string;
  name: string;
  status: ProductStatus;
  /** Lý do gỡ khi status = REMOVED */
  removedReason: string | null;
  image: string | null;
  minPrice: number;
  maxPrice: number;
  totalStock: number;
  totalAvailable: number;
  variantCount: number;
  soldCount: number;
  categoryName: string;
  updatedAt: string;
  /** Hoa hồng cộng tác viên (P7, phần vạn); null = không bật */
  commissionRate: number | null;
  /** Đang ghim lên đầu trang shop (SHP-08) */
  pinned: boolean;
}

/** GET /shops/me/groups: nhóm hàng riêng của shop (SHP-08) */
export interface SellerGroup {
  id: string;
  name: string;
  products: Array<{ id: string; name: string; image: string | null; status: ProductStatus }>;
  hidden: boolean;
}

/** Kết quả thao tác hàng loạt (SHP-12) */
export interface BulkResult {
  updated: number;
  skipped: Array<{ id: string; name: string; reason: string }>;
}

export interface SellerVariant {
  id: string;
  option1Value: string | null;
  option2Value: string | null;
  price: number;
  originalPrice: number | null;
  stock: number;
  /** Đang giữ cho đơn trả trước chưa thanh toán (từ P3) */
  reserved: number;
  available: number;
}

/** GET/POST/PUT /shops/me/products/{id} */
export interface SellerProduct {
  id: string;
  name: string;
  description: string;
  status: ProductStatus;
  /** Lý do gỡ khi status = REMOVED */
  removedReason: string | null;
  categoryId: string;
  category: CategoryRef;
  brand: { id: string; name: string; status: BrandStatus } | null;
  specs: ProductSpec[];
  weight: number;
  option1Name: string | null;
  option2Name: string | null;
  minPrice: number;
  maxPrice: number;
  soldCount: number;
  images: ProductImage[];
  variants: SellerVariant[];
  createdAt: string;
  updatedAt: string;
}

/** Dữ liệu gửi khi tạo (POST) hoặc sửa (PUT) sản phẩm */
export interface ProductInput {
  name: string;
  description: string;
  categoryId: string;
  brandId?: string | null;
  specs?: ProductSpec[];
  weight: number;
  option1Name?: string | null;
  option2Name?: string | null;
  variants: Array<{
    /** Chỉ khi sửa: biến thể cũ */
    id?: string;
    option1Value?: string | null;
    option2Value?: string | null;
    price: number;
    originalPrice?: number | null;
    /** Tồn ban đầu, bắt buộc với biến thể mới; biến thể cũ đổi tồn bằng API điều chỉnh tồn */
    stock?: number;
  }>;
  images: ProductImage[];
}

/** GET /shops/me/products/{id}/stock-history */
export interface StockHistoryRow {
  id: string;
  variantId: string;
  option1Value: string | null;
  option2Value: string | null;
  change: number;
  stockAfter: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

// ----- Voucher (VCH-01) -----

export type VoucherState = 'UPCOMING' | 'RUNNING' | 'ENDED';
/** SHIPPING (VCH-04): mã miễn phí vận chuyển, chỉ voucher sàn; value = giảm phí ship tối đa */
export type DiscountType = 'AMOUNT' | 'PERCENT' | 'SHIPPING';

export interface Voucher {
  id: string;
  /** null = voucher sàn */
  shopId: string | null;
  code: string;
  name: string;
  discountType: DiscountType;
  /** Số tiền (AMOUNT) hoặc phần trăm 1–90 (PERCENT) */
  value: number;
  /** Trần giảm (bắt buộc với PERCENT) */
  maxDiscount: number | null;
  minOrder: number;
  startAt: string;
  endAt: string;
  quantity: number;
  perUserLimit: number;
  usedCount: number;
  state: VoucherState;
  createdAt: string;
}

export interface VoucherInput {
  code: string;
  name: string;
  discountType: DiscountType;
  value: number;
  maxDiscount?: number | null;
  minOrder: number;
  startAt: string;
  endAt: string;
  quantity: number;
  perUserLimit: number;
}

// ----- Shop (admin, SHP-04) -----

export type AdminShopStatus = 'ACTIVE' | 'SUSPENDED';

/** GET /admin/shops (marketplace) */
export interface AdminShopRow {
  id: string;
  name: string;
  logoUrl: string | null;
  ownerId: string;
  status: AdminShopStatus;
  suspendReason: string | null;
  productCount: number;
  approvedAt: string | null;
  /** Nhãn "Chính hãng" (SHP-05) và lần gắn/gỡ gần nhất */
  official: boolean;
  officialAt: string | null;
  createdAt: string;
}

/** GET /admin/shops/{shopId} (marketplace) */
export interface AdminShopDetail extends AdminShopRow {
  description: string | null;
  phone: string | null;
  /** Địa chỉ lấy hàng đầy đủ bằng chữ */
  pickupAddress: string | null;
  /** Số tài khoản đã che, chỉ còn 4 số cuối */
  bankAccount: BankAccount | null;
  productCounts: { ACTIVE: number; HIDDEN: number; REMOVED: number };
  moderatedAt: string | null;
}

/** GET /admin/shops/{shopId}/violations (approval-service); suspend/restore trả cùng dạng */
export interface ShopViolations {
  suspended: boolean;
  items: Array<{
    id: string;
    action: 'SUSPEND' | 'RESTORE';
    reason: string;
    decidedBy: string;
    decidedByName: string;
    createdAt: string;
    targetName: string;
  }>;
}

/** Một voucher trong kho của người mua (GET /me/vouchers, VCH-05) */
export interface WalletVoucher extends Voucher {
  /** Shop phát hành; null = voucher sàn */
  shop: { id: string; name: string; logoUrl: string | null } | null;
  savedAt: string;
  /** Số lượt mình đã dùng */
  usedByMe: number;
}

/** USABLE: còn dùng được (gồm sắp diễn ra); USED: đã dùng hết lượt của mình; EXPIRED: hết hạn hoặc hết lượt */
export type WalletTab = 'USABLE' | 'USED' | 'EXPIRED';

export interface WalletPage {
  items: WalletVoucher[];
  page: number;
  pageSize: number;
  total: number;
  counts: Record<WalletTab, number>;
}
