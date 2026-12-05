import { Toaster as Sonner, type ToasterProps } from 'sonner';

/**
 * Thông báo nhỏ (toast). Gọi: toast.success('Đã lưu') từ 'sonner'. Tự tắt sau 2,5 giây.
 * Ở giữa, ngay dưới header (chủ đồ án chốt 06/12/2026): không che giỏ hàng, chuông, menu tài khoản ở góc phải.
 * Header khu mua hàng cao 84px trên máy tính, 56px trên điện thoại (site-header.tsx).
 */
const Toaster = (props: ToasterProps) => (
  <Sonner
    position="top-center"
    offset={{ top: 92 }}
    mobileOffset={{ top: 64 }}
    richColors
    closeButton
    duration={2500}
    toastOptions={{ classNames: { toast: 'font-sans' } }}
    {...props}
  />
);

export { Toaster };
