/**
 * Tài khoản › Kho voucher (VCH-05), như apps/web/src/pages/account/vouchers.tsx: voucher đã lưu chia 3 tab, ô nhập
 * mã để lưu, bỏ mã khỏi kho. Bước đặt hàng tự áp mã đã lưu giảm nhiều nhất.
 */
import { useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Badge,
  Button,
  confirm,
  EmptyState,
  ErrorState,
  Field,
  Loading,
  notify,
  notifyError,
  Row,
  T,
  Tabs,
} from '@/components/ui';
import { MY_VOUCHERS_KEY, SAVED_VOUCHER_IDS_KEY, TicketStub } from '@/features/shopping/vouchers';
import { discountText } from '@/features/vouchers/labels';
import { API, ApiError, api } from '@/lib/api';
import type { WalletPage, WalletTab, WalletVoucher } from '@/lib/catalog-types';
import { formatDate, formatMoney } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { colors, radius, space } from '@/theme';

const PAGE_SIZE = 12;
/** Khớp độ dài mã của VoucherDto ở marketplace-service */
const CODE_MAX = 20;
const TABS: Array<{ value: WalletTab; label: string }> = [
  { value: 'USABLE', label: 'Còn dùng được' },
  { value: 'USED', label: 'Đã dùng' },
  { value: 'EXPIRED', label: 'Hết hiệu lực' },
];
const EMPTY: Record<WalletTab, string> = {
  USABLE: 'Chưa có voucher dùng được',
  USED: 'Chưa dùng voucher nào',
  EXPIRED: 'Không có voucher hết hiệu lực',
};

export default function VouchersScreen() {
  return (
    <RequireAuth>
      <Stack.Screen options={{ title: 'Kho voucher' }} />
      <Wallet />
    </RequireAuth>
  );
}

function Wallet() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<WalletTab>('USABLE');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const list = usePagedList<WalletVoucher, WalletPage>(
    [...MY_VOUCHERS_KEY, tab],
    `${API.market}/me/vouchers`,
    { tab },
    { pageSize: PAGE_SIZE },
  );
  const counts = list.firstPage?.counts;

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: MY_VOUCHERS_KEY }),
      qc.invalidateQueries({ queryKey: SAVED_VOUCHER_IDS_KEY }),
    ]);

  const save = async () => {
    const value = code.trim().toUpperCase();
    if (!value || saving) return;
    setSaving(true);
    setError(null);
    try {
      const v = await api<WalletVoucher>(`${API.market}/me/vouchers`, {
        method: 'POST',
        body: { code: value },
      });
      setCode('');
      notify(`Đã lưu mã ${v.code}.`);
      await refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Chưa lưu được mã, bạn thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (v: WalletVoucher) => {
    if (!(await confirm(`Bỏ mã ${v.code} khỏi kho?`, undefined, 'Bỏ mã', true))) return;
    try {
      await api(`${API.market}/me/vouchers/${v.id}`, { method: 'DELETE' });
      notify(`Đã bỏ mã ${v.code} khỏi kho.`);
      await refresh();
    } catch (e) {
      notifyError(e);
    }
  };

  const header = (
    <View style={{ gap: space.sm, paddingBottom: space.sm }}>
      <Row>
        <Field
          style={{ flex: 1 }}
          value={code}
          onChangeText={(t) => {
            setCode(t.toUpperCase());
            setError(null);
          }}
          placeholder="Nhập mã voucher"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={CODE_MAX}
          returnKeyType="done"
          onSubmitEditing={() => void save()}
          error={error ?? undefined}
        />
        <Button
          title="Lưu mã"
          loading={saving}
          disabled={!code.trim()}
          onPress={() => void save()}
        />
      </Row>
      <Tabs
        value={tab}
        onChange={setTab}
        options={TABS.map((t) => ({ ...t, count: counts?.[t.value] }))}
      />
    </View>
  );

  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <FlatList
      data={list.items}
      keyExtractor={(v) => v.id}
      renderItem={({ item }) => (
        <WalletCard v={item} usable={tab === 'USABLE'} onRemove={() => void remove(item)} />
      )}
      ListHeaderComponent={header}
      contentContainerStyle={{ padding: space.md, gap: space.sm }}
      keyboardShouldPersistTaps="handled"
      onEndReached={list.loadMore}
      onEndReachedThreshold={0.5}
      refreshing={list.isRefetching && !list.isFetchingNextPage}
      onRefresh={() => void list.refetch()}
      ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
      ListEmptyComponent={
        list.isPending ? (
          <Loading full={false} />
        ) : (
          <EmptyState
            icon="ticket-outline"
            title={EMPTY[tab]}
            description={
              tab === 'USABLE'
                ? 'Bấm "Lưu" ở mã giảm giá trên trang shop, trang sản phẩm hoặc nhập mã ở trên.'
                : undefined
            }
          />
        )
      }
    />
  );
}

function WalletCard({
  v,
  usable,
  onRemove,
}: {
  v: WalletVoucher;
  usable: boolean;
  onRemove: () => void;
}) {
  const upcoming = usable && new Date(v.startAt).getTime() > Date.now();
  const left = v.quantity - v.usedCount;
  return (
    <View
      style={{
        flexDirection: 'row',
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: usable ? colors.primary : colors.border,
        borderRadius: radius.md,
        backgroundColor: colors.card,
      }}
    >
      <TicketStub voucher={v} dim={!usable} />
      <View style={{ flex: 1, padding: space.sm, gap: 4 }}>
        <Row between>
          <T variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
            {v.shop ? v.shop.name : 'Voucher của sàn'}
          </T>
          {upcoming ? <Badge label="Sắp diễn ra" tone="info" /> : null}
        </Row>
        <T bold numberOfLines={2} style={{ color: colors.heading }}>
          {discountText(v)}
        </T>
        <T variant="caption">
          Đơn từ {formatMoney(v.minOrder)} ·{' '}
          {upcoming ? `Từ ${formatDate(v.startAt)}` : `HSD ${formatDate(v.endAt)}`}
          {usable && left > 0 && left <= 20 ? ` · Còn ${left} lượt` : ''}
        </T>
        <Row between>
          <T variant="caption" bold>
            {v.code}
          </T>
          {usable ? (
            <Button title="Bỏ" variant="ghost" small onPress={onRemove} />
          ) : (
            <T variant="caption">{v.usedByMe > 0 ? `Đã dùng ${v.usedByMe} lần` : ''}</T>
          )}
        </Row>
      </View>
    </View>
  );
}
