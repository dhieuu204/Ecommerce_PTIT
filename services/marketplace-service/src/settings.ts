import type { SettingDefinition } from '@san/nest-common';

/** Khóa cấu hình của marketplace-service (bảng settings, admin sửa ở trang Cấu hình chính sách) */
export const MarketSetting = {
  paymentMinutes: 'payment_minutes',
  stockHoldMinutes: 'stock_hold_minutes',
  confirmHours: 'confirm_hours',
  shippingFixedFee: 'shipping_fixed_fee',
  handoverHours: 'handover_hours',
  maxDeliveryAttempts: 'max_delivery_attempts',
  completeDays: 'complete_days',
  returnCloseDays: 'return_close_days',
  returnResponseHours: 'return_response_hours',
  returnShipDays: 'return_ship_days',
  returnInspectHours: 'return_inspect_hours',
  returnDisputeHours: 'return_dispute_hours',
  reviewDays: 'review_days',
  affiliateClickDays: 'affiliate_click_days',
  affiliateRateMin: 'affiliate_rate_min_percent_x100',
  affiliateRateMax: 'affiliate_rate_max_percent_x100',
  flashSaleMinDiscount: 'flash_sale_min_discount_percent',
  flashSalePerUserLimit: 'flash_sale_per_user_limit',
  assistantEnabled: 'assistant_enabled',
  assistantDailyLimit: 'assistant_daily_limit',
  assistantChatMaxQuestions: 'assistant_chat_max_questions',
  assistantQuestionMaxChars: 'assistant_question_max_chars',
} as const;

export const MARKET_SETTINGS: SettingDefinition[] = [
  {
    key: MarketSetting.paymentMinutes,
    label: 'Hạn thanh toán đơn trả trước',
    unit: 'phút',
    description: 'Quá hạn chưa trả thì đơn hết hạn (FLOW-02 quyết định 8).',
    min: 1,
    max: 120,
    defaultValue: 15,
    public: true,
    check: (v, all) =>
      v > all[MarketSetting.stockHoldMinutes]!
        ? 'Hạn thanh toán không được dài hơn thời gian giữ tồn.'
        : null,
  },
  {
    key: MarketSetting.stockHoldMinutes,
    label: 'Giữ tồn cho đơn chưa trả',
    unit: 'phút',
    description: 'Hết thời gian này mà chưa trả thì hủy đơn, nhả tồn. Phải ≥ hạn thanh toán.',
    min: 1,
    max: 180,
    defaultValue: 20,
    check: (v, all) =>
      v < all[MarketSetting.paymentMinutes]!
        ? 'Thời gian giữ tồn phải lớn hơn hoặc bằng hạn thanh toán.'
        : null,
  },
  {
    key: MarketSetting.confirmHours,
    label: 'Hạn shop xác nhận đơn',
    unit: 'giờ',
    description: 'Tính từ lúc đơn đã trả và qua kiểm tra. Quá hạn thì tự hủy, hoàn tiền.',
    min: 1,
    max: 168,
    defaultValue: 24,
    public: true,
  },
  {
    key: MarketSetting.shippingFixedFee,
    label: 'Phí ship cố định / dự phòng mỗi đơn con',
    unit: 'đồng',
    description: 'Dùng khi chưa nối GHN, hoặc GHN lỗi lúc tính phí (sàn chịu chênh lệch).',
    min: 0,
    max: 500_000,
    defaultValue: 30_000,
  },
  {
    key: MarketSetting.handoverHours,
    label: 'Hạn bàn giao cho GHN',
    unit: 'giờ',
    description:
      'Tính từ lúc đơn sang Chờ shop xác nhận. Quá hạn mà GHN chưa lấy hàng thì tự hủy, hoàn tiền.',
    min: 1,
    max: 336,
    defaultValue: 48,
    public: true,
  },
  {
    key: MarketSetting.maxDeliveryAttempts,
    label: 'Số lần giao thất bại tối đa',
    unit: 'lần',
    description: 'Giao thất bại đủ số lần này thì hoàn hàng về shop (áp dụng cho GHN mô phỏng).',
    min: 1,
    max: 10,
    defaultValue: 3,
  },
  {
    key: MarketSetting.completeDays,
    label: 'Tự hoàn tất đơn sau khi giao',
    unit: 'ngày',
    description:
      'Cũng là hạn người mua yêu cầu trả hàng. Người mua bấm Đã nhận thì hoàn tất sớm hơn.',
    min: 1,
    max: 30,
    defaultValue: 7,
    public: true,
  },
  {
    key: MarketSetting.returnCloseDays,
    label: 'Tự đóng đơn hoàn kiện',
    unit: 'ngày',
    description:
      'Sau khi GHN báo đã hoàn kiện mà shop chưa xác nhận đã nhận thì tự đóng, không cộng kho.',
    min: 1,
    max: 30,
    defaultValue: 7,
  },
  {
    key: MarketSetting.returnResponseHours,
    label: 'Hạn shop trả lời yêu cầu trả hàng',
    unit: 'giờ',
    description: 'Quá hạn thì tự chấp nhận: tạo vận đơn trả (thiếu hàng thì hoàn tiền ngay).',
    min: 1,
    max: 168,
    defaultValue: 48,
    public: true,
  },
  {
    key: MarketSetting.returnShipDays,
    label: 'Hạn người mua giao hàng trả cho GHN',
    unit: 'ngày',
    description:
      'Tính từ lúc yêu cầu được chấp nhận. Quá hạn mà GHN chưa lấy hàng thì yêu cầu tự hủy.',
    min: 1,
    max: 30,
    defaultValue: 3,
    public: true,
  },
  {
    key: MarketSetting.returnInspectHours,
    label: 'Hạn shop kiểm hàng trả',
    unit: 'giờ',
    description: 'Tính từ lúc hàng trả về tới shop. Quá hạn thì tự hoàn tiền, không cộng kho.',
    min: 1,
    max: 168,
    defaultValue: 48,
    public: true,
  },
  {
    key: MarketSetting.returnDisputeHours,
    label: 'Hạn người mua khiếu nại',
    unit: 'giờ',
    description:
      'Tính từ lúc shop từ chối yêu cầu trả hàng. Quá hạn không khiếu nại thì đóng yêu cầu.',
    min: 1,
    max: 168,
    defaultValue: 48,
    public: true,
  },
  {
    key: MarketSetting.reviewDays,
    label: 'Hạn đánh giá sản phẩm',
    unit: 'ngày',
    description:
      'Tính từ lúc đơn hoàn tất. Trong hạn này người mua viết đánh giá và sửa được một lần (ENG-01).',
    min: 1,
    max: 90,
    defaultValue: 30,
    public: true,
  },
  {
    key: MarketSetting.affiliateClickDays,
    label: 'Hạn của lượt bấm link cộng tác viên',
    unit: 'ngày',
    description:
      'Người mua đặt hàng trong hạn này sau khi bấm link thì đơn được tính cho cộng tác viên có lượt bấm mới nhất (AFF-04).',
    min: 1,
    max: 30,
    defaultValue: 7,
  },
  {
    key: MarketSetting.affiliateRateMin,
    label: 'Hoa hồng cộng tác viên thấp nhất',
    unit: '% × 100',
    description:
      '100 = 1,00%. Shop đặt hoa hồng cho sản phẩm không được thấp hơn mức này (AFF-02).',
    min: 1,
    max: 5000,
    defaultValue: 100,
    check: (v, all) =>
      v > all[MarketSetting.affiliateRateMax]!
        ? 'Mức thấp nhất không được lớn hơn mức cao nhất.'
        : null,
  },
  {
    key: MarketSetting.affiliateRateMax,
    label: 'Hoa hồng cộng tác viên cao nhất',
    unit: '% × 100',
    description:
      '3000 = 30,00%. Cộng với phí sàn phải nhỏ hơn 100% để tiền shop nhận không âm. Đổi mức không ảnh hưởng hoa hồng đã đặt (AFF-02).',
    min: 1,
    max: 5000,
    defaultValue: 3000,
    check: (v, all) =>
      v < all[MarketSetting.affiliateRateMin]!
        ? 'Mức cao nhất không được nhỏ hơn mức thấp nhất.'
        : null,
  },
  {
    key: MarketSetting.flashSaleMinDiscount,
    label: 'Flash Sale giảm tối thiểu',
    unit: '%',
    description:
      'Giá Flash phải thấp hơn giá đang bán của phân loại ít nhất ngần này phần trăm (FLS-01).',
    min: 1,
    max: 90,
    defaultValue: 10,
  },
  {
    key: MarketSetting.flashSalePerUserLimit,
    label: 'Flash Sale mỗi người mua tối đa',
    unit: 'sản phẩm',
    description:
      'Số món giá Flash một người mua được cho mỗi phân loại trong một khung, tính cả đơn trước chưa hủy.',
    min: 1,
    max: 100,
    defaultValue: 2,
  },
  // ----- Trợ lý AI tư vấn mua hàng (AI-04) -----
  {
    key: MarketSetting.assistantEnabled,
    label: 'Bật trợ lý AI',
    unit: '1 = bật, 0 = tắt',
    description: 'Tắt thì nút Trợ lý biến khỏi khu mua hàng, API trả lỗi ASSISTANT_DISABLED.',
    min: 0,
    max: 1,
    defaultValue: 1,
  },
  {
    key: MarketSetting.assistantDailyLimit,
    label: 'Trợ lý AI: số câu hỏi mỗi người mỗi ngày',
    unit: 'câu',
    description:
      'Tính theo ngày giờ Việt Nam, cộng mọi cuộc trò chuyện. Chống spam làm hết lượt Gemini.',
    min: 1,
    max: 500,
    defaultValue: 30,
  },
  {
    key: MarketSetting.assistantChatMaxQuestions,
    label: 'Trợ lý AI: số câu hỏi tối đa trong một cuộc trò chuyện',
    unit: 'câu',
    description:
      'Quá số này thì mời mở cuộc trò chuyện mới (cuộc dài làm câu trả lời chậm và kém chính xác).',
    min: 2,
    max: 100,
    defaultValue: 20,
  },
  {
    key: MarketSetting.assistantQuestionMaxChars,
    label: 'Trợ lý AI: độ dài tối đa một câu hỏi',
    unit: 'ký tự',
    min: 50,
    max: 2000,
    defaultValue: 500,
  },
];
