import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Page } from '@san/shared';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { RequirePermission } from '@/components/guards';
import {
  Badge,
  Button,
  Card,
  Chip,
  confirm,
  Field,
  notify,
  notifyError,
  Row,
  Sheet,
  T,
  type Tone,
} from '@/components/ui';
import { AdminList, MoneyField, StatusTabs } from '@/features/admin/parts';
import { isoToVnInput, nowVnInput, vnInputToIso } from '@/features/admin/vn-time';
import { API, api, ApiError } from '@/lib/api';
import type { DiscountType, Voucher, VoucherInput, VoucherState } from '@/lib/catalog-types';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { PRODUCT_LIMITS } from '@/lib/product-limits';
import { colors } from '@/theme';

const PATH = `${API.market}/admin/vouchers`;
const KEY = ['admin', 'vouchers'] as const;
const DAY_MS = 86_400_000;

type Tab = VoucherState | 'ALL';
const TABS: Array<{ value: Tab; label: string }> = [
  { value: 'RUNNING', label: 'Đang diễn ra' },
  { value: 'UPCOMING', label: 'Sắp diễn ra' },
  { value: 'ENDED', label: 'Đã kết thúc' },
  { value: 'ALL', label: 'Tất cả' },
];

const VOUCHER_STATE: Record<VoucherState, { label: string; tone: Tone }> = {
  RUNNING: { label: 'Đang diễn ra', tone: 'success' },
  UPCOMING: { label: 'Sắp diễn ra', tone: 'info' },
  ENDED: { label: 'Đã kết thúc', tone: 'neutral' },
};

/** Giới hạn nhập (khớp VoucherDto của marketplace-service) */
const L = {
  codeMin: 4,
  codeMax: 20,
  nameMin: 3,
  nameMax: 100,
  amountMin: 1_000,
  percentMax: 90,
  maxDiscountMin: 1_000,
  money: 1_000_000_000,
  quantityMax: 1_000_000,
};

/** "Giảm 500.000đ" hoặc "Giảm 10% tối đa 300.000đ" */
function discountText(v: Pick<Voucher, 'discountType' | 'value' | 'maxDiscount'>): string {
  if (v.discountType === 'AMOUNT') return `Giảm ${formatMoney(v.value)}`;
  return `Giảm ${v.value}%${v.maxDiscount ? ` tối đa ${formatMoney(v.maxDiscount)}` : ''}`;
}
const minOrderText = (minOrder: number) => (minOrder > 0 ? `Đơn từ ${formatMoney(minOrder)}` : 'Mọi đơn hàng');

/**
 * Quản trị › Voucher sàn (VCH-01, FINANCE): sàn chịu phần tiền giảm, dùng cho đơn của mọi shop;
 * tab theo trạng thái, tạo/sửa, kết thúc, xóa. Mọi thay đổi đều ghi nhật ký.
 */
export default function AdminVouchersScreen() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('RUNNING');
  const [form, setForm] = useState<{ open: boolean; voucher: Voucher | null }>({ open: false, voucher: null });

  // Số voucher mỗi tab
  const counts = useQuery({
    queryKey: [...KEY, 'counts'],
    queryFn: async () => {
      const count = (state?: VoucherState) =>
        api<Page<Voucher>>(PATH, { query: { state, page: 1, pageSize: 1 } }).then((r) => r.total);
      const [RUNNING, UPCOMING, ENDED, ALL] = await Promise.all([
        count('RUNNING'),
        count('UPCOMING'),
        count('ENDED'),
        count(),
      ]);
      return { RUNNING, UPCOMING, ENDED, ALL } as Record<Tab, number>;
    },
  });

  async function act(action: 'end' | 'delete', v: Voucher) {
    const ok = await confirm(
      action === 'end' ? 'Kết thúc voucher ngay?' : 'Xóa voucher?',
      `${v.code} · ${discountText(v)}\n\n${
        action === 'end'
          ? 'Voucher sẽ kết thúc ngay bây giờ, buyer không dùng được nữa. Không mở lại được.'
          : 'Voucher chưa bắt đầu nên xóa hẳn được. Thao tác này không hoàn tác.'
      }`,
      action === 'end' ? 'Kết thúc voucher' : 'Xóa voucher',
      true,
    );
    if (!ok) return;
    try {
      if (action === 'end') {
        await api(`${PATH}/${v.id}/end`, { method: 'POST' });
        notify(`Đã kết thúc voucher ${v.code}.`);
      } else {
        await api(`${PATH}/${v.id}`, { method: 'DELETE' });
        notify(`Đã xóa voucher ${v.code}.`);
      }
    } catch (e) {
      notifyError(e);
    } finally {
      void queryClient.invalidateQueries({ queryKey: KEY });
    }
  }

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
          tab === 'ALL' ? 'Chưa có voucher nào' : `Không có voucher ${TABS.find((t) => t.value === tab)!.label.toLowerCase()}`
        }
        emptyText={
          tab === 'ENDED'
            ? 'Voucher hết hạn hoặc được kết thúc sớm sẽ hiện ở đây.'
            : 'Tạo voucher giảm số tiền hoặc giảm theo % (có mức giảm tối đa).'
        }
        header={
          <>
            <View style={{ backgroundColor: colors.card, padding: 12, gap: 8 }}>
              <T variant="caption">
                Mã giảm giá dùng cho đơn của mọi shop. Voucher sàn do sàn chịu chi phí. Mọi thay đổi đều ghi nhật ký.
              </T>
              <Button title="Tạo voucher" icon="add" small onPress={() => setForm({ open: true, voucher: null })} />
            </View>
            <StatusTabs
              value={tab}
              onChange={setTab}
              options={TABS.map((t) => ({ ...t, count: counts.data?.[t.value] }))}
            />
          </>
        }
        renderItem={(v) => (
          <Card style={{ gap: 6, borderLeftWidth: 4, borderLeftColor: v.state === 'ENDED' ? colors.border : colors.primary }}>
            <Row between>
              <T variant="subtitle">{v.code}</T>
              <Badge label={VOUCHER_STATE[v.state].label} tone={VOUCHER_STATE[v.state].tone} />
            </Row>
            <T>{v.name}</T>
            <T bold color={colors.primary}>
              {discountText(v)} · {minOrderText(v.minOrder)}
            </T>
            <T variant="caption">
              {formatDateTime(v.startAt)} → {formatDateTime(v.endAt)}
            </T>
            <T variant="caption">
              Đã dùng {formatNumber(v.usedCount)}/{formatNumber(v.quantity)} lượt · mỗi người {v.perUserLimit} lần
            </T>
            {v.state !== 'ENDED' ? (
              <Row>
                <Button title="Sửa" icon="create-outline" variant="outline" small onPress={() => setForm({ open: true, voucher: v })} />
                <Button title="Kết thúc" icon="ban-outline" variant="ghost" small onPress={() => void act('end', v)} />
                {v.state === 'UPCOMING' ? (
                  <Button title="Xóa" icon="trash-outline" variant="ghost" small onPress={() => void act('delete', v)} />
                ) : null}
              </Row>
            ) : null}
          </Card>
        )}
      />
      <VoucherForm
        open={form.open}
        voucher={form.voucher}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
        onSaved={(saved) => {
          // Vừa tạo: chuyển sang tab của voucher đó để thấy ngay
          if (!form.voucher && tab !== 'ALL' && saved.state !== tab) setTab(saved.state);
        }}
      />
    </RequirePermission>
  );
}

interface FormValues {
  code: string;
  name: string;
  discountType: DiscountType;
  value: number | null;
  maxDiscount: number | null;
  minOrder: number | null;
  startAt: string;
  endAt: string;
  quantity: number | null;
  perUserLimit: number | null;
}

function defaults(v?: Voucher | null): FormValues {
  if (v) {
    return {
      code: v.code,
      name: v.name,
      discountType: v.discountType,
      value: v.value,
      maxDiscount: v.maxDiscount,
      minOrder: v.minOrder,
      startAt: isoToVnInput(v.startAt),
      endAt: isoToVnInput(v.endAt),
      quantity: v.quantity,
      perUserLimit: v.perUserLimit,
    };
  }
  // Gợi ý: bắt đầu sau 10 phút, chạy 30 ngày
  return {
    code: '',
    name: '',
    discountType: 'AMOUNT',
    value: null,
    maxDiscount: null,
    minOrder: 0,
    startAt: nowVnInput(10),
    endAt: nowVnInput(10 + 30 * 24 * 60),
    quantity: 100,
    perUserLimit: 1,
  };
}

/** Tạo / sửa voucher sàn. Voucher đang diễn ra chỉ lùi được giờ kết thúc và tăng số lượt. */
function VoucherForm({
  open,
  voucher,
  onClose,
  onSaved,
}: {
  open: boolean;
  voucher: Voucher | null;
  onClose: () => void;
  onSaved: (v: Voucher) => void;
}) {
  const queryClient = useQueryClient();
  const isEdit = !!voucher;
  const locked = voucher?.state === 'RUNNING';
  const [f, setF] = useState<FormValues>(defaults());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const original = voucher ? defaults(voucher) : null;

  useEffect(() => {
    if (open) {
      setF(defaults(voucher));
      setErrors({});
    }
  }, [open, voucher]);

  const set = <K extends keyof FormValues>(k: K, v: FormValues[K]) => setF((cur) => ({ ...cur, [k]: v }));
  const percent = f.discountType === 'PERCENT';
  /** Ô thời gian không đổi thì gửi lại đúng giá trị cũ (giữ giây) */
  const timeToIso = (field: 'startAt' | 'endAt', input: string) =>
    voucher && original && input === original[field] ? voucher[field] : vnInputToIso(input);

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (!locked) {
      if (!f.code) e.code = 'Vui lòng nhập mã voucher.';
      else if (f.code.length < L.codeMin || f.code.length > L.codeMax)
        e.code = `Mã dài từ ${L.codeMin} đến ${L.codeMax} ký tự.`;
      const n = f.name.trim().length;
      if (!n) e.name = 'Vui lòng nhập tên voucher.';
      else if (n < L.nameMin || n > L.nameMax) e.name = `Tên voucher dài từ ${L.nameMin} đến ${L.nameMax} ký tự.`;
      if (f.value === null) e.value = 'Vui lòng nhập mức giảm.';
      else if (percent && (f.value < 1 || f.value > L.percentMax)) e.value = `Giảm theo % từ 1 đến ${L.percentMax}.`;
      else if (!percent && f.value < L.amountMin) e.value = `Mức giảm ít nhất ${formatMoney(L.amountMin)}.`;
      else if (!percent && f.value > L.money) e.value = 'Mức giảm quá lớn.';
      if (percent) {
        if (f.maxDiscount === null) e.maxDiscount = 'Vui lòng nhập mức giảm tối đa.';
        else if (f.maxDiscount < L.maxDiscountMin) e.maxDiscount = `Giảm tối đa ít nhất ${formatMoney(L.maxDiscountMin)}.`;
        else if (f.maxDiscount > L.money) e.maxDiscount = 'Mức giảm tối đa quá lớn.';
      }
      if (f.minOrder !== null && f.minOrder > L.money) e.minOrder = 'Đơn tối thiểu quá lớn.';
      const startIso = vnInputToIso(f.startAt);
      if (!startIso) e.startAt = 'Vui lòng nhập thời gian bắt đầu (YYYY-MM-DD HH:mm).';
      else if (!(original && f.startAt === original.startAt) && new Date(startIso).getTime() < Date.now() - 60_000)
        e.startAt = 'Thời gian bắt đầu phải từ bây giờ trở đi.';
      if (f.perUserLimit === null || f.perUserLimit < 1) e.perUserLimit = 'Mỗi người dùng được ít nhất 1 lần.';
      else if (f.perUserLimit > L.quantityMax) e.perUserLimit = 'Số lần mỗi người quá lớn.';
    }
    const end = vnInputToIso(f.endAt);
    if (!end) e.endAt = 'Vui lòng nhập thời gian kết thúc (YYYY-MM-DD HH:mm).';
    else {
      const endMs = new Date(timeToIso('endAt', f.endAt) ?? end).getTime();
      const startIso = timeToIso('startAt', f.startAt);
      if (locked && voucher && endMs < new Date(voucher.endAt).getTime())
        e.endAt = 'Voucher đang diễn ra chỉ lùi được giờ kết thúc về sau.';
      else if (startIso) {
        const startMs = new Date(startIso).getTime();
        if (endMs <= startMs) e.endAt = 'Thời gian kết thúc phải sau lúc bắt đầu.';
        else if (endMs - startMs > PRODUCT_LIMITS.voucherMaxDays * DAY_MS)
          e.endAt = `Voucher chạy tối đa ${PRODUCT_LIMITS.voucherMaxDays} ngày.`;
      }
    }
    if (f.quantity === null || f.quantity < 1) e.quantity = 'Số lượt ít nhất là 1.';
    else if (f.quantity > L.quantityMax) e.quantity = `Số lượt tối đa ${formatNumber(L.quantityMax)}.`;
    else if (locked && voucher && f.quantity < voucher.quantity)
      e.quantity = `Voucher đang diễn ra chỉ tăng được số lượt (hiện ${voucher.quantity}).`;
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit() {
    if (!validate()) return;
    const body: VoucherInput =
      locked && voucher
        ? {
            // Đang chạy: gửi lại y nguyên các trường cũ, chỉ đổi giờ kết thúc và số lượt
            code: voucher.code,
            name: voucher.name,
            discountType: voucher.discountType,
            value: voucher.value,
            maxDiscount: voucher.maxDiscount,
            minOrder: voucher.minOrder,
            startAt: voucher.startAt,
            endAt: timeToIso('endAt', f.endAt)!,
            quantity: f.quantity!,
            perUserLimit: voucher.perUserLimit,
          }
        : {
            code: f.code.trim().toUpperCase(),
            name: f.name.trim(),
            discountType: f.discountType,
            value: f.value!,
            maxDiscount: percent ? f.maxDiscount : null,
            minOrder: f.minOrder ?? 0,
            startAt: timeToIso('startAt', f.startAt)!,
            endAt: timeToIso('endAt', f.endAt)!,
            quantity: f.quantity!,
            perUserLimit: f.perUserLimit ?? 1,
          };
    setBusy(true);
    try {
      const saved = await api<Voucher>(isEdit ? `${PATH}/${voucher!.id}` : PATH, {
        method: isEdit ? 'PUT' : 'POST',
        body,
      });
      await queryClient.invalidateQueries({ queryKey: KEY });
      notify(isEdit ? `Đã lưu voucher ${saved.code}.` : `Đã tạo voucher ${saved.code}.`);
      onSaved(saved);
      onClose();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.code === 'VOUCHER_CODE_TAKEN') return setErrors({ code: e.message });
        if (e.code === 'VOUCHER_STARTED' || e.code === 'VOUCHER_ENDED') {
          // Voucher vừa đổi trạng thái (tới giờ bắt đầu / kết thúc): tải lại danh sách
          notify(
            e.code === 'VOUCHER_STARTED'
              ? `${e.message} Voucher đang chạy chỉ lùi được giờ kết thúc và tăng số lượt.`
              : e.message,
          );
          void queryClient.invalidateQueries({ queryKey: KEY });
          onClose();
          return;
        }
        if (Object.keys(e.fields).length) return setErrors(e.fields);
      }
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }

  const lockHint = locked ? 'Voucher đang diễn ra nên không đổi được.' : undefined;

  return (
    <Sheet
      visible={open}
      onClose={() => !busy && onClose()}
      title={isEdit ? `Sửa voucher ${voucher!.code}` : 'Tạo voucher sàn'}
      footer={<Button title={isEdit ? 'Lưu' : 'Tạo voucher'} loading={busy} onPress={submit} />}
    >
      <View style={{ gap: 12 }}>
        <T variant="caption">Voucher sàn: sàn chịu phần tiền giảm, dùng được cho đơn của mọi shop.</T>
        {locked ? (
          <T color={colors.warning}>
            Voucher đang diễn ra: chỉ lùi được giờ kết thúc về sau và tăng tổng số lượt; các ô khác đã khóa.
          </T>
        ) : null}
        <Field
          label="Mã voucher *"
          value={f.code}
          editable={!locked}
          autoCapitalize="characters"
          maxLength={L.codeMax}
          placeholder="GIAM50K"
          // gõ chữ thường, có dấu cách: đổi ngay thành in hoa, bỏ ký tự lạ
          onChangeText={(v) => set('code', v.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          error={errors.code}
          hint={lockHint ?? `${L.codeMin}–${L.codeMax} chữ in hoa hoặc số, không trùng trên sàn.`}
        />
        <Field
          label="Tên voucher *"
          value={f.name}
          editable={!locked}
          maxLength={L.nameMax}
          onChangeText={(v) => set('name', v)}
          error={errors.name}
          hint={lockHint ?? 'Ví dụ: Giảm 50K cho đơn từ 500K.'}
        />
        <Row>
          <Chip label="Giảm số tiền" active={!percent} disabled={locked} onPress={() => set('discountType', 'AMOUNT')} />
          <Chip label="Giảm theo %" active={percent} disabled={locked} onPress={() => set('discountType', 'PERCENT')} />
        </Row>
        {percent ? (
          <Field
            label="Phần trăm giảm *"
            keyboardType="number-pad"
            editable={!locked}
            maxLength={2}
            value={f.value === null ? '' : String(f.value)}
            onChangeText={(t) => set('value', t.replace(/\D/g, '') ? Number(t.replace(/\D/g, '')) : null)}
            error={errors.value}
            hint={`1–${L.percentMax}%`}
          />
        ) : locked ? (
          <Field label="Số tiền giảm" value={formatMoney(f.value ?? 0)} editable={false} />
        ) : (
          <MoneyField
            label="Số tiền giảm *"
            value={f.value}
            onChange={(v) => set('value', v)}
            error={errors.value}
            hint={`Từ ${formatMoney(L.amountMin)}`}
          />
        )}
        {percent && !locked ? (
          <MoneyField
            label="Giảm tối đa *"
            value={f.maxDiscount}
            onChange={(v) => set('maxDiscount', v)}
            error={errors.maxDiscount}
            hint="Trần số tiền giảm"
          />
        ) : null}
        {!locked ? (
          <MoneyField
            label="Đơn tối thiểu"
            value={f.minOrder}
            onChange={(v) => set('minOrder', v)}
            error={errors.minOrder}
            hint="Tiền hàng; 0 = mọi đơn"
          />
        ) : null}
        <Field
          label="Bắt đầu * (YYYY-MM-DD HH:mm)"
          value={f.startAt}
          editable={!locked}
          onChangeText={(v) => set('startAt', v)}
          error={errors.startAt}
          hint={lockHint ?? 'Giờ Việt Nam, từ bây giờ trở đi.'}
        />
        <Field
          label="Kết thúc * (YYYY-MM-DD HH:mm)"
          value={f.endAt}
          onChangeText={(v) => set('endAt', v)}
          error={errors.endAt}
          hint={
            locked
              ? 'Chỉ lùi về sau giờ kết thúc hiện tại.'
              : `Sau lúc bắt đầu, dài tối đa ${PRODUCT_LIMITS.voucherMaxDays} ngày.`
          }
        />
        <Field
          label="Tổng số lượt *"
          keyboardType="number-pad"
          value={f.quantity === null ? '' : String(f.quantity)}
          onChangeText={(t) => set('quantity', t.replace(/\D/g, '') ? Number(t.replace(/\D/g, '')) : null)}
          error={errors.quantity}
          hint={
            locked
              ? `Chỉ tăng thêm (hiện ${formatNumber(voucher!.quantity)}).`
              : 'Số lần voucher được dùng trên toàn sàn.'
          }
        />
        <Field
          label="Mỗi người dùng tối đa *"
          keyboardType="number-pad"
          editable={!locked}
          value={f.perUserLimit === null ? '' : String(f.perUserLimit)}
          onChangeText={(t) => set('perUserLimit', t.replace(/\D/g, '') ? Number(t.replace(/\D/g, '')) : null)}
          error={errors.perUserLimit}
          hint={lockHint ?? 'Số lần một tài khoản được dùng.'}
        />
      </View>
    </Sheet>
  );
}
