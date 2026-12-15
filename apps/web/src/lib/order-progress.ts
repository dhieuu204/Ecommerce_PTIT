/** Số bước sau "Đặt hàng" / "Thanh toán" đã xong theo trạng thái đơn con; không có = đơn đi chệch luồng giao bình thường */
const PASSED: Partial<Record<string, number>> = {
  PENDING: 0,
  TO_CONFIRM: 0,
  CONFIRMED: 1,
  CANCEL_REQUESTED: 1,
  SHIPPING: 2,
  DELIVERED: 3,
  COMPLETED: 4,
};

/**
 * Số bước đã xong trên thanh tiến trình của một đơn con, tính cả "Đặt hàng" và "Thanh toán" (bước này chỉ có ở đơn trả
 * trước). null: không hiện thanh (đơn đã hủy, hoàn hàng, sự cố... đã có ghi chú riêng).
 *
 * Thanh chỉ tô các bước đã xong, không tô bước sắp tới: đơn đang chờ duyệt mà sáng ô "Shop xác nhận", hay đang chờ GHN
 * lấy hàng mà sáng ô "Đang giao", thì người xem hiểu nhầm là đơn đã tới bước đó.
 */
export function progressDone(status: string, cod: boolean, paid: boolean): number | null {
  const passed = PASSED[status];
  if (passed === undefined) return null;
  return (cod || !paid ? 1 : 2) + passed;
}
