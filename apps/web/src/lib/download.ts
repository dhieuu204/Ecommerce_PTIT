import { apiBlob } from './api';

/** Tải một file cần đăng nhập (ví dụ file Excel) về máy */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const url = URL.createObjectURL(await apiBlob(path));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  // Trình duyệt cần một nhịp để bắt đầu tải trước khi thu hồi
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
