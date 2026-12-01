import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { LoadError } from '@/components/console/empty-state';
import { RichText } from '@/components/rich-text';
import { Skeleton } from '@/components/ui/skeleton';
import { useTitle } from '@/hooks/use-site';
import { API, api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { NotFoundPage } from './not-found';

export interface PageContent {
  slug: string;
  title: string;
  content: string;
  updatedAt: string;
}

/** Trang nội dung admin soạn (ADM-05): /trang/<đường dẫn> */
export function ContentPage() {
  const { slug = '' } = useParams();
  const page = useQuery({
    queryKey: ['content-page', slug],
    queryFn: () => api<PageContent>(`${API.market}/pages/${encodeURIComponent(slug)}`),
  });
  useTitle(page.data?.title);

  if (page.error instanceof ApiError && page.error.status === 404) return <NotFoundPage />;
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:py-10">
      <article className="rounded-2xl bg-card p-5 shadow-[0_1px_2px_rgba(15,26,61,0.04)] md:p-8">
        {page.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        ) : page.isError ? (
          <LoadError message={page.error.message} onRetry={() => void page.refetch()} />
        ) : (
          <>
            <h1 className="text-xl font-bold tracking-tight text-charcoal md:text-2xl">
              {page.data.title}
            </h1>
            <p className="mt-1 mb-5 text-xs text-muted-foreground">
              Cập nhật {formatDate(page.data.updatedAt)}
            </p>
            <RichText text={page.data.content} />
          </>
        )}
      </article>
    </div>
  );
}
