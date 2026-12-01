import { AppError } from '@san/nest-common';
import type { StorageService } from '../uploads/storage.service';
import { BANNER_IMAGE_PREFIX } from '../uploads/uploads.controller';

/** Chỉ đường dẫn trong sàn: một dấu / ở đầu (không phải //trang-khac), không khoảng trắng, không dấu \ */
export const INTERNAL_PATH = /^\/(?!\/)[^\s\\]*$/;
export const INTERNAL_PATH_MESSAGE =
  'Đường dẫn phải là trang trong sàn, bắt đầu bằng một dấu /, ví dụ /danh-muc/laptop.';

/** Trang trong sàn, hoặc trang ngoài bắt đầu bằng https:// (chân trang, mạng xã hội) */
export const SAFE_LINK = /^(\/(?!\/)[^\s\\]*|https:\/\/[^\s\\]+)$/;
export const SAFE_LINK_MESSAGE =
  'Link phải là trang trong sàn (bắt đầu bằng /) hoặc trang ngoài bắt đầu bằng https://.';

export const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
/** Chuỗi rỗng coi như không có (null) */
export const trimOrNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/** Chỉ nhận ảnh đã tải qua API tải ảnh của trang admin (thư mục `folder`), không nhận ảnh trang khác */
export function assertUploadedImage(
  storage: StorageService,
  url: string,
  folder = BANNER_IMAGE_PREFIX,
): void {
  const prefix = storage.publicUrl(folder);
  if (!url.startsWith(prefix) || !/^[\w-]+\.\w+$/.test(url.slice(prefix.length))) {
    throw new AppError(400, 'INVALID_BANNER_IMAGE', 'Ảnh phải được tải lên từ trang này.');
  }
}
