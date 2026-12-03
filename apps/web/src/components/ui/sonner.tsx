import { Toaster as Sonner, type ToasterProps } from 'sonner';

/** Thông báo nhỏ góc màn hình (toast). Gọi: toast.success('Đã lưu') từ 'sonner'. Tự tắt sau 2,5 giây. */
const Toaster = (props: ToasterProps) => (
  <Sonner
    position="top-right"
    richColors
    closeButton
    duration={2500}
    toastOptions={{ classNames: { toast: 'font-sans' } }}
    {...props}
  />
);

export { Toaster };
