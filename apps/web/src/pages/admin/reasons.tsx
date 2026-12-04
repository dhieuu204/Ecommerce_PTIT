import { IconArrowDown, IconArrowUp, IconLoader2, IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { LoadError } from '@/components/console/empty-state';
import { inputClass, nativeSelectClass } from '@/components/console/form-field';
import { PANEL, useListParams } from '@/components/console/list-tools';
import { PageHeader } from '@/components/layout/page-header';
import { ConfirmDialog } from '@/components/orders/order-parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { adminReasonsKey, reasonsKey } from '@/hooks/use-reasons';
import { API, api, ApiError } from '@/lib/api';
import { validateReasonRows } from '@/lib/reason-rules';
import type { AdminReasons, ReasonGroup, ReasonItem, ReasonKind } from '@/lib/reason-types';
import { cn } from '@/lib/utils';

const PATH = `${API.market}/admin/reasons`;
const KEY = [...adminReasonsKey, 'full'] as const;
const MAX = 20;
const USED_BY = [
  { value: 'BUYER', label: 'Người mua chọn' },
  { value: 'SELLER', label: 'Người bán chọn' },
  { value: 'ADMIN', label: 'Admin chọn' },
] as const;

type Draft = { key: string; code?: string; label: string; hint: string; kind: ReasonKind | '' };

let seq = 0;
const toDraft = (r: ReasonItem): Draft => ({
  key: `${r.code}-${++seq}`,
  code: r.code,
  label: r.label,
  hint: r.hint ?? '',
  kind: r.kind ?? '',
});

/**
 * Quản trị › Danh sách lý do (ADM-07, bộ quyền SYSTEM): lý do hủy đơn, trả hàng, báo cáo, từ chối, gỡ nội dung.
 * Phiếu đã gửi giữ nguyên chữ của lý do lúc gửi.
 */
export function AdminReasonsPage() {
  const { params, update } = useListParams();
  const q = useQuery({ queryKey: KEY, queryFn: () => api<AdminReasons>(PATH) });
  const groups = q.data?.groups ?? [];
  const group = groups.find((g) => g.key === params.get('nhom')) ?? groups[0];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        crumbs={[{ label: 'Hệ thống' }, { label: 'Danh sách lý do' }]}
        title="Danh sách lý do"
        description="Lý do hiện trong các hộp chọn. Sửa ở đây không làm đổi phiếu đã gửi."
      />
      {q.isPending ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : q.isError ? (
        <div className={PANEL}>
          <LoadError message={q.error.message} onRetry={() => void q.refetch()} />
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          {/* Điện thoại: chọn nhóm bằng ô chọn */}
          <select
            value={group?.key}
            onChange={(e) => update({ nhom: e.target.value })}
            aria-label="Nhóm lý do"
            className={cn(nativeSelectClass, 'lg:hidden')}
          >
            {USED_BY.map((u) => (
              <optgroup key={u.value} label={u.label}>
                {groups
                  .filter((g) => g.usedBy === u.value)
                  .map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.label} ({q.data.lists[g.key].length})
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <nav className={cn(PANEL, 'hidden p-3 lg:block lg:self-start')} aria-label="Nhóm lý do">
            <div className="space-y-4">
              {USED_BY.map((u) => (
                <div key={u.value}>
                  <div className="px-2 pb-1 text-xs font-medium text-muted-foreground">
                    {u.label}
                  </div>
                  <div>
                    {groups
                      .filter((g) => g.usedBy === u.value)
                      .map((g) => (
                        <button
                          key={g.key}
                          type="button"
                          onClick={() => update({ nhom: g.key })}
                          className={cn(
                            'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm transition',
                            g.key === group?.key
                              ? 'bg-champagne-50 font-semibold text-navy'
                              : 'text-ink hover:bg-page',
                          )}
                        >
                          {g.label}
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {q.data.lists[g.key].length}
                          </span>
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </nav>
          {group && (
            <GroupEditor
              key={group.key}
              group={group}
              items={q.data.lists[group.key]}
              customized={q.data.customized.includes(group.key)}
            />
          )}
        </div>
      )}
    </div>
  );
}

function GroupEditor({
  group,
  items,
  customized,
}: {
  group: AdminReasons['groups'][number];
  items: ReasonItem[];
  customized: boolean;
}) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Draft[]>(() => items.map(toDraft));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  useEffect(() => {
    setRows(items.map(toDraft));
    setErrors({});
  }, [items]);
  const hasHint = group.fields.includes('hint');
  const hasKind = group.fields.includes('kind');
  const same =
    rows.length === items.length &&
    rows.every(
      (r, i) =>
        r.code === items[i]!.code &&
        r.label.trim() === items[i]!.label &&
        r.hint.trim() === (items[i]!.hint ?? '') &&
        r.kind === (items[i]!.kind ?? ''),
    );

  const apply = (data: AdminReasons) => {
    qc.setQueryData(KEY, data);
    void qc.invalidateQueries({ queryKey: reasonsKey });
    void qc.invalidateQueries({ queryKey: adminReasonsKey, exact: true });
  };
  const set = (key: string, next: Partial<Draft>) => {
    setRows((l) => l.map((r) => (r.key === key ? { ...r, ...next } : r)));
    setErrors({});
  };
  const move = (i: number, d: -1 | 1) =>
    setRows((l) => {
      const next = [...l];
      [next[i], next[i + d]] = [next[i + d]!, next[i]!];
      return next;
    });
  const save = async () => {
    // Kiểm trước khi gửi, báo đúng dòng sai (Test 3, QT-14); máy chủ vẫn kiểm lại
    const local = validateReasonRows(rows, hasKind);
    if (Object.keys(local).length) {
      setErrors(local);
      toast.error(Object.values(local)[0]!);
      return;
    }
    setBusy(true);
    try {
      apply(
        await api<AdminReasons>(`${PATH}/${group.key satisfies ReasonGroup}`, {
          method: 'PUT',
          body: {
            items: rows.map((r) => ({
              code: r.code,
              label: r.label.trim(),
              ...(hasHint ? { hint: r.hint.trim() || null } : {}),
              ...(hasKind && r.kind ? { kind: r.kind } : {}),
            })),
          },
        }),
      );
      toast.success('Đã lưu danh sách lý do.');
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields : {};
      setErrors(fields);
      toast.error(
        Object.values(fields)[0] ??
          (e instanceof Error ? e.message : 'Chưa lưu được, bạn thử lại.'),
      );
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    try {
      apply(await api<AdminReasons>(`${PATH}/${group.key}`, { method: 'DELETE' }));
      toast.success('Đã về danh sách mặc định.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Chưa thực hiện được, bạn thử lại.');
      throw e;
    }
  };

  return (
    <section className={PANEL}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 md:px-5">
        <h2 className="font-semibold text-charcoal">{group.label}</h2>
        {customized && (
          <button
            type="button"
            onClick={() => setResetting(true)}
            className="text-sm text-ink/55 hover:text-navy"
          >
            Về mặc định
          </button>
        )}
      </header>
      <ul className="divide-y">
        {rows.map((r, i) => (
          <li key={r.key} className="flex items-start gap-2 px-4 py-3 md:px-5">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  value={r.label}
                  maxLength={100}
                  aria-label={`Lý do ${i + 1}`}
                  aria-invalid={!!errors[`items.${i}.label`]}
                  onChange={(e) => set(r.key, { label: e.target.value })}
                  className={inputClass}
                />
                {hasKind && (
                  <select
                    value={r.kind}
                    aria-label={`Loại lỗi của lý do ${i + 1}`}
                    aria-invalid={!!errors[`items.${i}.kind`]}
                    onChange={(e) => set(r.key, { kind: e.target.value as ReasonKind })}
                    className={cn(nativeSelectClass, 'sm:w-44')}
                  >
                    <option value="" disabled>
                      Chọn loại lỗi
                    </option>
                    <option value="ITEM">Lỗi của hàng</option>
                    <option value="SHOP">Lỗi của shop</option>
                  </select>
                )}
              </div>
              {hasHint && (
                <Input
                  value={r.hint}
                  maxLength={120}
                  placeholder="Giải thích (không bắt buộc)"
                  aria-label={`Giải thích của lý do ${i + 1}`}
                  onChange={(e) => set(r.key, { hint: e.target.value })}
                  className={cn(inputClass, 'h-9 text-sm')}
                />
              )}
              {(errors[`items.${i}.label`] ?? errors[`items.${i}.kind`]) && (
                <p className="text-xs text-destructive">
                  {errors[`items.${i}.label`] ?? errors[`items.${i}.kind`]}
                </p>
              )}
            </div>
            <div className="flex shrink-0">
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Lên"
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <IconArrowUp />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Xuống"
                disabled={i === rows.length - 1}
                onClick={() => move(i, 1)}
              >
                <IconArrowDown />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Xóa lý do ${r.label}`}
                disabled={rows.length === 1}
                onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))}
                className="text-ink/55 hover:text-red-600"
              >
                <IconTrash />
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3.5 md:px-5">
        <Button
          variant="outline"
          className="rounded-lg"
          disabled={rows.length >= MAX}
          onClick={() =>
            setRows((l) => [
              ...l,
              { key: `new-${++seq}`, label: '', hint: '', kind: hasKind ? 'ITEM' : '' },
            ])
          }
        >
          <IconPlus /> Thêm lý do
        </Button>
        <div className="flex gap-2">
          {!same && (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setRows(items.map(toDraft));
                setErrors({});
              }}
            >
              Hủy thay đổi
            </Button>
          )}
          <Button disabled={same || busy} onClick={() => void save()}>
            {busy && <IconLoader2 className="size-4 animate-spin" />} Lưu
          </Button>
        </div>
      </footer>
      <ConfirmDialog
        open={resetting}
        onOpenChange={setResetting}
        title="Về danh sách mặc định?"
        description={`Các lý do đã sửa của nhóm "${group.label}" bị thay bằng danh sách ban đầu. Phiếu đã gửi không đổi.`}
        confirmLabel="Về mặc định"
        onConfirm={reset}
      />
    </section>
  );
}
