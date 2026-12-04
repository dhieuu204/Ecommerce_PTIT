import type { ImagePickerAsset } from 'expo-image-picker';
import { IMAGE_TYPES } from './product-limits';

/**
 * Kiểm loại (JPG, PNG, WebP) và dung lượng ảnh vừa chọn trước khi tải lên; trả câu lỗi hoặc null.
 * Backend vẫn tự kiểm; đây chỉ để báo sớm.
 */
export function checkImage(asset: ImagePickerAsset, maxMb: number): string | null {
  if (asset.mimeType && !IMAGE_TYPES.includes(asset.mimeType)) {
    return 'Chỉ nhận ảnh JPG, PNG hoặc WebP.';
  }
  if (asset.fileSize && asset.fileSize > maxMb * 1024 * 1024) return `Ảnh tối đa ${maxMb} MB.`;
  return null;
}
