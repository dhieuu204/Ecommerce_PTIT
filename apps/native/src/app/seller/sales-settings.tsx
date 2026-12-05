/**
 * Kênh người bán › Cài đặt bán hàng, như apps/web/src/pages/seller/sales-settings.tsx: tạm nghỉ (SHP-09), miễn phí
 * vận chuyển (SHP-10), trả lời chat tự động (SHP-11). Shop bị đình chỉ thì không đổi được tạm nghỉ và miễn phí ship.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Switch, View } from 'react-native';
import {
  Badge,
  Button,
  ErrorState,
  Field,
  IconButton,
  Loading,
  notify,
  Row,
  Screen,
  Section,
  T,
} from '@/components/ui';
import { NumberField } from '@/features/seller/ui';
import { MY_SHOP_KEY, useMyShop } from '@/hooks/use-my-shop';
import { API, ApiError, api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { MyShop, ShopView } from '@/lib/types';
import { isoToVnText, vnTextToIso } from '@/lib/vn-time';
import { colors, radius, space } from '@/theme';

/** Giới hạn nhập, khớp DTO của marketplace-service */
const NOTE_MAX = 300;
const REPLY_MAX = 500;
const QUESTION_MAX = 120;
const FAQ_MAX = 10;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export default function SalesSettingsScreen() {
  const shop = useMyShop();
  return (
    <Screen padded edges={[]} refreshing={shop.isRefetching} onRefresh={() => void shop.refetch()}>
      <Stack.Screen options={{ title: 'Cài đặt bán hàng' }} />
      {shop.isPending ? (
        <Loading full={false} />
      ) : shop.isError || !shop.data?.shop ? (
        <ErrorState
          error={shop.error ?? new Error('Không tìm thấy shop.')}
          onRetry={() => void shop.refetch()}
        />
      ) : (
        <View style={{ gap: space.md }}>
          <VacationCard
            key={`v-${shop.data.shop.vacationActive}-${shop.data.shop.vacationUntil}`}
            shop={shop.data.shop}
            locked={shop.data.status !== 'ACTIVE'}
          />
          <FreeShipCard
            key={`f-${shop.data.shop.freeShipMinOrder}-${shop.data.shop.freeShipMax}`}
            shop={shop.data.shop}
            locked={shop.data.status !== 'ACTIVE'}
          />
          <AutoReplyCard />
        </View>
      )}
    </Screen>
  );
}

/** Lỗi theo trường máy chủ trả về; lỗi khác báo nhanh */
function fieldErrors(e: unknown): Record<string, string> {
  if (e instanceof ApiError && Object.keys(e.fields).length) return e.fields;
  notify(e instanceof Error ? e.message : 'Chưa lưu được, bạn thử lại.');
  return {};
}

function useSaveShop() {
  const qc = useQueryClient();
  return async (body: object) => {
    const next = await api<MyShop>(`${API.market}/shops/me`, { method: 'PATCH', body });
    await qc.invalidateQueries({ queryKey: MY_SHOP_KEY });
    void qc.invalidateQueries({ queryKey: ['shopping', 'public-shop'] });
    return next;
  };
}

function ToggleRow({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Row between>
      <T style={{ flex: 1 }}>{label}</T>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.primary }}
        accessibilityLabel={label}
      />
    </Row>
  );
}

function Card({
  title,
  description,
  right,
  children,
}: {
  title: string;
  description: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Section title={title} right={right}>
      <T variant="caption">{description}</T>
      {children}
    </Section>
  );
}

function VacationCard({ shop, locked }: { shop: ShopView; locked: boolean }) {
  const save = useSaveShop();
  const [on, setOn] = useState(shop.vacationActive);
  const [note, setNote] = useState(shop.vacationNote ?? '');
  const [until, setUntil] = useState(
    shop.vacationActive && shop.vacationUntil ? isoToVnText(shop.vacationUntil) : '',
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const untilIso = on && until.trim() ? vnTextToIso(until) : null;
    if (on && until.trim() && !untilIso) {
      setErrors({ vacationUntil: 'Nhập thời gian dạng DD/MM/YYYY HH:mm.' });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      await save({ onVacation: on, vacationNote: note.trim() || null, vacationUntil: untilIso });
      notify(on ? 'Shop đã chuyển sang tạm nghỉ.' : 'Shop đang bán bình thường.');
    } catch (e) {
      setErrors(fieldErrors(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Tạm nghỉ bán"
      description="Người mua vẫn xem hàng và nhắn tin, không đặt được. Đơn đã đặt vẫn phải giao."
      right={
        shop.vacationActive ? (
          <Badge
            tone="warning"
            label={`Đang nghỉ${shop.vacationUntil ? ` tới ${formatDateTime(shop.vacationUntil)}` : ''}`}
          />
        ) : (
          <Badge tone="success" label="Đang bán" />
        )
      }
    >
      <ToggleRow label="Tạm nghỉ" value={on} onChange={setOn} disabled={locked} />
      {on ? (
        <>
          <Field
            label="Lời nhắn cho người mua"
            multiline
            maxLength={NOTE_MAX}
            value={note}
            editable={!locked}
            onChangeText={setNote}
            error={errors.vacationNote}
          />
          <Field
            label="Tự bán lại lúc"
            placeholder="DD/MM/YYYY HH:mm"
            keyboardType="numbers-and-punctuation"
            value={until}
            editable={!locked}
            onChangeText={setUntil}
            error={errors.vacationUntil}
            hint="Giờ Việt Nam. Để trống thì nghỉ tới khi bạn tắt."
          />
        </>
      ) : null}
      <Button title="Lưu" loading={busy} disabled={locked} onPress={() => void submit()} />
    </Card>
  );
}

function FreeShipCard({ shop, locked }: { shop: ShopView; locked: boolean }) {
  const save = useSaveShop();
  const [on, setOn] = useState(shop.freeShipMinOrder !== null);
  const [min, setMin] = useState<number | null>(shop.freeShipMinOrder);
  const [max, setMax] = useState<number | null>(shop.freeShipMax);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setErrors({});
    try {
      await save(
        on ? { freeShipMinOrder: min ?? 0, freeShipMax: max } : { freeShipMinOrder: null },
      );
      notify(on ? 'Đã bật miễn phí vận chuyển.' : 'Đã tắt miễn phí vận chuyển.');
    } catch (e) {
      setErrors(fieldErrors(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Miễn phí vận chuyển"
      description="Shop chịu: trừ vào tiền nhận của từng đơn, không quá tiền hàng. Phí sàn tính như cũ. Đơn bị trả hàng thì shop không được hoàn khoản này."
    >
      <ToggleRow
        label="Miễn phí vận chuyển cho người mua"
        value={on}
        onChange={setOn}
        disabled={locked}
      />
      {on ? (
        <>
          <NumberField
            label="Cho đơn từ"
            value={min}
            onChange={setMin}
            suffix="đ"
            placeholder="0"
            editable={!locked}
            error={errors.freeShipMinOrder}
            hint="Tiền hàng sau voucher của shop."
          />
          <NumberField
            label="Shop chịu tối đa mỗi đơn"
            value={max}
            onChange={setMax}
            suffix="đ"
            placeholder="Không giới hạn"
            editable={!locked}
            error={errors.freeShipMax}
            hint="Để trống thì miễn hết phí."
          />
        </>
      ) : null}
      <Button title="Lưu" loading={busy} disabled={locked} onPress={() => void submit()} />
    </Card>
  );
}

interface AutoReply {
  welcome: string | null;
  away: { text: string; from: string; to: string } | null;
  faqs: Array<{ question: string; answer: string }>;
}
const AUTO_PATH = `${API.market}/shops/me/auto-reply`;
const AUTO_KEY = ['seller', 'auto-reply'] as const;

function AutoReplyCard() {
  const q = useQuery({ queryKey: AUTO_KEY, queryFn: () => api<AutoReply>(AUTO_PATH) });
  return (
    <Card
      title="Trả lời chat tự động"
      description="Tin gửi tự động có nhãn riêng, tin của khách vẫn tính là chưa đọc."
    >
      {q.isPending ? (
        <Loading full={false} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <AutoReplyForm initial={q.data} />
      )}
    </Card>
  );
}

function AutoReplyForm({ initial }: { initial: AutoReply }) {
  const qc = useQueryClient();
  const nextId = useRef(0);
  const [welcome, setWelcome] = useState(initial.welcome ?? '');
  const [awayOn, setAwayOn] = useState(!!initial.away);
  const [away, setAway] = useState(initial.away ?? { text: '', from: '22:00', to: '08:00' });
  const [faqs, setFaqs] = useState(() => initial.faqs.map((f) => ({ ...f, id: ++nextId.current })));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (awayOn) {
      if (!TIME.test(away.from)) e['away.from'] = 'Nhập giờ dạng HH:mm, ví dụ 22:00.';
      if (!TIME.test(away.to)) e['away.to'] = 'Nhập giờ dạng HH:mm, ví dụ 08:00.';
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const saved = await api<AutoReply>(AUTO_PATH, {
        method: 'PUT',
        body: {
          welcome: welcome.trim() || null,
          away: awayOn ? away : null,
          faqs: faqs.map((f) => ({ question: f.question, answer: f.answer })),
        },
      });
      qc.setQueryData(AUTO_KEY, saved);
      notify('Đã lưu trả lời tự động.');
    } catch (err) {
      setErrors(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  };

  const patch = (id: number, p: Partial<{ question: string; answer: string }>) =>
    setFaqs((old) => old.map((f) => (f.id === id ? { ...f, ...p } : f)));

  return (
    <View style={{ gap: space.md }}>
      <Field
        label="Lời chào"
        multiline
        maxLength={REPLY_MAX}
        value={welcome}
        onChangeText={setWelcome}
        error={errors.welcome}
        hint="Gửi khi khách nhắn lần đầu hoặc sau 24 giờ. Để trống là tắt."
      />
      <ToggleRow label="Trả lời ngoài giờ làm việc" value={awayOn} onChange={setAwayOn} />
      {awayOn ? (
        <>
          <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
            <Field
              style={{ flex: 1 }}
              label="Nghỉ từ"
              placeholder="22:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              value={away.from}
              onChangeText={(x) => setAway({ ...away, from: x })}
              error={errors['away.from']}
            />
            <Field
              style={{ flex: 1 }}
              label="Đến"
              placeholder="08:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              value={away.to}
              onChangeText={(x) => setAway({ ...away, to: x })}
              error={errors['away.to']}
            />
          </Row>
          <Field
            label="Câu trả lời"
            multiline
            maxLength={REPLY_MAX}
            value={away.text}
            onChangeText={(x) => setAway({ ...away, text: x })}
            error={errors['away.text']}
          />
        </>
      ) : null}

      <View style={{ gap: space.sm }}>
        <T bold>Câu hỏi thường gặp</T>
        <T variant="caption">Khách bấm hoặc gõ đúng câu hỏi thì nhận câu trả lời ngay.</T>
        {faqs.map((f, i) => {
          const error = errors[`faqs.${i}.question`] ?? errors[`faqs.${i}.answer`];
          return (
            <View
              key={f.id}
              style={{
                gap: space.sm,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: radius.md,
                padding: space.sm,
              }}
            >
              <Row gap={6}>
                <Field
                  style={{ flex: 1 }}
                  placeholder="Câu hỏi"
                  maxLength={QUESTION_MAX}
                  value={f.question}
                  onChangeText={(x) => patch(f.id, { question: x })}
                />
                <IconButton
                  name="trash-outline"
                  color={colors.danger}
                  accessibilityLabel={`Xóa câu hỏi ${i + 1}`}
                  onPress={() => setFaqs((old) => old.filter((x) => x.id !== f.id))}
                />
              </Row>
              <Field
                placeholder="Câu trả lời"
                multiline
                maxLength={REPLY_MAX}
                value={f.answer}
                onChangeText={(x) => patch(f.id, { answer: x })}
              />
              {error ? (
                <T variant="caption" color={colors.danger}>
                  {error}
                </T>
              ) : null}
            </View>
          );
        })}
        <Button
          small
          variant="outline"
          icon="add"
          title="Thêm câu hỏi"
          disabled={faqs.length >= FAQ_MAX}
          onPress={() =>
            setFaqs((old) => [...old, { id: ++nextId.current, question: '', answer: '' }])
          }
        />
      </View>
      <Button title="Lưu" loading={busy} onPress={() => void submit()} />
    </View>
  );
}
