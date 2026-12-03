import { IconMoodSad, IconRefresh } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { EmptyState, LoadError } from '@/components/console/empty-state';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { API, api } from '@/lib/api';
import type { AssistantStats } from '@/lib/assistant-types';
import { formatDateTime } from '@/lib/format';
import { AssistantSettingsCard } from './assistant-settings';

const CARD = 'rounded-2xl bg-card shadow-[0_1px_2px_rgba(15,26,61,0.04)]';

/** Bỏ mã ngắn [[P1]], [[D1]] khỏi câu trả lời khi đọc ở trang quản trị */
const plain = (text: string) =>
  text
    .replace(/\[\[[^\]]*\]\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className={`${CARD} px-4 py-3.5`}>
      <div className="text-xs text-ink/55">{label}</div>
      <div className="mt-1 text-2xl font-bold text-charcoal tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-ink/50">{hint}</div>}
    </div>
  );
}

/**
 * Quản trị › Trợ lý AI (AI-05, bộ quyền SYSTEM): tên và câu hỏi gợi ý của trợ lý (HC-01, HC-02); số câu hỏi,
 * tỉ lệ hữu ích, thời gian trả lời, các câu trả lời người dùng chê để chỉnh lời dặn. Bật / tắt và giới hạn lượt ở
 * trang Cấu hình chính sách.
 */
export function AssistantStatsPage() {
  const stats = useQuery({
    queryKey: ['admin', 'assistant', 'stats'],
    queryFn: () => api<AssistantStats>(`${API.market}/admin/assistant/stats`),
  });
  const s = stats.data;
  const rated = s ? s.last7Days.helpful + s.last7Days.notHelpful : 0;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        crumbs={[{ label: 'Hệ thống' }, { label: 'Trợ lý AI' }]}
        title="Trợ lý AI"
        description="Bật, tắt và giới hạn số câu hỏi ở trang Cấu hình chính sách."
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline" className="rounded-lg">
              <Link to="/quan-tri/cau-hinh">Cấu hình</Link>
            </Button>
            <Button
              variant="outline"
              className="rounded-lg"
              onClick={() => void stats.refetch()}
              disabled={stats.isFetching}
            >
              <IconRefresh /> Tải lại
            </Button>
          </div>
        }
      />

      <AssistantSettingsCard className="mb-5" />

      {stats.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : stats.isError ? (
        <LoadError message={stats.error.message} onRetry={() => void stats.refetch()} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile
              label="Câu hỏi hôm nay"
              value={s!.today.questions.toLocaleString('vi-VN')}
              hint={`${s!.today.users} người hỏi`}
            />
            <Tile
              label="Câu hỏi 7 ngày"
              value={s!.last7Days.questions.toLocaleString('vi-VN')}
              hint={`${s!.last7Days.users} người hỏi`}
            />
            <Tile
              label="Tỉ lệ hữu ích (7 ngày)"
              value={rated ? `${Math.round((s!.last7Days.helpful / rated) * 100)}%` : '—'}
              hint={`${s!.last7Days.helpful} hữu ích · ${s!.last7Days.notHelpful} không hữu ích`}
            />
            <Tile
              label="Thời gian trả lời trung bình"
              value={
                s!.last7Days.avgMs !== null ? `${(s!.last7Days.avgMs / 1000).toFixed(1)} giây` : '—'
              }
              hint={`${s!.last7Days.errors} lần lỗi / bận`}
            />
          </div>

          <section className={`${CARD} mt-5`}>
            <h2 className="border-b px-5 py-3.5 font-semibold text-charcoal">
              Câu trả lời bị chê gần đây
            </h2>
            {s!.recentNotHelpful.length === 0 ? (
              <EmptyState
                icon={IconMoodSad}
                title="Chưa có câu trả lời nào bị chê trong 7 ngày qua"
              />
            ) : (
              <ul className="divide-y">
                {s!.recentNotHelpful.map((r) => (
                  <li key={`${r.chatId}-${r.at}`} className="px-5 py-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink/50">
                      <span>{formatDateTime(r.at)}</span>
                      {r.model && <span className="font-mono">{r.model}</span>}
                    </div>
                    <p className="mt-1.5 font-medium text-charcoal">Hỏi: {r.question}</p>
                    <p className="mt-1 whitespace-pre-line break-words text-ink/75">
                      Đáp: {plain(r.answer)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
