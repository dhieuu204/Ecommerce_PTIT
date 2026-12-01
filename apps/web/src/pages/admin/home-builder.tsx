import { SectionBuilder } from '@/components/console/section-builder';
import { HOME_SECTIONS_KEY } from '@/pages/home';

/** Quản trị › Trang chủ (ADM-04, bộ quyền SYSTEM) */
export function HomeBuilderPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <SectionBuilder
        scope="home"
        crumbs={[{ label: 'Nội dung sàn' }, { label: 'Trang chủ' }]}
        title="Trang chủ"
        texts={{
          customized: 'Các khối hiện trên trang chủ theo thứ tự dưới đây.',
          original: 'Đang dùng bố cục mặc định. Khu nổi bật theo hai danh mục đứng đầu.',
        }}
        viewTo="/"
        publicKey={HOME_SECTIONS_KEY}
      />
    </div>
  );
}
