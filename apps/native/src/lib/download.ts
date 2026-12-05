/**
 * Lưu một file cần đăng nhập rồi mở bảng chia sẻ của máy (lưu vào Files/Drive, gửi Zalo, email…), thay cho
 * downloadFile của web. File ghi vào thư mục đệm của app, máy tự dọn; tên file do app đặt, không lấy từ máy chủ.
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { apiBytes, type RequestOptions } from './api';

const XLSX = {
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  UTI: 'org.openxmlformats.spreadsheetml.sheet',
};

/** Chỉ giữ chữ, số, gạch nối, dấu chấm trong tên file */
const safeName = (name: string) => name.replace(/[^\w.-]/g, '_');

export async function shareExcel(
  path: string,
  query: RequestOptions['query'],
  filename: string,
  dialogTitle: string,
): Promise<void> {
  const bytes = await apiBytes(path, query);
  const file = new File(Paths.cache, safeName(filename));
  if (file.exists) file.delete();
  file.create();
  await file.write(bytes);
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Máy này chưa hỗ trợ chia sẻ file.');
  }
  await Sharing.shareAsync(file.uri, { ...XLSX, dialogTitle });
}
