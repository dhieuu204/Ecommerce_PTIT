/** Một đối tượng trong nhật ký thao tác cần tên dễ đọc */
export interface AuditTarget {
  targetType: string;
  targetId: string;
}

/**
 * Tra tên dễ đọc của đối tượng trong nhật ký thao tác (QT-25): tên shop, mã đơn, tên sản phẩm… Mỗi service tự viết
 * một lớp như vậy, chỉ tra trong database của chính mình, rồi khai báo ở SanCommonModule.forRoot({ auditTargetNamer }).
 * GET /admin/audit-logs gắn tên vào từng dòng lúc đọc, nên cả các dòng ghi từ trước cũng hiện tên.
 */
export interface AuditTargetNamer {
  /** Trả Map khóa auditKey(loại, mã) → tên. Đối tượng không tra được (đã xóa, mã lạ) thì bỏ qua */
  names(targets: AuditTarget[]): Promise<Map<string, string>>;
}

/** Inject lớp tra tên của service: @Optional() @Inject(AUDIT_TARGET_NAMER) */
export const AUDIT_TARGET_NAMER = Symbol('AUDIT_TARGET_NAMER');

export const auditKey = (targetType: string, targetId: string) => `${targetType}:${targetId}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Mã (không trùng) của các đối tượng thuộc một loại. Chỉ giữ mã dạng UUID: mã khác (ví dụ 'hours', 'home', khóa cấu
 * hình) không phải khóa của bảng nào, đưa vào câu truy vấn cột uuid thì PostgreSQL báo lỗi.
 */
export function auditIds(targets: AuditTarget[], targetType: string): string[] {
  return [
    ...new Set(
      targets
        .filter((t) => t.targetType === targetType && UUID.test(t.targetId))
        .map((t) => t.targetId),
    ),
  ];
}

/** Số tiền kiểu Việt Nam cho tên đối tượng, ví dụ "1.500.000đ" */
export const auditMoney = (n: number) => `${n.toLocaleString('vi-VN')}đ`;
