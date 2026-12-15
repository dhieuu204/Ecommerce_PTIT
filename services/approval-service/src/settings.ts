import type { SettingDefinition } from '@san/nest-common';

/** Khóa cấu hình của approval-service (bảng settings, admin sửa ở trang Cấu hình chính sách) */
export const ApprovalSetting = {
  codThreshold: 'review_cod_threshold',
  codFailedDays: 'review_cod_failed_days',
  openCodLimit: 'review_open_cod_limit',
  timeoutHours: 'review_timeout_hours',
  disputeSlaHours: 'dispute_sla_hours',
} as const;

export const APPROVAL_SETTINGS: SettingDefinition[] = [
  {
    key: ApprovalSetting.codThreshold,
    label: 'Đơn COD từ mức này được xét rủi ro',
    unit: 'đồng',
    description:
      'Tài liệu 27: đơn COD có tổng từ mức này mà người mua có dấu hiệu rủi ro thì chờ admin duyệt. Đơn trả trước không bị giữ.',
    min: 100_000,
    max: 1_000_000_000,
    defaultValue: 50_000_000,
  },
  {
    key: ApprovalSetting.codFailedDays,
    label: 'Xét đơn COD bị bỏ trong',
    unit: 'ngày',
    description:
      'Người mua có đơn COD giao thất bại (bỏ đơn, từ chối nhận) trong ngần này ngày là một dấu hiệu rủi ro.',
    min: 7,
    max: 365,
    defaultValue: 90,
  },
  {
    key: ApprovalSetting.openCodLimit,
    label: 'Số đơn COD đang mở là rủi ro',
    unit: 'đơn',
    description:
      'Người mua đang có từ ngần này đơn COD khác chưa giao xong là một dấu hiệu rủi ro.',
    min: 1,
    max: 20,
    defaultValue: 2,
  },
  {
    key: ApprovalSetting.timeoutHours,
    label: 'Hạn admin duyệt đơn',
    unit: 'giờ',
    description: 'Không bao giờ tự duyệt: quá hạn thì đơn tự hủy, hoàn tiền nếu đã thu.',
    min: 1,
    max: 168,
    defaultValue: 24,
    public: true,
  },
  {
    key: ApprovalSetting.disputeSlaHours,
    label: 'Hạn admin phân xử tranh chấp trả hàng',
    unit: 'giờ',
    description:
      'Chỉ để nhắc: quá hạn thì lên đầu danh sách và tô đỏ. Không bao giờ tự quyết; tiền người bán giữ tới khi có quyết định.',
    min: 1,
    max: 336,
    defaultValue: 72,
    public: true,
  },
];
