import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { API, ApiError, api } from '@/lib/api';
import { useSession } from '@/lib/auth';

/** Mã các voucher đã lưu còn hạn (GET /me/vouchers/ids) */
export const savedVoucherIdsKey = ['saved-voucher-ids'] as const;
/** Danh sách kho voucher theo tab (GET /me/vouchers) */
export const myVouchersKey = ['my-vouchers'] as const;

/**
 * Kho voucher (VCH-05): biết voucher nào đã lưu và lưu thêm. Khách chưa đăng nhập bấm "Lưu" thì sang trang
 * đăng nhập rồi quay lại.
 */
export function useSavedVouchers() {
  const session = useSession();
  const userId = session.status === 'user' ? session.user.id : null;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [pending, setPending] = useState<string | null>(null);
  const ids = useQuery({
    queryKey: [...savedVoucherIdsKey, userId],
    queryFn: () => api<{ ids: string[] }>(`${API.market}/me/vouchers/ids`),
    enabled: !!userId,
    staleTime: 60_000,
  });
  const saved = new Set(ids.data?.ids ?? []);

  /** Lưu mã; `hint`: dòng phụ của thông báo (dùng ở đâu) */
  const save = async (v: { id: string; code: string }, hint?: string) => {
    if (session.status === 'loading') return;
    if (!userId) {
      const returnTo = location.pathname + location.search;
      navigate(`/dang-nhap?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }
    setPending(v.id);
    try {
      await api(`${API.market}/me/vouchers`, { method: 'POST', body: { code: v.code } });
      qc.setQueryData<{ ids: string[] }>([...savedVoucherIdsKey, userId], (old) => ({
        ids: [...new Set([...(old?.ids ?? []), v.id])],
      }));
      void qc.invalidateQueries({ queryKey: myVouchersKey });
      toast.success(`Đã lưu mã ${v.code} vào kho voucher`, { description: hint });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Chưa lưu được mã, bạn thử lại.');
    } finally {
      setPending(null);
    }
  };

  return { isSaved: (id: string) => saved.has(id), save, pending };
}
