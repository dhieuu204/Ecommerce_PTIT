/** Khóa React Query của khu tài khoản (để các màn làm mới lẫn nhau) */
export const ORDERS_KEY = ['account', 'orders'] as const;
export const RETURNS_KEY = ['account', 'returns'] as const;
/** Sản phẩm yêu thích (GET /me/liked-products) */
export const LIKED_KEY = ['account', 'liked'] as const;
/** Shop đang theo dõi (GET /me/followed-shops) */
export const FOLLOWED_KEY = ['account', 'followed-shops'] as const;
/** Báo cáo vi phạm đã gửi (GET /me/reports) */
export const MY_REPORTS_KEY = ['account', 'reports'] as const;
