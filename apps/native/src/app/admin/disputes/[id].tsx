import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Button,
  Field,
  notify,
  notifyError,
  QueryView,
  Row,
  Screen,
  Section,
  T,
} from '@/components/ui';
import { EvidenceGallery } from '@/components/private-image';
import { DISPUTE_DECISION, DISPUTE_STAGE } from '@/features/admin/disputes';
import { MoneyField } from '@/features/admin/parts';
import type { Dispute } from '@/lib/after-sales-types';
import { API, api } from '@/lib/api';
import { useCurrentUser } from '@/lib/auth';
import { formatDateTime, formatMoney } from '@/lib/format';
import { colors, radius } from '@/theme';

type Choice = 'ACCEPT_RETURN' | 'REFUND_FULL' | 'REFUND_PART' | 'REJECT';

/** Hồ sơ tranh chấp: lời và ảnh hai bên, món trả, quyết định (hoàn toàn bộ/một phần, chấp nhận trả, không hoàn) */
export default function DisputeDetailScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const key = ['admin', 'disputes', 'detail', id];
  const detail = useQuery({
    queryKey: key,
    queryFn: () => api<Dispute>(`${API.approval}/admin/disputes/${id}`),
  });
  return (
    <RequirePermission any={['SUPPORT']}>
      <Stack.Screen
        options={{ title: detail.data ? `Tranh chấp ${detail.data.returnCode}` : 'Tranh chấp' }}
      />
      <QueryView query={detail}>
        {(d) => (
          <Body
            d={d}
            qk={key}
            refetch={() => void detail.refetch()}
            refreshing={detail.isRefetching}
          />
        )}
      </QueryView>
    </RequirePermission>
  );
}

function Body({
  d,
  qk,
  refetch,
  refreshing,
}: {
  d: Dispute;
  qk: string[];
  refetch: () => void;
  refreshing: boolean;
}) {
  const qc = useQueryClient();
  const me = useCurrentUser();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const r = d.returnData;

  const options: Array<[Choice, string, string]> = [
    ...(d.stage === 'REQUEST_REJECTED'
      ? ([
          [
            'ACCEPT_RETURN',
            'Chấp nhận trả hàng',
            'Người mua gửi hàng về qua GHN, shop kiểm hàng rồi sàn hoàn tiền như thường.',
          ],
        ] as Array<[Choice, string, string]>)
      : []),
    [
      'REFUND_FULL',
      `Hoàn toàn bộ ${formatMoney(d.maxRefund)}`,
      d.stage === 'REQUEST_REJECTED' ? 'Hoàn ngay, không cần gửi hàng về.' : 'Hàng đã về shop.',
    ],
    ['REFUND_PART', 'Hoàn một phần', 'Nhập số tiền; shop bị trừ theo tỉ lệ.'],
    ['REJECT', 'Không hoàn tiền', 'Yêu cầu đóng, đơn hoàn tất.'],
  ];
  const valid =
    choice !== null &&
    note.trim().length >= 10 &&
    (choice !== 'REFUND_PART' || (!!amount && amount >= 1 && amount < d.maxRefund));

  async function submit() {
    if (!choice) return;
    setBusy(true);
    try {
      const res = await api<Dispute>(`${API.approval}/admin/disputes/${d.id}/decision`, {
        method: 'POST',
        body: {
          decision:
            choice === 'ACCEPT_RETURN'
              ? 'ACCEPT_RETURN'
              : choice === 'REJECT'
                ? 'REJECT'
                : 'REFUND',
          refundAmount:
            choice === 'REFUND_FULL' ? d.maxRefund : choice === 'REFUND_PART' ? amount : undefined,
          note: note.trim(),
        },
      });
      qc.setQueryData(qk, res);
      void qc.invalidateQueries({ queryKey: ['admin', 'disputes'] });
      notify('Đã phân xử, kết quả gửi tới yêu cầu trả hàng.');
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen onRefresh={refetch} refreshing={refreshing}>
      <T variant="caption">
        {DISPUTE_STAGE[d.stage]} · đơn {d.shopOrderCode}
        {r ? ` · ${r.paymentMethod === 'COD' ? 'COD' : 'VNPay'}` : ''}
      </T>
      <Button
        title="Xem yêu cầu trả hàng"
        variant="outline"
        small
        onPress={() => router.push(`/admin/returns/${d.returnId}`)}
      />

      <Section title={`Người mua: ${d.buyer.name}`}>
        {r ? (
          <>
            <T bold>{r.reasonLabel || r.reason}</T>
            <T>{r.description}</T>
            <EvidenceGallery keys={r.images} />
          </>
        ) : null}
        {d.stage === 'REQUEST_REJECTED' && d.buyerStatement ? (
          <View style={{ gap: 4, marginTop: 6 }}>
            <T variant="label">Khiếu nại</T>
            <T>{d.buyerStatement.text}</T>
            <EvidenceGallery keys={d.buyerStatement.images} />
          </View>
        ) : null}
      </Section>

      <Section title={`Shop: ${d.shop.name}`}>
        <T variant="label">
          {d.stage === 'REQUEST_REJECTED' ? 'Lý do từ chối' : 'Kết quả kiểm hàng'}
        </T>
        <T>{d.sellerStatement?.text || 'Không có lời trình bày.'}</T>
        <EvidenceGallery keys={d.sellerStatement?.images ?? []} />
      </Section>

      {r ? (
        <Section title="Món trả">
          {r.items.map((it, i) => (
            <Row key={i} between>
              <View style={{ flex: 1 }}>
                <T>{it.name}</T>
                <T variant="caption">
                  {it.variant ? `${it.variant} · ` : ''}
                  {formatMoney(it.price)} × {it.quantity}
                </T>
              </View>
              <T bold>{formatMoney(it.refundAmount)}</T>
            </Row>
          ))}
        </Section>
      ) : null}

      {d.status === 'RESOLVED' ? (
        <Section title="Quyết định">
          <T>
            <T bold>
              {d.decision ? DISPUTE_DECISION[d.decision] : ''}
              {d.refundAmount ? ` ${formatMoney(d.refundAmount)}` : ''}
            </T>{' '}
            · {d.decidedByName} · {d.decidedAt ? formatDateTime(d.decidedAt) : ''}
          </T>
          {d.decisionNote ? <T muted>{d.decisionNote}</T> : null}
        </Section>
      ) : d.shop.ownerId === me?.id || d.buyer.id === me?.id ? (
        <Section title="Phân xử">
          <T muted>
            Bạn là chủ shop hoặc người mua của đơn này nên không được tự phân xử. Nhờ một admin Hỗ
            trợ khác xử lý.
          </T>
        </Section>
      ) : (
        <Section title="Phân xử">
          {d.overdue ? (
            <T color={colors.danger}>
              Đã quá hạn phân xử ({d.deadline ? formatDateTime(d.deadline) : ''}). Hệ thống không tự
              quyết, mời bạn xử lý.
            </T>
          ) : null}
          <View style={{ gap: 8 }}>
            {options.map(([value, title, text]) => (
              <Pressable
                key={value}
                onPress={() => setChoice(value)}
                style={{
                  padding: 10,
                  borderRadius: radius.sm,
                  borderWidth: 1,
                  borderColor: choice === value ? colors.primary : colors.border,
                  backgroundColor: choice === value ? colors.primarySoft : colors.card,
                }}
              >
                <T bold>{title}</T>
                <T variant="caption">{text}</T>
              </Pressable>
            ))}
            {choice === 'REFUND_PART' ? (
              <MoneyField
                label="Số tiền hoàn"
                value={amount}
                onChange={setAmount}
                hint={`Nhỏ hơn ${formatMoney(d.maxRefund)}`}
              />
            ) : null}
            <Field
              label="Lời giải thích (hai bên sẽ đọc)"
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={500}
              placeholder="Ví dụ: ảnh mở hộp cho thấy màn hình đã nứt từ trước khi giao..."
              hint={`${note.trim().length}/500 · tối thiểu 10 ký tự`}
            />
            <Button
              title="Gửi quyết định"
              disabled={!valid}
              loading={busy}
              onPress={() => void submit()}
            />
          </View>
        </Section>
      )}
    </Screen>
  );
}
