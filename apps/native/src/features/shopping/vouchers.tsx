/**
 * Kho voucher (VCH-05) dùng chung: biết voucher nào đã lưu, lưu thêm (POST /me/vouchers) và vé voucher có nút
 * "Lưu", như useSavedVouchers và VoucherTicket của web. Chưa đăng nhập bấm "Lưu" thì sang trang đăng nhập.
 */
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Button, notify, notifyError, Row, SectionTitle, T } from '@/components/ui';
import { discountShort, discountText } from '@/features/vouchers/labels';
import { API, api } from '@/lib/api';
import type { Voucher } from '@/lib/catalog-types';
import { formatDate, formatMoney } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { useProductRow } from './catalog';
import { useRequireLogin } from './engagement';

/** Mã các voucher đã lưu còn hạn (GET /me/vouchers/ids) */
export const SAVED_VOUCHER_IDS_KEY = ['shopping', 'saved-voucher-ids'] as const;
/** Danh sách kho voucher theo tab (GET /me/vouchers) */
export const MY_VOUCHERS_KEY = ['account', 'vouchers'] as const;

export function useSavedVouchers() {
  const { userId, check } = useRequireLogin();
  const qc = useQueryClient();
  const [pending, setPending] = useState<string | null>(null);
  const ids = useQuery({
    queryKey: [...SAVED_VOUCHER_IDS_KEY, userId],
    queryFn: () => api<{ ids: string[] }>(`${API.market}/me/vouchers/ids`),
    enabled: !!userId,
    staleTime: 60_000,
  });
  const saved = new Set(ids.data?.ids ?? []);

  /** Lưu mã; `hint`: câu nói thêm mã dùng ở đâu */
  const save = async (v: { id: string; code: string }, hint?: string) => {
    if (!check() || pending) return;
    setPending(v.id);
    try {
      await api(`${API.market}/me/vouchers`, { method: 'POST', body: { code: v.code } });
      qc.setQueryData<{ ids: string[] }>([...SAVED_VOUCHER_IDS_KEY, userId], (old) => ({
        ids: [...new Set([...(old?.ids ?? []), v.id])],
      }));
      void qc.invalidateQueries({ queryKey: MY_VOUCHERS_KEY });
      notify(`Đã lưu mã ${v.code} vào kho voucher.${hint ? ` ${hint}` : ''}`);
    } catch (e) {
      notifyError(e);
    } finally {
      setPending(null);
    }
  };

  return { isSaved: (id: string) => saved.has(id), save, pending };
}

/** Cuống vé: mức giảm chữ to trên nền cam (mờ đi khi `dim`) */
export function TicketStub({ voucher, dim }: { voucher: Voucher; dim?: boolean }) {
  return (
    <View
      style={{
        width: 76,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 4,
        backgroundColor: dim ? colors.faint : colors.primary,
      }}
    >
      <T variant="caption" color={colors.onPrimary}>
        Giảm
      </T>
      <T bold color={colors.onPrimary} style={{ fontSize: 18 }}>
        {discountShort(voucher)}
      </T>
    </View>
  );
}

/** Vé voucher: cuống ghi mức giảm, thân ghi điều kiện, hạn dùng và nút "Lưu" vào kho voucher */
export function VoucherTicket({ voucher, width }: { voucher: Voucher; width?: number }) {
  const wallet = useSavedVouchers();
  const saved = wallet.isSaved(voucher.id);
  const left = voucher.quantity - voucher.usedCount;
  return (
    <View
      style={{
        width,
        flexDirection: 'row',
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: colors.primary,
        borderRadius: radius.md,
        backgroundColor: colors.card,
      }}
    >
      <TicketStub voucher={voucher} />
      <View style={{ flex: 1, padding: space.sm, gap: 4 }}>
        <T bold numberOfLines={2} style={{ color: colors.heading }}>
          {discountText(voucher)}
        </T>
        <T variant="caption">
          Đơn từ {formatMoney(voucher.minOrder)} · HSD {formatDate(voucher.endAt)}
          {left > 0 && left <= 20 ? ` · Còn ${left} lượt` : ''}
        </T>
        <Row between>
          <T variant="caption" bold numberOfLines={1} style={{ flexShrink: 1 }}>
            {voucher.code}
          </T>
          <Button
            small
            title={saved ? 'Đã lưu' : 'Lưu'}
            variant={saved ? 'secondary' : 'primary'}
            disabled={saved}
            loading={wallet.pending === voucher.id}
            onPress={() => void wallet.save(voucher, 'Tự áp khi thanh toán đơn đủ điều kiện.')}
          />
        </Row>
      </View>
    </View>
  );
}

/** Voucher đang chạy của shop (GET /shops/{id}/vouchers), cuộn ngang; không có thì ẩn */
export function ShopVouchers({ shopId }: { shopId: string }) {
  const q = useQuery({
    queryKey: ['shopping', 'shop-vouchers', shopId],
    queryFn: () => api<Voucher[]>(`${API.market}/shops/${shopId}/vouchers`),
  });
  const items = q.data ?? [];
  if (items.length === 0) return null;
  return (
    <View style={{ gap: 6 }}>
      <T variant="subtitle">Mã giảm giá của shop</T>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.sm }}
      >
        {items.map((v) => (
          <VoucherTicket key={v.id} voucher={v} width={280} />
        ))}
      </ScrollView>
    </View>
  );
}

/** Voucher sàn đang chạy (GET /vouchers/platform) */
export const PLATFORM_VOUCHERS_KEY = ['shopping', 'platform-vouchers'] as const;
/** Khối "Mã giảm giá" trang chủ: tối đa bao nhiêu vé, bao nhiêu vé dành cho voucher sàn */
const STRIP_SIZE = 4;
const PLATFORM_SLOTS = 2;

/**
 * Khối "Mã giảm giá" trang chủ (ADM-04), như VoucherStrip của web: tối đa 2 voucher sàn đứng trước (có mã miễn
 * phí vận chuyển thì dành một vé cho mã giảm nhiều nhất), còn lại là voucher shop sắp hết hạn nhất của các shop
 * bán chạy. Không có vé nào thì ẩn.
 */
export function HomeVoucherStrip({ title }: { title: string | null }) {
  const platform = useQuery({
    queryKey: PLATFORM_VOUCHERS_KEY,
    queryFn: () => api<Voucher[]>(`${API.market}/vouchers/platform`),
    staleTime: 60_000,
  });
  const products = useProductRow({ sort: 'best_selling' }, 40);
  const shopIds = [...new Set((products.data?.items ?? []).map((p) => p.shop.id))].slice(0, 4);
  const lists = useQueries({
    queries: shopIds.map((id) => ({
      queryKey: ['shopping', 'shop-vouchers', id],
      queryFn: () => api<Voucher[]>(`${API.market}/shops/${id}/vouchers`),
      staleTime: 60_000,
    })),
  });
  const all = platform.data ?? [];
  const ship = all
    .filter((v) => v.discountType === 'SHIPPING')
    .sort((a, b) => b.value - a.value)
    .slice(0, 1);
  const platformPicks = [
    ...all.filter((v) => v.discountType !== 'SHIPPING').slice(0, PLATFORM_SLOTS - ship.length),
    ...ship,
  ];
  const shopPicks = lists
    .flatMap((l) => l.data ?? [])
    .sort((a, b) => a.endAt.localeCompare(b.endAt))
    .slice(0, STRIP_SIZE - platformPicks.length);
  const vouchers = [...platformPicks, ...shopPicks];
  if (vouchers.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle title={title ?? 'Mã giảm giá'} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.sm }}
      >
        {vouchers.map((v) => (
          <VoucherTicket key={v.id} voucher={v} width={280} />
        ))}
      </ScrollView>
    </View>
  );
}
