/** Quy tắc bán hàng shop tự đặt (SHP-09 tạm nghỉ, SHP-10 miễn phí ship). Hàm thuần để test đủ trường hợp. */

export interface VacationFields {
  onVacation: boolean;
  vacationNote: string | null;
  vacationUntil: Date | null;
}

/** Shop đang tạm nghỉ; quá ngày mở lại thì tự hết nghỉ */
export function isOnVacation(s: VacationFields, now = new Date()): boolean {
  return s.onVacation && (s.vacationUntil === null || s.vacationUntil > now);
}

/** Thông tin tạm nghỉ để hiện cho người mua; null khi đang bán */
export interface VacationView {
  note: string | null;
  until: Date | null;
}

export function vacationView(s: VacationFields, now = new Date()): VacationView | null {
  return isOnVacation(s, now) ? { note: s.vacationNote, until: s.vacationUntil } : null;
}

export interface FreeShipFields {
  /** null = không miễn phí ship */
  freeShipMinOrder: number | null;
  /** null = miễn hết phí */
  freeShipMax: number | null;
}

/** Điều kiện miễn phí ship để hiện cho người mua; null khi shop không bật */
export interface FreeShipView {
  minOrder: number;
  max: number | null;
}

export function freeShipView(s: FreeShipFields): FreeShipView | null {
  return s.freeShipMinOrder === null ? null : { minOrder: s.freeShipMinOrder, max: s.freeShipMax };
}

/**
 * Phần phí ship shop chịu của một đơn con: đơn đạt mức tối thiểu (tiền hàng sau voucher shop) thì tới mức tối đa
 * shop đặt, không quá phí ship và không quá tiền hàng.
 */
export function shopShippingDiscount(rule: FreeShipFields, goods: number, fee: number): number {
  if (rule.freeShipMinOrder === null || goods < rule.freeShipMinOrder) return 0;
  return Math.max(0, Math.min(fee, rule.freeShipMax ?? fee, goods));
}

/** Cột của bảng shops cần nạp để dùng các hàm trên */
export const POLICY_SELECT = {
  onVacation: true,
  vacationNote: true,
  vacationUntil: true,
  freeShipMinOrder: true,
  freeShipMax: true,
} as const;
