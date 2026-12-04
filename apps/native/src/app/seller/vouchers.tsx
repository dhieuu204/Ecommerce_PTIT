import { Stack } from 'expo-router';
import { useState } from 'react';
import { PagedList } from '@/components/paged-list';
import { Button, IconButton, T, Tabs } from '@/components/ui';
import { SELLER_VOUCHERS_KEY } from '@/features/seller/queries';
import { VOUCHER_TABS, type VoucherTab } from '@/features/vouchers/labels';
import {
  useVoucherActions,
  useVoucherCounts,
  VoucherFormSheet,
  VoucherTicket,
} from '@/features/vouchers/voucher-form';
import { API } from '@/lib/api';
import type { Voucher } from '@/lib/catalog-types';
import { usePagedList } from '@/lib/paging';
import { colors } from '@/theme';

const PATH = `${API.market}/shops/me/vouchers`;

/** Kênh người bán › Voucher của shop (VCH-01): shop chịu phần tiền giảm */
export default function SellerVouchersScreen() {
  const [tab, setTab] = useState<VoucherTab>('RUNNING');
  const [form, setForm] = useState<{ open: boolean; voucher: Voucher | null }>({
    open: false,
    voucher: null,
  });

  const list = usePagedList<Voucher>([...SELLER_VOUCHERS_KEY, 'list'], PATH, {
    state: tab === 'ALL' ? undefined : tab,
  });
  const counts = useVoucherCounts(SELLER_VOUCHERS_KEY, PATH);
  const run = useVoucherActions(SELLER_VOUCHERS_KEY, PATH);
  const label = VOUCHER_TABS.find((t) => t.value === tab)!.label.toLowerCase();
  const create = () => setForm({ open: true, voucher: null });

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Voucher của shop',
          headerRight: () => <IconButton name="add" color={colors.onPrimary} onPress={create} />,
        }}
      />
      <PagedList
        list={list}
        keyOf={(v) => v.id}
        onRefresh={() => void counts.refetch()}
        header={
          <Tabs
            value={tab}
            onChange={setTab}
            options={VOUCHER_TABS.map((t) => ({ ...t, count: counts.data?.[t.value] }))}
          />
        }
        listHeader={
          <T variant="caption">
            Mã giảm giá riêng của shop, shop chịu phần tiền giảm. Voucher đang diễn ra và còn lượt
            đã hiện trên trang shop và trang sản phẩm của bạn.
          </T>
        }
        emptyIcon="pricetags-outline"
        emptyTitle={tab === 'ALL' ? 'Chưa có voucher nào' : `Không có voucher ${label}`}
        emptyText={
          tab === 'ENDED'
            ? 'Voucher hết hạn hoặc được kết thúc sớm sẽ hiện ở đây.'
            : 'Tạo voucher giảm số tiền hoặc giảm theo % (có mức giảm tối đa).'
        }
        emptyAction={
          tab !== 'ENDED' ? <Button title="Tạo voucher" icon="add" onPress={create} /> : undefined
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
        queryKey={SELLER_VOUCHERS_KEY}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
        onSaved={(saved) => {
          if (!form.voucher && tab !== 'ALL' && saved.state !== tab) setTab(saved.state);
        }}
      />
    </>
  );
}
