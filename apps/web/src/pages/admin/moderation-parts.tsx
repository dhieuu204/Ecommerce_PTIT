import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { LoadError } from '@/components/console/empty-state';
import { ReasonDialog } from '@/components/orders/order-parts';
import { Skeleton } from '@/components/ui/skeleton';
import { useReasonLabels } from '@/hooks/use-reasons';
import type { ContentDecision } from '@/lib/admin-content-types';
import { API, api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { ReasonGroup } from '@/lib/reason-types';
import { cn } from '@/lib/utils';

const RESTORE_REASONS = ['Người bán đã sửa nội dung', 'Xem lại không thấy vi phạm'];
const REVIEW_RESTORE_REASONS = ['Xem lại không thấy vi phạm', 'Gỡ nhầm đánh giá'];

/** Đối tượng đang chờ admin ghi lý do gỡ/khôi phục */
export interface ModerationTarget {
  id: string;
  name: string;
  action: 'REMOVE' | 'RESTORE';
}

const KINDS = {
  products: {
    what: 'sản phẩm',
    group: 'PRODUCT_REMOVE',
    restore: RESTORE_REASONS,
    removeNote:
      'Sản phẩm biến mất khỏi sàn, người bán nhận lý do và không tự bật lại được. Thao tác được ghi nhật ký.',
    restoreNote: 'Sản phẩm về trạng thái ẩn, người bán tự bật bán lại. Thao tác được ghi nhật ký.',
  },
  reviews: {
    what: 'đánh giá',
    group: 'REVIEW_REMOVE',
    restore: REVIEW_RESTORE_REASONS,
    removeNote:
      'Đánh giá không hiện, không tính vào sao của sản phẩm và shop; người viết nhận lý do. Thao tác được ghi nhật ký.',
    restoreNote: 'Đánh giá hiện lại và được tính sao. Thao tác được ghi nhật ký.',
  },
} as const satisfies Record<
  string,
  {
    what: string;
    group: ReasonGroup;
    restore: string[];
    removeNote: string;
    restoreNote: string;
  }
>;

/**
 * Hộp ghi lý do gỡ/khôi phục sản phẩm hoặc đánh giá (MOD-02, MOD-03). Quyết định lưu ở approval-service,
 * marketplace áp dụng sau vài giây nên danh sách được tải lại vài lần.
 */
export function ModerationDialog({
  kind,
  target,
  onClose,
  listKey,
}: {
  kind: keyof typeof KINDS;
  target: ModerationTarget | null;
  onClose: () => void;
  listKey: readonly unknown[];
}) {
  const qc = useQueryClient();
  const k = KINDS[kind];
  const removeReasons = useReasonLabels(k.group);
  const remove = target?.action === 'REMOVE';

  const submit = async (reason: string) => {
    if (!target) return;
    try {
      await api(`${API.approval}/admin/${kind}/${target.id}/${remove ? 'remove' : 'restore'}`, {
        method: 'POST',
        body: { reason },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Chưa thực hiện được, bạn thử lại.');
      throw e;
    }
    toast.success(remove ? `Đã gỡ ${k.what}.` : `Đã khôi phục ${k.what}.`);
    const refresh = () => void qc.invalidateQueries({ queryKey: listKey });
    refresh();
    for (const ms of [1000, 3000, 6000]) window.setTimeout(refresh, ms);
    void qc.invalidateQueries({ queryKey: decisionsKey(kind, target.id) });
  };

  return (
    <ReasonDialog
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      title={remove ? `Gỡ ${k.what}?` : `Khôi phục ${k.what}?`}
      description={
        <>
          <span className="line-clamp-2 font-medium text-charcoal">{target?.name}</span>
          <span className="mt-1 block">{remove ? k.removeNote : k.restoreNote}</span>
        </>
      }
      reasons={remove ? removeReasons : [...k.restore]}
      minLength={5}
      confirmLabel={remove ? 'Gỡ' : 'Khôi phục'}
      destructive={remove}
      onSubmit={submit}
    />
  );
}

const decisionsKey = (kind: keyof typeof KINDS, id: string) =>
  ['admin', 'content-decisions', kind, id] as const;

/** Lịch sử gỡ/khôi phục, mới nhất trước */
export function DecisionHistory({ kind, id }: { kind: keyof typeof KINDS; id: string }) {
  const q = useQuery({
    queryKey: decisionsKey(kind, id),
    queryFn: () =>
      api<{ items: ContentDecision[] }>(
        `${API.approval}/admin/${kind}/${id}/${kind === 'products' ? 'violations' : 'decisions'}`,
      ),
  });
  if (q.isPending) return <Skeleton className="h-12 rounded-lg" />;
  if (q.isError) {
    return <LoadError message={q.error.message} onRetry={() => void q.refetch()} />;
  }
  if (q.data.items.length === 0) {
    return <p className="text-sm text-muted-foreground">Chưa bị gỡ lần nào.</p>;
  }
  return (
    <ul className="space-y-2.5">
      {q.data.items.map((d) => (
        <li key={d.id} className="flex gap-2.5 text-sm">
          <span
            className={cn(
              'mt-1.5 size-2 shrink-0 rounded-full',
              d.action === 'REMOVE' ? 'bg-red-500' : 'bg-emerald-500',
            )}
          />
          <div className="min-w-0">
            <span className="font-medium text-charcoal">
              {d.action === 'REMOVE' ? 'Gỡ' : 'Khôi phục'}
            </span>
            <span className="text-ink/70">: {d.reason}</span>
            <div className="text-xs text-muted-foreground">
              {d.decidedByName} · {formatDateTime(d.createdAt)}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
