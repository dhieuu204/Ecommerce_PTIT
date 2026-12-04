import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Button,
  Divider,
  ErrorState,
  Field,
  IconButton,
  Loading,
  notify,
  Row,
  Screen,
  Section,
  Sheet,
  T,
} from '@/components/ui';
import { API, api, ApiError } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import type { SettingRow } from '@/lib/order-types';
import { colors } from '@/theme';

/** Mỗi service tự giữ con số của mình (ADM-01): màn hình gọi từng service */
const SOURCES = [
  {
    key: 'market',
    prefix: API.market,
    title: 'Đơn hàng, vận chuyển, trả hàng và đánh giá',
    note: 'marketplace-service',
  },
  {
    key: 'payment',
    prefix: API.payment,
    title: 'Thanh toán, phí sàn và rút tiền',
    note: 'payment-service',
  },
  {
    key: 'approval',
    prefix: API.approval,
    title: 'Kiểm tra đơn và tranh chấp',
    note: 'approval-service',
  },
] as const;
type Source = (typeof SOURCES)[number];
type Target = { source: Source; row: SettingRow } | null;

/** Hiển thị giá trị theo đơn vị: tiền có dấu chấm, phí sàn % × 100 thành "5,00%" */
function showValue(s: Pick<SettingRow, 'unit' | 'value'>, value = s.value): string {
  if (s.unit === '% × 100')
    return `${(value / 100).toLocaleString('vi-VN', { minimumFractionDigits: 2 })}%`;
  if (s.unit === 'đồng') return `${value.toLocaleString('vi-VN')}đ`;
  return `${value.toLocaleString('vi-VN')} ${s.unit}`;
}

/**
 * Quản trị › Cấu hình chính sách (ADM-01). SYSTEM sửa, FINANCE xem. Mỗi lần sửa tạo phiên bản mới có hiệu lực
 * ngay, ghi nhật ký; đơn đã đặt giữ con số lúc đặt.
 */
export default function SettingsScreen() {
  const user = useCurrentUser();
  const canEdit = (user?.permissions ?? []).includes('SYSTEM');
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Target>(null);
  const [history, setHistory] = useState<Target>(null);
  // Kéo để tải lại: chờ cả 3 service trả lời rồi mới tắt vòng quay
  const [refreshing, setRefreshing] = useState(false);
  async function refresh() {
    setRefreshing(true);
    try {
      await qc.refetchQueries({ queryKey: ['admin', 'settings'] });
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <RequirePermission any={['SYSTEM', 'FINANCE']}>
      <Stack.Screen options={{ title: 'Cấu hình chính sách' }} />
      <Screen onRefresh={() => void refresh()} refreshing={refreshing}>
        <T variant="caption">
          {canEdit
            ? 'Sửa một con số tạo phiên bản mới có hiệu lực ngay (bắt buộc ghi lý do). Đơn đã đặt vẫn dùng con số lúc đặt.'
            : 'Bạn chỉ xem được. Bộ quyền Hệ thống mới sửa được.'}
        </T>
        {SOURCES.map((source) => (
          <SourceSection
            key={source.key}
            source={source}
            canEdit={canEdit}
            onEdit={(row) => setEditing({ source, row })}
            onHistory={(row) => setHistory({ source, row })}
          />
        ))}
      </Screen>
      <EditSheet target={editing} onClose={() => setEditing(null)} />
      <HistorySheet target={history} onClose={() => setHistory(null)} />
    </RequirePermission>
  );
}

function SourceSection({
  source,
  canEdit,
  onEdit,
  onHistory,
}: {
  source: Source;
  canEdit: boolean;
  onEdit: (row: SettingRow) => void;
  onHistory: (row: SettingRow) => void;
}) {
  const list = useQuery({
    queryKey: ['admin', 'settings', source.key],
    queryFn: () => api<SettingRow[]>(`${source.prefix}/admin/settings`),
  });
  return (
    <Section title={source.title} right={<T variant="caption">{source.note}</T>}>
      {list.isPending ? (
        <Loading full={false} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        list.data.map((row, i) => (
          <View key={row.key}>
            {i > 0 ? <Divider /> : null}
            <View style={{ paddingVertical: 8, gap: 2 }}>
              <Row between>
                <T bold style={{ flex: 1 }}>
                  {row.label}
                </T>
                <T bold color={colors.primary}>
                  {showValue(row)}
                </T>
              </Row>
              {row.description ? <T variant="caption">{row.description}</T> : null}
              <Row between>
                <T variant="caption" style={{ flex: 1 }}>
                  {row.version === 0
                    ? 'Mặc định (chưa sửa lần nào)'
                    : `Phiên bản ${row.version} · ${row.createdByName} · ${row.effectiveFrom ? formatDateTime(row.effectiveFrom) : ''}`}
                </T>
                <IconButton name="time-outline" onPress={() => onHistory(row)} />
                {canEdit ? (
                  <Button title="Sửa" variant="outline" small onPress={() => onEdit(row)} />
                ) : null}
              </Row>
            </View>
          </View>
        ))
      )}
    </Section>
  );
}

function EditSheet({ target, onClose }: { target: Target; onClose: () => void }) {
  const qc = useQueryClient();
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (target) {
      setValue(String(target.row.value));
      setReason('');
      setError(null);
    }
  }, [target]);

  const row = target?.row;
  const n = Number(value);
  const valid =
    !!row &&
    value !== '' &&
    Number.isInteger(n) &&
    n >= row.min &&
    n <= row.max &&
    reason.trim().length >= 5;

  const mutation = useMutation({
    mutationFn: (t: NonNullable<Target>) =>
      api<SettingRow>(`${t.source.prefix}/admin/settings/${t.row.key}`, {
        method: 'PUT',
        body: { value: n, reason: reason.trim() },
      }),
    onSuccess: (_, t) => {
      notify('Đã lưu phiên bản mới.');
      void qc.invalidateQueries({ queryKey: ['admin', 'settings', t.source.key] });
      onClose();
    },
    onError: (e) =>
      setError(
        e instanceof ApiError
          ? (e.fields?.value ?? e.fields?.reason ?? e.message)
          : (e as Error).message,
      ),
  });
  const busy = mutation.isPending;
  const save = () => {
    if (target) mutation.mutate(target);
  };

  return (
    <Sheet
      visible={!!target}
      onClose={() => !busy && onClose()}
      title={`Sửa: ${row?.label ?? ''}`}
      footer={<Button title="Lưu phiên bản mới" loading={busy} disabled={!valid} onPress={save} />}
    >
      {row ? (
        <View style={{ gap: 10 }}>
          <T muted>
            Đang dùng: <T bold>{showValue(row)}</T>. Giới hạn {row.min.toLocaleString('vi-VN')}–
            {row.max.toLocaleString('vi-VN')} ({row.unit}).
          </T>
          <Field
            label={`Giá trị mới (${row.unit})`}
            keyboardType="number-pad"
            value={value}
            onChangeText={(v) => setValue(v.replace(/[^\d]/g, ''))}
            hint={value !== '' && Number.isInteger(n) ? `= ${showValue(row, n)}` : undefined}
          />
          <Field
            label="Lý do (ghi vào nhật ký)"
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={500}
            placeholder="Ví dụ: Rút hạn thanh toán để demo hết hạn"
          />
          {error ? <T color={colors.danger}>{error}</T> : null}
        </View>
      ) : null}
    </Sheet>
  );
}

function HistorySheet({ target, onClose }: { target: Target; onClose: () => void }) {
  const hist = useQuery({
    queryKey: ['admin', 'settings', target?.source.key, 'history', target?.row.key],
    queryFn: () =>
      api<SettingRow[]>(`${target!.source.prefix}/admin/settings/${target!.row.key}/history`),
    enabled: !!target,
  });
  return (
    <Sheet visible={!!target} onClose={onClose} title={`Lịch sử: ${target?.row.label ?? ''}`}>
      {hist.isPending ? (
        <Loading full={false} />
      ) : hist.isError ? (
        <ErrorState error={hist.error} onRetry={() => void hist.refetch()} />
      ) : (
        <View style={{ gap: 8 }}>
          {hist.data.map((h) => (
            <View key={h.version} style={{ gap: 2 }}>
              <Row between>
                <T bold>{h.version === 0 ? 'Mặc định' : `Phiên bản ${h.version}`}</T>
                <T>{target ? showValue(target.row, h.value) : ''}</T>
              </Row>
              {h.version > 0 ? (
                <T variant="caption">
                  {h.createdByName} · {h.effectiveFrom ? formatDateTime(h.effectiveFrom) : ''}
                  {h.reason ? ` · ${h.reason}` : ''}
                </T>
              ) : null}
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}
