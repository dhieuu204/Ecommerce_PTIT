// Kiểu dữ liệu các trang quản trị đợt 6: quản lý sản phẩm, đánh giá, Flash Sale, thông báo nhóm, tổng quan
import type { DailyOperations, TopProduct } from './report-types';
import type { Page } from './types';

export type ProductStatus = 'ACTIVE' | 'HIDDEN' | 'REMOVED';

/** GET /admin/products (MOD-02) */
export interface AdminProductRow {
  id: string;
  name: string;
  image: string | null;
  status: ProductStatus;
  removedReason: string | null;
  shop: { id: string; name: string; ownerId: string; status: string };
  category: string;
  brand: string | null;
  minPrice: number;
  maxPrice: number;
  available: number;
  soldCount: number;
  ratingAvg: number | null;
  ratingCount: number;
  createdAt: string;
  updatedAt: string;
}
export interface AdminProductPage extends Page<AdminProductRow> {
  counts: Record<ProductStatus, number>;
}
/** GET /admin/products/{id} */
export interface AdminProductDetail extends AdminProductRow {
  description: string;
  images: string[];
  specs: Array<{ label: string; value: string }>;
  variants: Array<{ name: string; price: number; stock: number; active: boolean }>;
  moderatedAt: string | null;
}

/** Một lần gỡ/khôi phục (approval-service) */
export interface ContentDecision {
  id: string;
  action: 'REMOVE' | 'RESTORE';
  reason: string;
  decidedByName: string;
  createdAt: string;
}

/** GET /admin/reviews (MOD-03) */
export interface AdminReviewRow {
  id: string;
  rating: number;
  content: string;
  images: string[];
  variantName: string;
  edited: boolean;
  removed: boolean;
  removedReason: string | null;
  sellerReply: string | null;
  buyer: { id: string; name: string; avatarUrl: string | null };
  product: { id: string; name: string; image: string | null };
  shop: { id: string; name: string; ownerId: string };
  shopOrderCode: string;
  createdAt: string;
}

/** GET /admin/flash-sales/hours (FLS-04) */
export interface FlashHours {
  hours: number[];
  next: { from: string; hours: number[] } | null;
  defaults: number[];
  earliest: string;
  daysAhead: number;
}

/** GET /admin/flash-sales (FLS-05) */
export interface AdminFlashProduct {
  productId: string;
  name: string;
  image: string | null;
  status: string;
  removedReason: string | null;
  removedAt: string | null;
  shop: { id: string; name: string; ownerId: string };
  variants: Array<{
    variantId: string;
    variantName: string;
    price: number;
    available: number;
    flashPrice: number;
    quantity: number;
    sold: number;
  }>;
}

/** GET /admin/announcements (MSG-03) */
export type Audience = 'ALL' | 'BUYERS' | 'SELLERS' | 'AFFILIATES';
export interface Announcement {
  id: string;
  audience: Audience;
  title: string;
  content: string;
  link: string | null;
  recipientCount: number;
  readCount: number;
  recalledAt: string | null;
  createdByName: string;
  createdAt: string;
}

// ----- Tổng quan (RPT-03) -----

export interface OrderFigure {
  orderCount: number;
  orderValue: number;
}
export interface SalesFigures {
  today: OrderFigure;
  yesterday: OrderFigure;
  week: OrderFigure;
  previousWeek: OrderFigure;
  daily: DailyOperations[];
  topProducts: TopProduct[];
}

/** GET /shops/me/reports/overview */
export interface ShopOverview {
  shop: {
    id: string;
    name: string;
    status: string;
    vacation: { note: string | null; until: string | null } | null;
    ratingAvg: number | null;
    ratingCount: number;
    followerCount: number;
    activeProducts: number;
  };
  todo: {
    toConfirm: number;
    cancelRequested: number;
    toShip: number;
    returnsToAnswer: number;
    returnsToCheck: number;
    returnedParcels: number;
    unreadChats: number;
    unrepliedReviews: number;
    outOfStock: number;
    removedProducts: number;
  };
  sales: SalesFigures;
}

/** GET /admin/reports/overview (marketplace): chỉ có phần bộ quyền của mình */
export interface AdminMarketOverview {
  sales?: SalesFigures;
  platform?: {
    activeShops: number;
    suspendedShops: number;
    activeProducts: number;
    newShops: number;
  };
  moderation?: { pendingBrands: number; removedProducts: number; removedReviews: number };
  support?: { incidents: number; returnsWaitingShop: number; disputedReturns: number };
}
/** GET /admin/overview (approval) */
export interface ApprovalOverview {
  shopApplications?: number;
  affiliateApplications?: number;
  reports?: number;
  disputes?: number;
  orderChecks?: number;
  withdrawals?: number;
  adjustments?: number;
}
/** GET /admin/reports/overview (payment) */
export interface FinanceOverview {
  manualRefunds: number;
  withdrawalsToPay: number;
}
/** GET /admin/users/overview */
export interface UsersOverview {
  active: number;
  locked: number;
  newThisWeek: number;
}
