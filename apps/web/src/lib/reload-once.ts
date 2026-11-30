const KEY = 'hk.reloaded-at';
/** Trong khoảng này chỉ tự tải lại một lần, tránh tải lại mãi khi lỗi thật */
const WINDOW_MS = 60_000;

/** Lỗi không tải được file JS/CSS của một trang (thường do sàn vừa cập nhật bản mới) */
export function isChunkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  return /dynamically imported module|importing a module script failed|unable to preload/i.test(
    message,
  );
}

/** Tải lại trang một lần; vừa tải lại rồi thì trả false */
export function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < WINDOW_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // Trình duyệt chặn bộ nhớ: không tự tải lại, người dùng bấm nút ở trang lỗi
    return false;
  }
  window.location.reload();
  return true;
}

/** Đang mở web mà sàn cập nhật: file cũ không còn, tự tải lại để lấy bản mới */
export function installChunkReload(): void {
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadOnce()) event.preventDefault();
  });
}
