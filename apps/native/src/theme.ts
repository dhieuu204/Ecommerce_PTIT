/** Màu, khoảng cách, bo góc và đổ bóng dùng chung, khớp với web (apps/web/src/index.css: --primary #ee4d2d) */
import type { ViewStyle } from 'react-native';

export const colors = {
  primary: '#EE4D2D',
  primaryDark: '#D73211',
  primarySoft: '#FFF1EE',
  primaryBorder: '#FBCFC4',
  /** Chữ thường (ink) */
  text: '#333333',
  /** Tiêu đề lớn (charcoal) */
  heading: '#1F2937',
  muted: '#6B7280',
  faint: '#9CA3AF',
  border: '#ECEEF1',
  /** Nền trang (page) */
  bg: '#F5F5F7',
  card: '#FFFFFF',
  input: '#F9FAFB',
  /** Chữ và icon đặt trên nền cam hoặc nền tối */
  onPrimary: '#FFFFFF',
  /** Ô nền xám nhạt (khung ảnh trống, vạch kẻ, chip chưa chọn) */
  neutralSoft: '#F3F4F6',
  /** Nền rất nhạt cho dòng xen kẽ, khối phụ */
  subtle: '#FAFAFB',
  /** Viền đậm hơn border (ô chọn chưa bật) */
  borderStrong: '#C9CDD4',
  /** Lớp phủ tối sau bảng trượt, hộp thoại */
  overlay: 'rgba(15, 23, 42, 0.45)',
  /** Lớp trắng mờ đặt trên nền cam hoặc ảnh */
  onPrimarySoft: 'rgba(255, 255, 255, 0.2)',
  success: '#16A34A',
  successSoft: '#DCFCE7',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  info: '#2563EB',
  infoSoft: '#DBEAFE',
  /** Màu nhấn vàng cam (champagne): sao, nhãn nhỏ, số trên giỏ hàng. Không đặt chữ màu này lên nền cam */
  accent: '#FE9C13',
  star: '#FE9C13',
  /** Màu riêng cho khu quản trị và Kênh người bán (thanh tiêu đề) */
  admin: '#1E293B',
  adminSoft: '#F1F5F9',
  seller: '#EE4D2D',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
/**
 * Bo góc vừa phải (CLAUDE.md mục 6, chủ đồ án chốt 27/10/2026): 8px cho nút, ô nhập, chip, nhãn;
 * 10px cho thẻ; 12px cho banner và khối lớn. `round` chỉ dùng cho thứ tròn thật (ảnh đại diện, số đếm,
 * nút chỉ có icon), không làm nút hình viên thuốc.
 */
export const radius = { sm: 8, md: 8, card: 10, lg: 12, round: 999 } as const;

/** Đổ bóng mềm cho thẻ (boxShadow của React Native mới, cùng kiểu với web) */
export const shadow: ViewStyle = { boxShadow: '0px 2px 12px rgba(15, 23, 42, 0.06)' };

/** Bóng đậm hơn cho thứ nổi lên (nút nổi trên ảnh, thanh dưới cùng) */
export const shadowStrong: ViewStyle = { boxShadow: '0px 4px 18px rgba(15, 23, 42, 0.12)' };

/**
 * Mặt thẻ trắng (nền, bo góc, khoảng đệm, bóng) giống <Card>; dùng khi cần đặt vào style của Pressable,
 * GradientView... thay vì bọc thêm <Card>.
 */
export const cardStyle: ViewStyle = {
  backgroundColor: colors.card,
  borderRadius: radius.card,
  padding: space.lg,
  ...shadow,
};

/** Hàng ngang căn giữa theo chiều dọc, hai đầu dàn ra hai bên (dùng trong style của Pressable) */
export const rowBetween: ViewStyle = {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
};

/** Quầng cam dưới nút nổi màu chính (nút trợ lý AI) */
export const shadowPrimary: ViewStyle = { boxShadow: '0px 6px 18px rgba(238, 77, 45, 0.35)' };

/** Bóng của hộp thoại giữa màn hình */
export const shadowDialog: ViewStyle = { boxShadow: '0px 12px 40px rgba(15, 23, 42, 0.25)' };

/**
 * Font Plus Jakarta Sans (theo CLAUDE.md). Android không tự làm đậm font tùy chỉnh nên mỗi độ đậm là một
 * file riêng: fontFamilyFor() đổi fontWeight sang đúng tên font đã nạp ở app/_layout.tsx.
 */
export const fontFiles = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
} as const;

export function fontFamilyFor(weight: string | number | undefined): string {
  const w =
    weight === 'bold' ? 700 : weight === 'normal' || weight === undefined ? 400 : Number(weight);
  if (w >= 800) return fontFiles.extrabold;
  if (w >= 700) return fontFiles.bold;
  if (w >= 600) return fontFiles.semibold;
  if (w >= 500) return fontFiles.medium;
  return fontFiles.regular;
}

/** Màu gradient của phần đầu (header) các trang, #F53D2D → #FF6633 */
export const headerGradient = ['#F53D2D', '#FF6633'] as const;

/** Trắng mờ theo độ đậm `a` (0..1), dùng cho chữ/nền đặt trên nền cam hoặc ảnh */
export const whiteAlpha = (a: number) => `rgba(255, 255, 255, ${a})`;
/** Đen mờ theo độ đậm `a` (0..1), dùng cho lớp phủ trên ảnh */
export const blackAlpha = (a: number) => `rgba(0, 0, 0, ${a})`;
