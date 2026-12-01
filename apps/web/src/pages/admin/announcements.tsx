import { IconArrowBackUp, IconSend, IconSpeakerphone } from '@tabler/icons-react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { FormField, inputClass } from '@/components/console/form-field';
import { PANEL, useListParams } from '@/components/console/list-tools';
import { Pager } from '@/components/console/pager';
import { PageHeader } from '@/components/layout/page-header';
import { ConfirmDialog } from '@/components/orders/order-parts';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import type { Announcement, Audience } from '@/lib/admin-content-types';
import { API, api } from '@/lib/api';
import { newIdempotencyKey, showApiError } from '@/lib/form';
import { formatDateTime } from '@/lib/format';
import type { Page } from '@/lib/types';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 10;
const KEY = ['admin', 'announcements'] as const;
const PATH = `${API.market}/admin/announcements`;

const AUDIENCES: Record<Audience, { label: string; hint: string }> = {
  ALL: { label: 'Tất cả người dùng', hint: 'Tài khoản đang hoạt động' },
  BUYERS: { label: 'Người đã từng mua', hint: 'Có ít nhất một đơn' },
  SELLERS: { label: 'Người bán', hint: 'Chủ shop đã được duyệt' },
  AFFILIATES: { label: 'Cộng tác viên', hint: 'Cộng tác viên đang hoạt động' },
};

interface Form {
  title: string;
  content: string;
  link: string;
}
const EMPTY: Form = { title: '', content: '', link: '' };

/**
 * Quản trị › Thông báo gửi nhóm (MSG-03, bộ quyền SYSTEM): soạn một tin gửi cho cả nhóm, chỉ hiện trong app; xem
 * lịch sử gửi, số người đã đọc, thu hồi.
 */
export function AnnouncementsPage() {
  const qc = useQueryClient();
  const { update, page } = useListParams();
  const [audience, setAudience] = useState<Audience>('ALL');
  const [draft, setDraft] = useState<Form | null>(null);
  // Mỗi bản soạn một mã chống gửi lặp: bấm hai lần hay gửi lại sau lỗi mạng không gửi hai lần
  const [requestKey, setRequestKey] = useState(newIdempotencyKey);
  const [recalling, setRecalling] = useState<Announcement | null>(null);
  const form = useForm<Form>({ defaultValues: EMPTY });
  const { errors } = form.formState;
  const size = useQuery({
    queryKey: [...KEY, 'size', audience],
    queryFn: () => api<{ count: number }>(`${PATH}/audience`, { query: { audience } }),
    staleTime: 30_000,
  });
  const list = useQuery({
    queryKey: [...KEY, 'list', page],
    queryFn: () => api<Page<Announcement>>(PATH, { query: { page, pageSize: PAGE_SIZE } }),
    placeholderData: keepPreviousData,
  });

  const send = async () => {
    try {
      const a = await api<Announcement>(PATH, {
        method: 'POST',
        idempotencyKey: requestKey,
        body: {
          audience,
          title: draft!.title.trim(),
          content: draft!.content.trim(),
          link: draft!.link.trim() || null,
        },
      });
      toast.success(`Đã gửi cho ${a.recipientCount.toLocaleString('vi-VN')} người.`);
      form.reset(EMPTY);
      setRequestKey(newIdempotencyKey());
      void qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      showApiError(e, form.setError);
    }
  };
  const recall = async () => {
    try {
      await api(`${PATH}/${recalling!.id}/recall`, { method: 'POST' });
      toast.success('Đã thu hồi thông báo.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Chưa thu hồi được, bạn thử lại.');
      throw e;
    } finally {
      void qc.invalidateQueries({ queryKey: KEY });
    }
  };
  const content = form.watch('content');

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        crumbs={[{ label: 'Hệ thống' }, { label: 'Thông báo gửi nhóm' }]}
        title="Thông báo gửi nhóm"
        description="Tin hiện ở chuông thông báo của người nhận."
      />
      <form
        noValidate
        onSubmit={form.handleSubmit((v) => setDraft(v))}
        className={cn(PANEL, 'space-y-4 p-4 md:p-5')}
      >
        <div>
          <div className="mb-2 text-sm font-medium text-ink">Gửi cho</div>
          <div
            className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
            role="radiogroup"
            aria-label="Nhóm nhận"
          >
            {(Object.keys(AUDIENCES) as Audience[]).map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={audience === a}
                onClick={() => setAudience(a)}
                className={cn(
                  'rounded-lg border px-3 py-2.5 text-left transition',
                  audience === a
                    ? 'border-navy bg-champagne-50'
                    : 'border-ink/15 hover:border-navy/40',
                )}
              >
                <span
                  className={cn(
                    'block text-sm font-semibold',
                    audience === a ? 'text-navy' : 'text-charcoal',
                  )}
                >
                  {AUDIENCES[a].label}
                </span>
                <span className="block text-xs text-muted-foreground">{AUDIENCES[a].hint}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {size.isPending
              ? 'Đang đếm người nhận…'
              : size.isError
                ? size.error.message
                : `${size.data.count.toLocaleString('vi-VN')} người sẽ nhận.`}
          </p>
        </div>
        <FormField label="Tiêu đề" htmlFor="title" error={errors.title?.message} required>
          <Input
            id="title"
            maxLength={150}
            className={inputClass}
            aria-invalid={!!errors.title}
            {...form.register('title', {
              validate: (x) => x.trim().length >= 5 || 'Tiêu đề dài từ 5 ký tự.',
            })}
          />
        </FormField>
        <FormField
          label="Nội dung"
          htmlFor="content"
          error={errors.content?.message}
          hint={`${content.length}/500`}
          required
        >
          <Textarea
            id="content"
            rows={3}
            maxLength={500}
            className="rounded-lg bg-white focus-visible:border-champagne"
            aria-invalid={!!errors.content}
            {...form.register('content', {
              validate: (x) => x.trim().length >= 10 || 'Nội dung dài từ 10 ký tự.',
            })}
          />
        </FormField>
        <FormField
          label="Trang mở khi bấm"
          htmlFor="link"
          error={errors.link?.message}
          hint="Đường dẫn trong sàn, ví dụ /gian-hang. Bỏ trống thì không mở trang nào."
        >
          <Input
            id="link"
            maxLength={255}
            placeholder="/"
            className={inputClass}
            aria-invalid={!!errors.link}
            {...form.register('link', {
              validate: (x) =>
                !x.trim() || /^\/(?!\/)\S*$/.test(x.trim()) || 'Đường dẫn bắt đầu bằng một dấu /.',
            })}
          />
        </FormField>
        <div className="flex justify-end">
          <Button type="submit" className="h-10 rounded-lg px-5" disabled={size.data?.count === 0}>
            <IconSend /> Gửi thông báo
          </Button>
        </div>
      </form>

      <h2 className="mt-8 mb-3 font-semibold text-charcoal">Đã gửi</h2>
      <div className={PANEL}>
        {list.isPending ? (
          <div className="space-y-3 p-4 md:p-5">
            <Skeleton className="h-16 rounded-xl" />
            <Skeleton className="h-16 rounded-xl" />
          </div>
        ) : list.isError ? (
          <LoadError message={list.error.message} onRetry={() => void list.refetch()} />
        ) : list.data.items.length === 0 ? (
          <EmptyState icon={IconSpeakerphone} title="Chưa gửi thông báo nào" />
        ) : (
          <ul className="divide-y">
            {list.data.items.map((a) => (
              <li key={a.id} className="flex flex-col gap-2 px-4 py-4 md:flex-row md:px-5">
                <div className={cn('min-w-0 flex-1 text-sm', a.recalledAt && 'opacity-60')}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-charcoal">{a.title}</span>
                    {a.recalledAt && <StatusBadge tone="neutral">Đã thu hồi</StatusBadge>}
                  </div>
                  <p className="mt-1 break-words whitespace-pre-line text-ink/75">{a.content}</p>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {AUDIENCES[a.audience].label} · {a.createdByName} ·{' '}
                    {formatDateTime(a.createdAt)}
                    {a.link && ` · mở ${a.link}`}
                  </div>
                </div>
                <div className="flex shrink-0 items-center justify-between gap-4 md:flex-col md:items-end md:justify-center md:gap-2">
                  <span className="text-sm text-ink/70 tabular-nums">
                    {a.recalledAt
                      ? `${a.recipientCount.toLocaleString('vi-VN')} người nhận`
                      : `${a.readCount.toLocaleString('vi-VN')}/${a.recipientCount.toLocaleString('vi-VN')} đã đọc`}
                  </span>
                  {!a.recalledAt && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-lg text-ink/60 hover:text-red-600"
                      onClick={() => setRecalling(a)}
                    >
                      <IconArrowBackUp className="size-4" /> Thu hồi
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {list.data && list.data.total > 0 && (
          <div className="border-t px-4 py-3 md:px-5">
            <Pager
              page={page}
              pageSize={PAGE_SIZE}
              total={list.data.total}
              onChange={(p) => update({ page: p > 1 ? String(p) : null })}
            />
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!draft}
        onOpenChange={(o) => !o && setDraft(null)}
        title={`Gửi cho ${AUDIENCES[audience].label.toLowerCase()}?`}
        description={
          size.data
            ? `${size.data.count.toLocaleString('vi-VN')} người nhận ngay sau khi bấm gửi.`
            : 'Người nhận thấy ngay sau khi bấm gửi.'
        }
        confirmLabel="Gửi"
        onConfirm={send}
      >
        <div className="rounded-lg bg-page p-3 text-sm">
          <div className="font-semibold text-charcoal">{draft?.title}</div>
          <p className="mt-1 break-words whitespace-pre-line text-ink/75">{draft?.content}</p>
          {draft?.link.trim() && (
            <div className="mt-1 text-xs text-muted-foreground">Mở {draft.link.trim()}</div>
          )}
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={!!recalling}
        onOpenChange={(o) => !o && setRecalling(null)}
        title="Thu hồi thông báo?"
        description={`"${recalling?.title ?? ''}" biến mất khỏi hộp thông báo của mọi người nhận, kể cả người đã đọc.`}
        confirmLabel="Thu hồi"
        onConfirm={recall}
      />
    </div>
  );
}
