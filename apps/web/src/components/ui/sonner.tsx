import { Toaster as Sonner, type ToasterProps } from 'sonner';

/**
 * Thông báo nhỏ (toast). Gọi: toast.success('Đã lưu') từ 'sonner'. Tự tắt sau 2 giây.
 * Góc dưới bên trái: không che header, giỏ hàng, nút Trợ lý và nút lên đầu trang ở góc phải dưới.
 */
const Toaster = (props: ToasterProps) => (
  <Sonner
    position="bottom-left"
    offset={24}
    mobileOffset={16}
    richColors
    closeButton
    duration={2000}
    toastOptions={{ classNames: { toast: 'font-sans' } }}
    {...props}
  />
);

export { Toaster };
