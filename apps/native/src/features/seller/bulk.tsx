/**
 * Thao tác nhiều sản phẩm / nhiều đơn một lần (SHP-12), như products-bulk.tsx và orders-bulk.tsx của web: thanh
 * dưới màn hình khi có mục được chọn, hộp chọn nhóm, hộp tăng giảm giá, danh sách mục không đổi được.
 * Có cả xuất Excel đơn hàng. Máy chủ tự kiểm từng mục (chỉ sản phẩm / đơn của shop mình) và trả về mục bỏ qua kèm lý do.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Chip, Field, Ionicons, notify, Row, SelectField, Sheet, T } from '@/components/ui';
import { SELLER_ORDERS_KEY, SELLER_PRODUCTS_KEY } from '@/features/seller/queries';
import { API, ApiError, api } from '@/lib/api';
import type { BulkResult, SellerGroup } from '@/lib/catalog-types';
import { errorMessage } from '@/lib/query';
import { shareExcel } from '@/lib/download';
import type { ShopOrderStatus } from '@/lib/order-types';
import { addDays, fullDayLabel, parseDay, vnToday } from '@/lib/vn-time';
import { colors, space } from '@/theme';

/** Ô chọn ở đầu thẻ khi đang chọn nhiều */
export function SelectBox({
  checked,
  label,
  onPress,
}: {
  checked: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      hitSlop={8}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
    >
      <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={colors.primary} />
      <T>{label}</T>
    </Pressable>
  );
}

/** Thanh dưới màn hình: số đã chọn, các nút, Bỏ chọn */
function BulkBar({
  count,
  unit,
  busy,
  onClear,
  children,
}: {
  count: number;
  unit: string;
  busy: boolean;
  onClear: () => void;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <SafeAreaView
      edges={['bottom']}
      style={{
        backgroundColor: colors.card,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        paddingHorizontal: space.md,
        paddingTop: space.sm,
        paddingBottom: space.sm,
        gap: space.sm,
      }}
    >
      <Row between>
        <T bold>
          Đã chọn {count} {unit}
        </T>
        <Button
          small
          variant="ghost"
          icon="close"
          title="Bỏ chọn"
          disabled={busy}
          onPress={onClear}
        />
      </Row>
      <Row wrap gap={6}>
        {children}
      </Row>
    </SafeAreaView>
  );
}

/** Mục không đổi được kèm lý do */
function SkippedSheet({
  title,
  description,
  items,
  onClose,
}: {
  title: string;
  description: string;
  items: Array<{ id: string; name: string; reason: string }>;
  onClose: () => void;
}) {
  return (
    <Sheet
      visible={items.length > 0}
      onClose={onClose}
      title={title}
      footer={<Button title="Đóng" onPress={onClose} />}
    >
      <View style={{ gap: space.sm }}>
        <T muted>{description}</T>
        {items.map((s) => (
          <View
            key={s.id}
            style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }}
          >
            <T bold>{s.name}</T>
            <T variant="caption">{s.reason}</T>
          </View>
        ))}
      </View>
    </Sheet>
  );
}

type ProductAction = 'SHOW' | 'HIDE' | 'PIN' | 'UNPIN' | 'ADD_TO_GROUP' | 'PRICE';
const DONE: Record<ProductAction, string> = {
  SHOW: 'Đã bán lại',
  HIDE: 'Đã ẩn',
  PIN: 'Đã ghim',
  UNPIN: 'Đã bỏ ghim',
  ADD_TO_GROUP: 'Đã thêm vào nhóm',
  PRICE: 'Đã đổi giá',
};
const SIMPLE: Array<[ProductAction, string]> = [
  ['SHOW', 'Bán lại'],
  ['HIDE', 'Ẩn'],
  ['PIN', 'Ghim'],
  ['UNPIN', 'Bỏ ghim'],
];

/** Thanh thao tác nhiều sản phẩm */
export function ProductsBulkBar({ ids, onClear }: { ids: string[]; onClear: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<ProductAction | null>(null);
  const [dialog, setDialog] = useState<'ADD_TO_GROUP' | 'PRICE' | null>(null);
  const [skipped, setSkipped] = useState<BulkResult['skipped']>([]);

  const run = async (action: ProductAction, extra: object = {}): Promise<boolean> => {
    if (busy) return false;
    setBusy(action);
    try {
      const r = await api<BulkResult>(`${API.market}/shops/me/products/bulk`, {
        method: 'POST',
        body: { ids, action, ...extra },
      });
      if (r.updated > 0) notify(`${DONE[action]} ${r.updated} sản phẩm.`);
      setSkipped(r.skipped);
      onClear();
      return true;
    } catch (e) {
      notify(errorMessage(e));
      return false;
    } finally {
      await Promise.all([
        qc.invalidateQueries({ queryKey: SELLER_PRODUCTS_KEY }),
        qc.invalidateQueries({ queryKey: ['seller', 'groups'] }),
      ]);
      setBusy(null);
    }
  };

  return (
    <>
      <BulkBar count={ids.length} unit="sản phẩm" busy={!!busy} onClear={onClear}>
        {SIMPLE.map(([action, label]) => (
          <Button
            key={action}
            small
            variant="outline"
            title={label}
            loading={busy === action}
            disabled={!!busy}
            onPress={() => void run(action)}
          />
        ))}
        <Button
          small
          variant="outline"
          title="Thêm vào nhóm"
          disabled={!!busy}
          onPress={() => setDialog('ADD_TO_GROUP')}
        />
        <Button
          small
          variant="outline"
          title="Tăng giảm giá"
          disabled={!!busy}
          onPress={() => setDialog('PRICE')}
        />
      </BulkBar>
      {dialog === 'ADD_TO_GROUP' ? (
        <GroupPickSheet
          count={ids.length}
          busy={busy === 'ADD_TO_GROUP'}
          onClose={() => setDialog(null)}
          onPick={async (groupId) => {
            if (await run('ADD_TO_GROUP', { groupId })) setDialog(null);
          }}
        />
      ) : null}
      {dialog === 'PRICE' ? (
        <PriceSheet
          count={ids.length}
          busy={busy === 'PRICE'}
          onClose={() => setDialog(null)}
          onSubmit={async (percent) => {
            if (await run('PRICE', { percent })) setDialog(null);
          }}
        />
      ) : null}
      <SkippedSheet
        title={`${skipped.length} sản phẩm không đổi được`}
        description="Các sản phẩm còn lại đã đổi xong."
        items={skipped}
        onClose={() => setSkipped([])}
      />
    </>
  );
}

function GroupPickSheet({
  count,
  busy,
  onClose,
  onPick,
}: {
  count: number;
  busy: boolean;
  onClose: () => void;
  onPick: (groupId: string) => void;
}) {
  const [groupId, setGroupId] = useState<string | null>(null);
  const groups = useQuery({
    queryKey: ['seller', 'groups'],
    queryFn: () => api<SellerGroup[]>(`${API.market}/shops/me/groups`),
  });
  return (
    <Sheet
      visible
      onClose={() => !busy && onClose()}
      title={`Thêm ${count} sản phẩm vào nhóm`}
      footer={
        <Button
          title="Thêm"
          loading={busy}
          disabled={!groupId}
          onPress={() => groupId && onPick(groupId)}
        />
      }
    >
      <View style={{ gap: space.md }}>
        <SelectField
          label="Nhóm hàng"
          placeholder={groups.isPending ? 'Đang tải…' : 'Chọn nhóm'}
          disabled={groups.isPending}
          value={groupId}
          options={(groups.data ?? []).map((g) => ({
            value: g.id,
            label: `${g.name} (${g.products.length})`,
          }))}
          onChange={setGroupId}
        />
        <Button
          small
          variant="ghost"
          title="Quản lý nhóm hàng"
          disabled={busy}
          onPress={() => {
            onClose();
            router.push('/seller/shop-page');
          }}
        />
      </View>
    </Sheet>
  );
}

/** Mức tăng giảm tối đa, khớp DTO của marketplace-service */
const MAX_PERCENT = { DOWN: 90, UP: 500 } as const;

function PriceSheet({
  count,
  busy,
  onClose,
  onSubmit,
}: {
  count: number;
  busy: boolean;
  onClose: () => void;
  onSubmit: (percent: number) => void;
}) {
  const [direction, setDirection] = useState<'DOWN' | 'UP'>('DOWN');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const submit = () => {
    const n = Number(value);
    const max = MAX_PERCENT[direction];
    if (!/^\d+$/.test(value) || n < 1 || n > max) {
      return setError(`Nhập số nguyên từ 1 đến ${max}.`);
    }
    onSubmit(direction === 'DOWN' ? -n : n);
  };
  return (
    <Sheet
      visible
      onClose={() => !busy && onClose()}
      title={`Tăng giảm giá ${count} sản phẩm`}
      footer={<Button title="Đổi giá" loading={busy} onPress={submit} />}
    >
      <View style={{ gap: space.md }}>
        <T muted>
          Đổi giá mọi phân loại, làm tròn tới nghìn đồng. Giá gốc không còn lớn hơn giá bán thì bỏ.
        </T>
        <Row gap={6}>
          <Chip
            label="Giảm"
            active={direction === 'DOWN'}
            onPress={() => {
              setDirection('DOWN');
              setError('');
            }}
          />
          <Chip
            label="Tăng"
            active={direction === 'UP'}
            onPress={() => {
              setDirection('UP');
              setError('');
            }}
          />
        </Row>
        <Field
          label="Phần trăm"
          keyboardType="number-pad"
          maxLength={3}
          placeholder="10"
          value={value}
          onChangeText={(x) => {
            setValue(x.trim());
            setError('');
          }}
          error={error}
        />
      </View>
    </Sheet>
  );
}

interface BulkConfirmResult {
  confirmed: number;
  failed: Array<{ id: string; code: string; reason: string }>;
}

/** Xác nhận nhiều đơn một lần, ở tab Chờ xác nhận */
export function OrdersBulkBar({ ids, onClear }: { ids: string[]; onClear: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<BulkConfirmResult['failed']>([]);

  const confirmAll = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api<BulkConfirmResult>(`${API.market}/shops/me/orders/bulk-confirm`, {
        method: 'POST',
        body: { ids },
      });
      if (r.confirmed > 0) notify(`Đã xác nhận ${r.confirmed} đơn và tạo vận đơn.`);
      setFailed(r.failed);
      onClear();
    } catch (e) {
      notify(errorMessage(e));
    } finally {
      await qc.invalidateQueries({ queryKey: SELLER_ORDERS_KEY });
      setBusy(false);
    }
  };

  return (
    <>
      <BulkBar count={ids.length} unit="đơn" busy={busy} onClear={onClear}>
        <Button
          small
          flex
          title="Xác nhận và giao cho GHN"
          loading={busy}
          onPress={() => void confirmAll()}
        />
      </BulkBar>
      <SkippedSheet
        title={`${failed.length} đơn chưa xác nhận được`}
        description="Các đơn còn lại đã xác nhận xong."
        items={failed.map((f) => ({ id: f.id, name: f.code || 'Đơn đã chọn', reason: f.reason }))}
        onClose={() => setFailed([])}
      />
    </>
  );
}

const EXPORT_STATUSES: Array<{ value: ShopOrderStatus | ''; label: string }> = [
  { value: '', label: 'Mọi trạng thái' },
  { value: 'TO_CONFIRM', label: 'Chờ xác nhận' },
  { value: 'CONFIRMED', label: 'Chờ lấy hàng' },
  { value: 'SHIPPING', label: 'Đang giao' },
  { value: 'DELIVERED', label: 'Đã giao' },
  { value: 'COMPLETED', label: 'Hoàn tất' },
  { value: 'CANCELLED', label: 'Đã hủy' },
  { value: 'FAILED', label: 'Giao thất bại' },
];

/**
 * Xuất Excel đơn theo khoảng ngày và trạng thái, như ExportOrdersButton của web. App không có bộ chọn ngày nên
 * nhập ngày dạng DD/MM/YYYY; tải xong mở bảng chia sẻ để lưu hoặc gửi file.
 */
export function ExportOrdersSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [from, setFrom] = useState(() => fullDayLabel(addDays(vnToday(), -29)));
  const [to, setTo] = useState(() => fullDayLabel(vnToday()));
  const [status, setStatus] = useState<ShopOrderStatus | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (busy) return;
    const f = parseDay(from);
    const t = parseDay(to);
    if (!f || !t) return setError('Nhập ngày dạng DD/MM/YYYY.');
    if (f > t) return setError('Ngày đầu phải trước hoặc bằng ngày cuối.');
    setBusy(true);
    try {
      await shareExcel(
        `${API.market}/shops/me/orders/export`,
        { from: f, to: t, status: status || undefined },
        `don-hang-${f}-${t}.xlsx`,
        'Xuất Excel đơn hàng',
      );
      onClose();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status !== 0
          ? 'Chưa tải được. Khoảng ngày tối đa 366 ngày và 5.000 đơn.'
          : errorMessage(e),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={() => !busy && onClose()}
      title="Xuất Excel đơn hàng"
      footer={<Button title="Tải file" loading={busy} onPress={() => void submit()} />}
    >
      <View style={{ gap: space.md }}>
        <T muted>Mỗi sản phẩm trong đơn là một dòng.</T>
        <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field
              label="Đặt từ ngày"
              placeholder="DD/MM/YYYY"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
              value={from}
              onChangeText={(x) => {
                setFrom(x);
                setError('');
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Đến ngày"
              placeholder="DD/MM/YYYY"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
              value={to}
              onChangeText={(x) => {
                setTo(x);
                setError('');
              }}
            />
          </View>
        </Row>
        <SelectField
          label="Trạng thái"
          value={status}
          options={EXPORT_STATUSES}
          onChange={setStatus}
          error={error || undefined}
        />
      </View>
    </Sheet>
  );
}
