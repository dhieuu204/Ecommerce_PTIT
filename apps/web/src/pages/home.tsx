import { useQuery } from '@tanstack/react-query';
import { LoadError } from '@/components/console/empty-state';
import { HomeBlock } from '@/components/home/home-blocks';
import { BackToTop, SideRail } from '@/components/home/home-floating';
import { Reveal } from '@/components/home/home-sections';
import { Skeleton } from '@/components/ui/skeleton';
import { API, api } from '@/lib/api';
import type { PublicSection } from '@/lib/section-types';

export const HOME_SECTIONS_KEY = ['home-sections'] as const;

/** Khối đầu trang hiện ngay, không chờ cuộn */
const INSTANT = new Set(['HERO', 'VOUCHERS']);

/**
 * Trang chủ khu mua hàng: các khối theo thứ tự admin xếp (ADM-04). Chưa tùy chỉnh thì máy chủ trả bố cục mặc
 * định (thiết kế trang chủ đã chốt 27/10/2026). Các khối hiện dần khi cuộn tới.
 */
export function HomePage() {
  const sections = useQuery({
    queryKey: HOME_SECTIONS_KEY,
    queryFn: () => api<PublicSection[]>(`${API.market}/home-sections`),
    staleTime: 60_000,
  });

  if (sections.isPending) {
    return (
      <div className="mx-auto max-w-7xl space-y-8 px-4 pt-4 md:pt-5">
        <Skeleton className="aspect-[23/10] rounded-3xl lg:aspect-[23/7]" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }
  if (sections.isError) {
    return (
      <div className="mx-auto max-w-7xl px-4 pt-8">
        <div className="rounded-2xl bg-card">
          <LoadError message={sections.error.message} onRetry={() => void sections.refetch()} />
        </div>
      </div>
    );
  }
  return (
    <>
      {sections.data.map((s) =>
        INSTANT.has(s.type) ? (
          <HomeBlock key={s.key} section={s} />
        ) : (
          <Reveal key={s.key}>
            <HomeBlock section={s} />
          </Reveal>
        ),
      )}
      <SideRail />
      <BackToTop />
    </>
  );
}
