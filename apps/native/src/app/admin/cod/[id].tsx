import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  Chip,
  Field,
  InfoRow,
  notify,
  notifyError,
  QueryView,
  Row,
  Screen,
  Sheet,
  StatTile,
  T,
} from '@/components/ui';
import { RECONCILE_RESULT } from '@/features/admin/cod';
import { API, api } from '@/lib/api';
import type {
  CodReconciliationDetail,
  CodReconciliationItem,
  ReconcileResult,
} from '@/lib/finance-types';
import { formatDateTime, formatMoney } from '@/lib/format';
import { colors, radius } from '@/theme';

/** Chi tiết một lần đối soát: từng dòng, chênh lệch tiền COD và phí ship, xử lý dòng lệch */
export default function CodReconciliationDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useQuery({
    queryKey: ['admin', 'cod-reconciliations', 'detail', id],
    queryFn: () => api<CodReconciliationDetail>(`${API.payment}/admin/cod-reconciliations/${id}`),
  });
  return (
    <RequirePermission any={['FINANCE']}>
      <Stack.Screen options={{ title: detail.data?.fileName ?? 'Đối soát COD' }} />
      <QueryView query={detail}>
        {(r) => (
          <Detail r={r} refetch={() => void detail.refetch()} refreshing={detail.isRefetching} />
        )}
      </QueryView>
    </RequirePermission>
  );
}

function Detail({
  r,
  refetch,
  refreshing,
}: {
  r: CodReconciliationDetail;
  refetch: () => void;
  refreshing: boolean;
}) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<ReconcileResult | 'ALL'>('ALL');
  const [target, setTarget] = useState<CodReconciliationItem | null>(null);
  const items = filter === 'ALL' ? r.items : r.items.filter((i) => i.result === filter);
  const shipDiff = r.items.reduce((a, i) => a + (i.shippingDifference ?? 0), 0);
  const open = r.items.filter(
    (i) => i.result === 'MISMATCHED' && i.resolution !== 'ACCEPTED',
  ).length;

  return (
    <Screen onRefresh={refetch} refreshing={refreshing}>
      <T variant="caption">
        {r.uploadedByName} nhập lúc {formatDateTime(r.createdAt)} · {r.totalRows} dòng
      </T>
      <Row wrap>
        <StatTile label="Tổng tiền COD theo file" value={formatMoney(r.totalCod)} />
        <StatTile
          label="Dòng cần xử lý"
          value={String(open)}
          tone={r.mismatched > 0 ? 'warning' : undefined}
        />
        <StatTile
          label="Chênh lệch phí ship (sàn thu − GHN tính)"
          value={`${shipDiff > 0 ? '+' : ''}${formatMoney(shipDiff)}`}
          tone={shipDiff < 0 ? 'warning' : undefined}
          hint={shipDiff < 0 ? 'Sàn chịu phần chênh' : undefined}
        />
      </Row>
      <Row wrap gap={6}>
        {(['ALL', ...Object.keys(RECONCILE_RESULT)] as Array<ReconcileResult | 'ALL'>).map((k) => {
          const n = k === 'ALL' ? r.items.length : r.items.filter((i) => i.result === k).length;
          if (k !== 'ALL' && n === 0) return null;
          return (
            <Chip
              key={k}
              label={`${k === 'ALL' ? 'Tất cả' : RECONCILE_RESULT[k].label} (${n})`}
              active={filter === k}
              onPress={() => setFilter(k)}
            />
          );
        })}
      </Row>
      {items.map((i) => {
        const res = RECONCILE_RESULT[i.result];
        const needs = i.result === 'MISMATCHED' && i.resolution !== 'ACCEPTED';
        return (
          <Card key={i.id} style={{ gap: 4 }}>
            <Row between>
              <View>
                <T bold>{i.ghnCode}</T>
                <T variant="caption">
                  Dòng {i.rowNumber} · {i.shopOrderCode ?? '—'}
                </T>
              </View>
              <Badge
                label={i.resolution === 'ACCEPTED' ? 'Đã chấp nhận' : res.label}
                tone={i.resolution === 'ACCEPTED' ? 'success' : res.tone}
              />
            </Row>
            <InfoRow label="COD theo GHN" value={formatMoney(i.codAmount)} />
            <InfoRow
              label="COD theo sàn"
              value={
                i.expectedCod === null
                  ? '—'
                  : `${formatMoney(i.expectedCod)}${
                      i.codDifference
                        ? ` (${i.codDifference > 0 ? '+' : ''}${formatMoney(i.codDifference)})`
                        : ''
                    }`
              }
            />
            <InfoRow
              label="Phí ship (thu / GHN)"
              value={
                i.buyerShippingFee === null
                  ? formatMoney(i.shipFee + i.returnFee)
                  : `${formatMoney(i.buyerShippingFee)} / ${formatMoney(i.shipFee + i.returnFee)}`
              }
            />
            {i.note ? <T variant="caption">{i.note}</T> : null}
            {needs ? <Button title="Xử lý" small onPress={() => setTarget(i)} /> : null}
          </Card>
        );
      })}
      <ResolveSheet
        item={target}
        onClose={() => setTarget(null)}
        onDone={(item) => {
          qc.setQueryData<CodReconciliationDetail>(
            ['admin', 'cod-reconciliations', 'detail', r.id],
            (old) =>
              old ? { ...old, items: old.items.map((x) => (x.id === item.id ? item : x)) } : old,
          );
        }}
      />
    </Screen>
  );
}

/** Xử lý dòng lệch: chấp nhận số của GHN, hoặc chỉ ghi chú để lại */
function ResolveSheet({
  item,
  onClose,
  onDone,
}: {
  item: CodReconciliationItem | null;
  onClose: () => void;
  onDone: (item: CodReconciliationItem) => void;
}) {
  const [accept, setAccept] = useState(true);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (item) {
      setAccept(true);
      setNote('');
    }
  }, [item]);

  async function save() {
    if (!item) return;
    setBusy(true);
    try {
      const updated = await api<CodReconciliationItem>(
        `${API.payment}/admin/cod-reconciliations/items/${item.id}/resolve`,
        { method: 'POST', body: { accept, note: note.trim() } },
      );
      onDone(updated);
      notify(accept ? 'Đã chấp nhận số của GHN.' : 'Đã ghi chú.');
      onClose();
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  const options: Array<[boolean, string, string]> = [
    [
      true,
      'Chấp nhận số của GHN',
      'Coi tiền đã về; tiền seller được xét chuyển khả dụng (sàn chịu phần lệch).',
    ],
    [false, 'Chỉ ghi chú, để lại', 'Chưa coi là tiền đã về, xử lý tiếp sau khi làm rõ với GHN.'],
  ];

  return (
    <Sheet
      visible={!!item}
      onClose={() => !busy && onClose()}
      title={`Xử lý dòng lệch ${item?.ghnCode ?? ''}`}
      footer={
        <Button
          title="Lưu"
          loading={busy}
          disabled={note.trim().length < 3}
          onPress={() => void save()}
        />
      }
    >
      <View style={{ gap: 8 }}>
        <T muted>
          GHN chuyển {formatMoney(item?.codAmount ?? 0)}, sàn cần{' '}
          {formatMoney(item?.expectedCod ?? 0)}. Thao tác được ghi nhật ký.
        </T>
        {options.map(([v, t, d]) => (
          <Pressable
            key={String(v)}
            onPress={() => setAccept(v)}
            style={{
              padding: 10,
              borderRadius: radius.sm,
              borderWidth: 1,
              borderColor: accept === v ? colors.primary : colors.border,
              backgroundColor: accept === v ? colors.primarySoft : colors.card,
            }}
          >
            <T bold>{t}</T>
            <T variant="caption">{d}</T>
          </Pressable>
        ))}
        <Field
          value={note}
          onChangeText={setNote}
          maxLength={500}
          multiline
          placeholder="Ghi chú xử lý (bắt buộc)"
        />
      </View>
    </Sheet>
  );
}
