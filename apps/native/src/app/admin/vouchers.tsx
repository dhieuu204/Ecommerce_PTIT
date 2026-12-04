import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import { Button, T, Tabs } from '@/components/ui';
import { AdminList } from '@/features/admin/parts';
import { VOUCHER_TABS, type VoucherTab } from '@/features/vouchers/labels';
import {
  useVoucherActions,
  useVoucherCounts,
  VoucherFormSheet,
  VoucherTicket,
} from '@/features/vouchers/voucher-form';
import { API } from '@/lib/api';
import type { Voucher } from '@/lib/catalog-types';
import { colors, space } from '@/theme';

const PATH = `${API.market}/admin/vouchers`;
const KEY = ['admin', 'vouchers'] as const;

/**
 * Quản trị › Voucher sàn (VCH-01, FINANCE): sàn chịu phần tiền giảm, dùng cho đơn của mọi shop;
 * tab theo trạng thái, tạo/sửa, kết thúc, xóa. Mọi thay đổi đều ghi nhật ký.
 */
export default function AdminVouchersScreen() {
  const [tab, setTab] = useState<VoucherTab>('RUNNING');
  const [form, setForm] = useState<{ open: boolean; voucher: Voucher | null }>({
    open: false,
    voucher: null,
  });
  const counts = useVoucherCounts(KEY, PATH);
  const run = useVoucherActions(KEY, PATH);

  return (
    <RequirePermission any={['FINANCE']}>
      <Stack.Screen options={{ title: 'Voucher sàn' }} />
      <AdminList<Voucher>
        queryKey={KEY}
        path={PATH}
        query={{ state: tab === 'ALL' ? undefined : tab }}
        pageSize={10}
        keyOf={(v) => v.id}
        emptyIcon="pricetags-outline"
        emptyTitle={
          tab === 'ALL'
            ? 'Chưa có voucher nào'
            : `Không có voucher ${VOUCHER_TABS.find((t) => t.value === tab)!.label.toLowerCase()}`
        }
        emptyText={
          tab === 'ENDED'
            ? 'Voucher hết hạn hoặc được kết thúc sớm sẽ hiện ở đây.'
            : 'Tạo voucher giảm số tiền hoặc giảm theo % (có mức giảm tối đa).'
        }
        header={
          <>
            <View style={{ backgroundColor: colors.card, padding: space.md, gap: space.sm }}>
              <T variant="caption">
                Mã giảm giá dùng cho đơn của mọi shop. Voucher sàn do sàn chịu chi phí. Mọi thay đổi
                đều ghi nhật ký.
              </T>
              <Button
                title="Tạo voucher"
                icon="add"
                small
                onPress={() => setForm({ open: true, voucher: null })}
              />
            </View>
            <Tabs
              value={tab}
              onChange={setTab}
              options={VOUCHER_TABS.map((t) => ({ ...t, count: counts.data?.[t.value] }))}
            />
          </>
        }
        renderItem={(v) => (
          <VoucherTicket
            v={v}
            onEdit={() => setForm({ open: true, voucher: v })}
            onEnd={() => void run('end', v)}
            onDelete={() => void run('delete', v)}
          />
        )}
      />
      <VoucherFormSheet
        open={form.open}
        voucher={form.voucher}
        path={PATH}
        queryKey={KEY}
        platform
        onClose={() => setForm((f) => ({ ...f, open: false }))}
        onSaved={(saved) => {
          // Vừa tạo: chuyển sang tab của voucher đó để thấy ngay
          if (!form.voucher && tab !== 'ALL' && saved.state !== tab) setTab(saved.state);
        }}
      />
    </RequirePermission>
  );
}
