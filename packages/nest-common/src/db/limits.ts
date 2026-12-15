/**
 * Số lớn nhất lưu được vào cột số nguyên (int4) của PostgreSQL. Mọi trường số nhận từ người gọi phải có
 * `@Max(MAX_DB_INT)` (hoặc nhỏ hơn): số vượt cột thì database báo lỗi, người gọi nhận 500 thay vì 400 (BM-06,
 * GET /products?maxPrice=999999999999999999999). Giới hạn nghiệp vụ (giá tối đa, tồn tối đa...) vẫn nằm ở cấu hình
 * và service.
 */
export const MAX_DB_INT = 2_147_483_647;

/** Trang lớn nhất của danh sách phân trang: đủ xa, và vị trí bỏ qua (page × pageSize) vẫn nằm trong giới hạn */
export const MAX_PAGE = 1_000_000;
