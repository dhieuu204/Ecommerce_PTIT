/**
 * Chọn ảnh trong thư viện của máy và tải lên máy chủ (multipart, trường `file`). Dùng chung cho Kênh người bán
 * (ảnh sản phẩm, logo, bằng chứng) và khu quản trị (ảnh danh mục, biên lai).
 */
import * as ImagePicker from 'expo-image-picker';
import { notify } from '@/components/ui';
import { ApiError, api, fileField } from './api';
import { PRODUCT_LIMITS } from './product-limits';

/** Mở thư viện ảnh của máy; trả danh sách ảnh đã chọn (rỗng khi hủy hoặc không cho quyền) */
export async function pickImages(max: number): Promise<ImagePicker.ImagePickerAsset[]> {
  if (max <= 0) return [];
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    notify('Bạn cần cho phép app truy cập ảnh để chọn ảnh.');
    return [];
  }
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: max > 1,
    selectionLimit: max,
    quality: 0.85,
  });
  if (res.canceled) return [];
  return res.assets.slice(0, max);
}

/** Tải một ảnh lên (multipart, trường `file`); trả phản hồi của máy chủ */
export async function uploadImage<R>(
  path: string,
  asset: ImagePicker.ImagePickerAsset,
): Promise<R> {
  const form = new FormData();
  form.append('file', fileField(asset));
  return api<R>(path, { method: 'POST', formData: form });
}

/** Lỗi tải ảnh dễ hiểu */
export function uploadError(e: unknown, maxMb = PRODUCT_LIMITS.imageMaxMb): string {
  if (e instanceof ApiError) {
    if (e.code === 'INVALID_IMAGE') return 'File không phải ảnh JPG, PNG hoặc WebP.';
    if (e.code === 'FILE_TOO_LARGE') return `Ảnh tối đa ${maxMb} MB.`;
    return e.message;
  }
  return 'Tải ảnh không thành công, bạn thử lại.';
}
