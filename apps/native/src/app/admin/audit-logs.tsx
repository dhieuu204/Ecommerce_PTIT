import { useInfiniteQuery } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  Ionicons,
  Loading,
  Row,
  SelectField,
  T,
  type Tone,
} from '@/components/ui';
import { PERMISSION_LABELS } from '@/features/admin/labels';
import type { AuditLogRow } from '@/lib/admin-types';
import { API, api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { Page, Permission } from '@/lib/types';
import { colors, radius } from '@/theme';

/** Mỗi service tự lưu nhật ký của mình; màn hình gọi cả 4 rồi gộp theo thời gian */
const SOURCES = [
  { key: 'user', label: 'Người dùng', prefix: API.user, tone: 'primary' },
  { key: 'market', label: 'Sàn', prefix: API.market, tone: 'warning' },
  { key: 'approval', label: 'Duyệt', prefix: API.approval, tone: 'info' },
  { key: 'payment', label: 'Thanh toán', prefix: API.payment, tone: 'success' },
] as const satisfies ReadonlyArray<{ key: string; label: string; prefix: string; tone: Tone }>;
type SourceKey = (typeof SOURCES)[number]['key'];
type Cursor = Record<SourceKey, number | null>;
type LogRow = AuditLogRow & { source: SourceKey };

/** Số dòng lấy mỗi service mỗi lần tải thêm */
const CHUNK = 30;

/** Tên hành động tiếng Việt; hành động mới chưa có ở đây thì hiện mã gốc */
const AUDIT_ACTIONS: Record<string, string> = {
  REPLAY_FAILED_EVENTS: 'Gửi lại tin lỗi (hàng đợi)',
  SET_PERMISSIONS: 'Cấp / đổi bộ quyền',
  LOCK_USER: 'Khóa tài khoản',
  UNLOCK_USER: 'Mở khóa tài khoản',
  APPROVE_SHOP: 'Duyệt hồ sơ shop',
  REJECT_SHOP: 'Từ chối hồ sơ shop',
  UPDATE_SHOP: 'Sửa thông tin shop',
  GRANT_OFFICIAL: 'Gắn nhãn Chính hãng',
  REVOKE_OFFICIAL: 'Gỡ nhãn Chính hãng',
  CANCEL_ORDER: 'Hủy đơn hàng',
  APPROVE_ORDER: 'Duyệt đơn lớn',
  REJECT_ORDER: 'Từ chối đơn lớn',
  MANUAL_REFUND: 'Hoàn tiền tay',
  UPDATE_SETTING: 'Sửa cấu hình chính sách',
  CONFIRM_INCIDENT: 'Xác nhận sự cố vận chuyển',
  IMPORT_COD_RECONCILIATION: 'Nhập file đối soát COD',
  RESOLVE_COD_ITEM: 'Xử lý dòng lệch đối soát COD',
  RESOLVE_VNPAY_RECONCILE: 'Xử lý khoản lệch VNPay',
  PAY_WITHDRAWAL: 'Ghi đã chi tiền rút',
  FAIL_WITHDRAWAL: 'Ghi chuyển khoản rút lỗi',
  APPROVE_WITHDRAWAL: 'Duyệt yêu cầu rút tiền',
  REJECT_WITHDRAWAL: 'Từ chối yêu cầu rút tiền',
  SUSPEND_SHOP: 'Đình chỉ shop',
  RESTORE_SHOP: 'Khôi phục shop',
  APPROVE_AFFILIATE: 'Duyệt cộng tác viên',
  REJECT_AFFILIATE: 'Từ chối cộng tác viên',
  SUSPEND_AFFILIATE: 'Khóa cộng tác viên',
  RESTORE_AFFILIATE: 'Mở khóa cộng tác viên',
  DISMISS_REPORT: 'Bỏ qua báo cáo vi phạm',
  RESOLVE_REPORT: 'Xử lý báo cáo vi phạm',
  REMOVE_PRODUCT: 'Gỡ sản phẩm',
  RESTORE_PRODUCT: 'Khôi phục sản phẩm',
  REMOVE_REVIEW: 'Gỡ đánh giá',
  RESTORE_REVIEW: 'Khôi phục đánh giá',
  REMOVE_FLASH_ITEM: 'Gỡ hàng khỏi Flash Sale',
  RESTORE_FLASH_ITEM: 'Trả hàng về Flash Sale',
  UPDATE_FLASH_HOURS: 'Đổi khung giờ Flash Sale',
  UPDATE_REASONS: 'Sửa danh sách lý do',
  RESET_REASONS: 'Đưa danh sách lý do về mặc định',
  SEND_ANNOUNCEMENT: 'Gửi thông báo nhóm',
  RECALL_ANNOUNCEMENT: 'Thu hồi thông báo nhóm',
  DECIDE_DISPUTE: 'Phân xử tranh chấp',
  CREATE_ADJUSTMENT: 'Lập điều chỉnh ví',
  APPROVE_ADJUSTMENT: 'Duyệt điều chỉnh ví',
  REJECT_ADJUSTMENT: 'Từ chối điều chỉnh ví',
  CREATE_CATEGORY: 'Thêm danh mục',
  UPDATE_CATEGORY: 'Sửa danh mục',
  DELETE_CATEGORY: 'Xóa danh mục',
  CREATE_BRAND: 'Thêm thương hiệu',
  UPDATE_BRAND: 'Sửa thương hiệu',
  DELETE_BRAND: 'Xóa thương hiệu',
  APPROVE_BRAND: 'Duyệt thương hiệu',
  REJECT_BRAND: 'Từ chối thương hiệu',
  CREATE_BANNER: 'Thêm banner',
  UPDATE_BANNER: 'Sửa banner',
  DELETE_BANNER: 'Xóa banner',
  CUSTOMIZE_HOME: 'Tùy chỉnh trang chủ',
  RESET_HOME: 'Đưa trang chủ về mặc định',
  CREATE_SECTION: 'Thêm khối trang chủ',
  UPDATE_SECTION: 'Sửa khối trang chủ',
  DELETE_SECTION: 'Xóa khối trang chủ',
  REORDER_SECTIONS: 'Xếp lại trang chủ',
  CREATE_PAGE: 'Thêm trang nội dung',
  UPDATE_PAGE: 'Sửa trang nội dung',
  DELETE_PAGE: 'Xóa trang nội dung',
  UPDATE_SITE: 'Sửa thông tin sàn',
  RESET_SITE: 'Đưa thông tin sàn về mặc định',
  CREATE_VOUCHER: 'Tạo voucher sàn',
  UPDATE_VOUCHER: 'Sửa voucher sàn',
  END_VOUCHER: 'Kết thúc voucher sàn',
  DELETE_VOUCHER: 'Xóa voucher sàn',
  CONFIRM_RETURN_LOST: 'Xác nhận thất lạc hàng trả',
  RESOLVE_RETURN_SHIPMENT_FAILED: 'Xử lý vận đơn trả lỗi',
};

const TARGET_TYPES: Record<string, string> = {
  USER: 'Người dùng',
  SHOP: 'Shop',
  SHOP_ORDER: 'Đơn con',
  ORDER: 'Đơn hàng',
  REFUND: 'Khoản hoàn',
  SETTING: 'Cấu hình',
  PAYMENT: 'Giao dịch thanh toán',
  COD_RECONCILIATION: 'File đối soát COD',
  COD_RECONCILIATION_ITEM: 'Dòng đối soát COD',
  WITHDRAWAL: 'Yêu cầu rút tiền',
  AFFILIATE: 'Cộng tác viên',
  REPORT: 'Báo cáo vi phạm',
  PRODUCT: 'Sản phẩm',
  RETURN: 'Yêu cầu trả hàng',
  CATEGORY: 'Danh mục',
  VOUCHER: 'Voucher',
  BRAND: 'Thương hiệu',
  BANNER: 'Banner trang chủ',
  PAGE_SECTION: 'Khối trang chủ',
  PAGE: 'Trang nội dung',
  SITE: 'Thông tin sàn',
  REVIEW: 'Đánh giá',
  FLASH_SALE: 'Flash Sale',
  REASONS: 'Danh sách lý do',
  ANNOUNCEMENT: 'Thông báo gửi nhóm',
  QUEUE: 'Hàng đợi tin',
};

const FIELD_LABELS: Record<string, string> = {
  permissions: 'Bộ quyền',
  status: 'Trạng thái',
  lockReason: 'Lý do khóa',
  version: 'Phiên bản',
  description: 'Mô tả',
  logoUrl: 'Logo',
  phone: 'Số điện thoại',
  pickupAddress: 'Địa chỉ lấy hàng',
  codEnabled: 'Nhận COD',
  resolution: 'Cách xử lý',
  reconcileStatus: 'Trạng thái đối soát',
  pickupStreet: 'Số nhà, đường',
  pickupProvinceId: 'Mã tỉnh',
  pickupDistrictId: 'Mã quận/huyện',
  pickupWardCode: 'Mã phường/xã',
};

const STATUS_WORDS: Record<string, string> = {
  ACTIVE: 'Hoạt động',
  LOCKED: 'Bị khóa',
  UNVERIFIED: 'Chưa xác minh',
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
};

function show(key: string, v: unknown): string {
  if (v === undefined || v === null || v === '') return '—';
  if (key === 'permissions' && Array.isArray(v)) {
    return v.length
      ? v.map((p) => PERMISSION_LABELS[p as Permission] ?? p).join(', ')
      : '(không có)';
  }
  if (key === 'status' && typeof v === 'string') return STATUS_WORDS[v] ?? v;
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

const asObject = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
/** Ngày (YYYY-MM-DD, giờ Việt Nam) → thời điểm ISO đầu / cuối ngày */
const dayStart = (d: string) =>
  isDay(d) ? new Date(`${d}T00:00:00+07:00`).toISOString() : undefined;
const dayEnd = (d: string) =>
  isDay(d) ? new Date(`${d}T23:59:59.999+07:00`).toISOString() : undefined;

/**
 * Quản trị › Nhật ký thao tác (ADM-02, SYSTEM). Gộp nhật ký của các service theo thời gian, mới nhất trước.
 * Một service không trả lời thì vẫn hiện phần còn lại kèm cảnh báo.
 */
export default function AuditLogsScreen() {
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [action, setAction] = useState('');
  const [actor, setActor] = useState<{ id: string; name: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const from = isDay(fromText) ? fromText : '';
  const to = isDay(toText) ? toText : '';
  const rangeError =
    (fromText && !from) || (toText && !to)
      ? 'Nhập ngày dạng YYYY-MM-DD.'
      : from && to && from > to
        ? 'Ngày bắt đầu phải trước ngày kết thúc.'
        : null;

  const query = useInfiniteQuery({
    queryKey: ['admin', 'audit-logs', { from, to, action, actorId: actor?.id }],
    enabled: !rangeError,
    initialPageParam: { user: 1, market: 1, approval: 1, payment: 1 } as Cursor,
    queryFn: async ({ pageParam }) => {
      const next = { ...pageParam };
      const failed: Partial<Record<SourceKey, string>> = {};
      const results = await Promise.all(
        SOURCES.map(async (s) => {
          const page = pageParam[s.key];
          if (page === null) return [] as LogRow[];
          try {
            const res = await api<Page<AuditLogRow>>(`${s.prefix}/admin/audit-logs`, {
              query: {
                from: dayStart(from),
                to: dayEnd(to),
                action: action || undefined,
                actorId: actor?.id,
                page,
                pageSize: CHUNK,
              },
            });
            next[s.key] = page * CHUNK < res.total && res.items.length > 0 ? page + 1 : null;
            return res.items.map((r) => ({ ...r, source: s.key }));
          } catch (e) {
            next[s.key] = null;
            failed[s.key] = e instanceof Error ? e.message : 'Lỗi không rõ';
            return [] as LogRow[];
          }
        }),
      );
      return { items: results.flat(), next, failed };
    },
    getNextPageParam: (last) =>
      Object.values(last.next).some((v) => v !== null) ? last.next : undefined,
  });

  const merged = useMemo(() => {
    const pages = query.data?.pages ?? [];
    const all = pages.flatMap((p) => p.items);
    all.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
    const failed: Partial<Record<SourceKey, string>> = {};
    pages.forEach((p) => Object.assign(failed, p.failed));
    // Chỉ hiện tới mốc mà mọi service còn dữ liệu đều đã tải qua, để thứ tự thời gian luôn đúng
    const last = pages[pages.length - 1];
    let frontier = '';
    if (last) {
      for (const s of SOURCES) {
        if (last.next[s.key] === null) continue;
        const own = all.filter((r) => r.source === s.key);
        const oldest = own[own.length - 1]?.createdAt ?? '';
        if (oldest > frontier) frontier = oldest;
      }
    }
    const visible = frontier ? all.filter((r) => r.createdAt >= frontier) : all;
    return { visible, failed };
  }, [query.data]);

  const failedSources = SOURCES.filter((s) => merged.failed[s.key]);
  const allFailed = failedSources.length === SOURCES.length;
  const filtered = !!(from || to || action || actor);

  const header = (
    <View style={{ backgroundColor: colors.card, padding: 12, gap: 8 }}>
      <T variant="caption">
        Ai đã làm gì, lúc nào, với đối tượng nào và vì sao. Gộp từ nhật ký của các service, mới nhất
        trước. Bấm một dòng để xem dữ liệu trước và sau; bấm tên người làm để lọc theo người đó.
      </T>
      <Row>
        <View style={{ flex: 1 }}>
          <Field
            label="Từ ngày"
            value={fromText}
            onChangeText={setFromText}
            placeholder="YYYY-MM-DD"
            maxLength={10}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Đến ngày"
            value={toText}
            onChangeText={setToText}
            placeholder="YYYY-MM-DD"
            maxLength={10}
          />
        </View>
      </Row>
      <SelectField
        label="Hành động"
        value={action}
        options={[
          { value: '', label: 'Tất cả hành động' },
          ...Object.entries(AUDIT_ACTIONS).map(([code, label]) => ({ value: code, label })),
        ]}
        onChange={setAction}
      />
      <Row wrap gap={6}>
        {actor ? (
          <Chip label={`Người làm: ${actor.name} ✕`} active onPress={() => setActor(null)} />
        ) : null}
        {filtered ? (
          <Button
            title="Bỏ lọc"
            icon="refresh"
            variant="ghost"
            small
            onPress={() => {
              setFromText('');
              setToText('');
              setAction('');
              setActor(null);
            }}
          />
        ) : null}
      </Row>
      {rangeError ? (
        <T variant="caption" color={colors.danger}>
          {rangeError}
        </T>
      ) : null}
      {failedSources.length > 0 && !allFailed ? (
        <T variant="caption" color={colors.warning}>
          Chưa tải được nhật ký của {failedSources.map((s) => s.label).join(', ')}. Danh sách dưới
          đây chỉ gồm các phần còn lại.
        </T>
      ) : null}
    </View>
  );

  return (
    <RequirePermission any={['SYSTEM']}>
      <Stack.Screen options={{ title: 'Nhật ký thao tác' }} />
      <FlatList
        data={rangeError || query.isPending || query.isError || allFailed ? [] : merged.visible}
        keyExtractor={(r) => `${r.source}-${r.id}`}
        ListHeaderComponent={header}
        contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
        onEndReached={() =>
          query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()
        }
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          rangeError ? undefined : query.isPending ? (
            <Loading full={false} />
          ) : query.isError || allFailed ? (
            <ErrorState
              error={
                query.error ??
                new Error(
                  merged.failed.user ??
                    'Không service nào trả lời. Bạn kiểm tra các service đã chạy chưa.',
                )
              }
              onRetry={() => void query.refetch()}
            />
          ) : (
            <EmptyState
              icon="time-outline"
              title={filtered ? 'Không có thao tác khớp bộ lọc' : 'Chưa có thao tác nào'}
              description={
                filtered
                  ? 'Thử nới khoảng ngày hoặc bỏ bớt bộ lọc.'
                  : 'Duyệt shop, cấp quyền, khóa tài khoản… sẽ được ghi lại ở đây.'
              }
            />
          )
        }
        ListFooterComponent={
          merged.visible.length > 0 ? (
            <View style={{ padding: 12 }}>
              {query.hasNextPage ? (
                <Button
                  title="Xem thêm"
                  variant="outline"
                  loading={query.isFetchingNextPage}
                  onPress={() => void query.fetchNextPage()}
                />
              ) : (
                <T variant="caption" center>
                  Đã hiện hết.
                </T>
              )}
            </View>
          ) : undefined
        }
        renderItem={({ item: r }) => {
          const key = `${r.source}-${r.id}`;
          const expanded = open === key;
          const source = SOURCES.find((s) => s.key === r.source)!;
          const version = asObject(r.after).version;
          const danger = r.action.startsWith('REJECT') || r.action === 'LOCK_USER';
          return (
            <Card
              onPress={() => setOpen(expanded ? null : key)}
              style={{ marginHorizontal: 12, gap: 4 }}
            >
              <Row between>
                <T bold color={danger ? colors.danger : undefined} style={{ flex: 1 }}>
                  {AUDIT_ACTIONS[r.action] ?? r.action}
                </T>
                <Badge label={source.label} tone={source.tone} />
                <Ionicons
                  name={expanded ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={colors.muted}
                />
              </Row>
              <Row wrap gap={4}>
                <T variant="caption">{formatDateTime(r.createdAt)} ·</T>
                <Pressable onPress={() => setActor({ id: r.actorId, name: r.actorName })}>
                  <T variant="caption" color={colors.info}>
                    {r.actorName}
                  </T>
                </Pressable>
              </Row>
              <T variant="caption">
                {TARGET_TYPES[r.targetType] ?? r.targetType} {r.targetId.slice(0, 8)}
                {typeof version === 'number' ? ` (v${version})` : ''}
              </T>
              {r.reason ? <T>{r.reason}</T> : null}
              {expanded ? <Detail row={r} /> : null}
            </Card>
          );
        }}
      />
    </RequirePermission>
  );
}

/** Phần mở rộng của một dòng: trước → sau theo từng mục, kèm JSON gốc */
function Detail({ row }: { row: LogRow }) {
  const [raw, setRaw] = useState(false);
  const before = asObject(row.before);
  const after = asObject(row.after);
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return (
    <View
      style={{
        gap: 6,
        marginTop: 6,
        padding: 10,
        borderRadius: radius.sm,
        backgroundColor: colors.bg,
      }}
    >
      {keys.length > 0 ? (
        keys.map((k) => (
          <View key={k} style={{ gap: 2 }}>
            <T variant="label">{FIELD_LABELS[k] ?? k}</T>
            <T variant="caption">
              <T variant="caption" color={colors.danger}>
                {show(k, before[k])}
              </T>
              {'  →  '}
              <T variant="caption" color={colors.success}>
                {show(k, after[k])}
              </T>
            </T>
          </View>
        ))
      ) : (
        <T variant="caption">Không có dữ liệu trước / sau.</T>
      )}
      <T variant="caption">Mã đối tượng: {row.targetId}</T>
      <Button
        title={raw ? 'Ẩn JSON gốc' : 'Xem JSON gốc'}
        variant="ghost"
        small
        onPress={() => setRaw((v) => !v)}
      />
      {raw ? (
        <T variant="caption" style={{ fontFamily: 'monospace' }}>
          {JSON.stringify({ before: row.before, after: row.after }, null, 2)}
        </T>
      ) : null}
    </View>
  );
}
