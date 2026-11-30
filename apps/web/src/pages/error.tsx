import { useRouteError } from 'react-router';
import { BrandLogo } from '@/components/brand-logo';
import { Button } from '@/components/ui/button';
import { isChunkError } from '@/lib/reload-once';

/** Trang lỗi chung: lỗi bất ngờ khi dựng trang, hoặc không tải được file của trang */
export function ErrorPage() {
  const outdated = isChunkError(useRouteError());
  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-page px-4 text-center">
      <BrandLogo tone="dark" />
      <h1 className="mt-8 text-xl font-semibold text-charcoal">
        {outdated ? 'Chưa tải được trang' : 'Trang gặp lỗi'}
      </h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        {outdated
          ? 'Sàn vừa được cập nhật hoặc mạng bị gián đoạn. Bạn tải lại trang để tiếp tục.'
          : 'Bạn thử tải lại trang. Nếu vẫn lỗi, hãy quay về trang chủ.'}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button className="rounded-lg px-6" onClick={() => window.location.reload()}>
          Tải lại trang
        </Button>
        {/* Tải lại cả web, không dùng Link: trạng thái trang đang lỗi */}
        <Button asChild variant="outline" className="rounded-lg px-6">
          <a href="/">Về trang chủ</a>
        </Button>
      </div>
    </div>
  );
}
