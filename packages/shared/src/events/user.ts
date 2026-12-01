/** Sự kiện của tài khoản (ACC-06). */

/**
 * user-service → marketplace-service: họ tên hoặc ảnh đại diện vừa đổi. marketplace giữ bản sao (bảng
 * buyer_profiles) để hiện ảnh trong đánh giá và chat.
 * Sự kiện có thể tới sai thứ tự: chỉ áp khi `version` lớn hơn bản đang giữ.
 */
export const USER_PROFILE_UPDATED = 'user.profile_updated';
export interface UserProfileUpdatedPayload {
  userId: string;
  fullName: string;
  /** null = đã gỡ ảnh */
  avatarUrl: string | null;
  /** Lúc sửa hồ sơ (ms), dùng để bỏ sự kiện cũ tới sau */
  version: number;
}
