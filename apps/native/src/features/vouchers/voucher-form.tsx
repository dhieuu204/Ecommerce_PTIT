/**
 * Phần dùng chung của voucher shop (Kênh người bán, /shops/me/vouchers) và voucher sàn (quản trị,
 * /admin/vouchers): hai API cùng dạng body (VoucherDto của marketplace-service) nên chung form, số đếm tab,
 * nút kết thúc/xóa và thẻ voucher. Nơi gọi chỉ truyền đường dẫn API và khóa cache.
 */
import { useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  confirm,
  Field,
  notify,
  notifyError,
  Row,
  Sheet,
  T,
} from '@/components/ui';
import { NumberField, RadioRow } from '@/features/seller/ui';
import { ApiError, api } from '@/lib/api';
import type { DiscountType, Voucher, VoucherInput, VoucherState } from '@/lib/catalog-types';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { PRODUCT_LIMITS } from '@/lib/product-limits';
import type { Page } from '@/lib/types';
import { isoToVnText, nowVnText, vnTextToIso } from '@/lib/vn-time';
import { colors, radius, space } from '@/theme';
import {
  discountShort,
  discountText,
  minOrderText,
  VOUCHER_LIMITS as L,
  VOUCHER_STATE,
  type VoucherTab,
} from './labels';

const DAY_MS = 86_400_000;

/** Số voucher của từng tab (lấy trang 1 với 1 dòng để đọc total) */
export function useVoucherCounts(queryKey: QueryKey, path: string) {
  return useQuery({
    queryKey: [...queryKey, 'counts'],
    queryFn: async () => {
      const count = (state?: VoucherState) =>
        api<Page<Voucher>>(path, { query: { state, page: 1, pageSize: 1 } }).then((r) => r.total);
      const [RUNNING, UPCOMING, ENDED, ALL] = await Promise.all([
        count('RUNNING'),
        count('UPCOMING'),
        count('ENDED'),
        count(),
      ]);
      return { RUNNING, UPCOMING, ENDED, ALL } as Record<VoucherTab, number>;
    },
  });
}

/** Kết thúc ngay (POST {path}/{id}/end) hoặc xóa voucher chưa bắt đầu (DELETE {path}/{id}), có hỏi lại */
export function useVoucherActions(queryKey: QueryKey, path: string) {
  const queryClient = useQueryClient();
  return async function run(action: 'end' | 'delete', v: Voucher) {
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
        await api(`${path}/${v.id}/end`, { method: 'POST' });
        notify(`Đã kết thúc voucher ${v.code}.`);
      } else {
        await api(`${path}/${v.id}`, { method: 'DELETE' });
        notify(`Đã xóa voucher ${v.code}.`);
      }
    } catch (e) {
      notifyError(e);
    } finally {
      void queryClient.invalidateQueries({ queryKey });
    }
  };
}

/** Vé voucher: cuống bên trái (mức giảm), thông tin và nút bên phải */
export function VoucherTicket({
  v,
  onEdit,
  onEnd,
  onDelete,
}: {
  v: Voucher;
  onEdit: () => void;
  onEnd: () => void;
  onDelete: () => void;
}) {
  const st = VOUCHER_STATE[v.state];
  const left = Math.max(0, v.quantity - v.usedCount);
  return (
    <Card style={{ padding: 0, flexDirection: 'row', overflow: 'hidden' }}>
      <View
        style={{
          width: 86,
          backgroundColor: v.state === 'ENDED' ? colors.faint : colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          padding: space.sm,
        }}
      >
        <T variant="title" color={colors.onPrimary}>
          {discountShort(v)}
        </T>
        <T variant="caption" color={colors.onPrimary} center>
          giảm
        </T>
      </View>
      <View style={{ flex: 1, padding: 10, gap: 3 }}>
        <Row between>
          <T bold>{v.code}</T>
          <Badge label={st.label} tone={st.tone} />
        </Row>
        <T numberOfLines={2}>{v.name}</T>
        <T variant="caption">
          {discountText(v)} · {minOrderText(v.minOrder)}
        </T>
        <T variant="caption">
          {formatDateTime(v.startAt)} → {formatDateTime(v.endAt)}
        </T>
        <T variant="caption">
          Đã dùng {formatNumber(v.usedCount)}/{formatNumber(v.quantity)} · còn {formatNumber(left)}{' '}
          · mỗi người {v.perUserLimit} lần
        </T>
        {v.state !== 'ENDED' ? (
          <Row gap={6} style={{ marginTop: 4 }}>
            <Button small variant="secondary" icon="create-outline" title="Sửa" onPress={onEdit} />
            <Button small variant="ghost" icon="ban-outline" title="Kết thúc" onPress={onEnd} />
            {v.state === 'UPCOMING' ? (
              <Button small variant="ghost" icon="trash-outline" title="Xóa" onPress={onDelete} />
            ) : null}
          </Row>
        ) : null}
      </View>
    </Card>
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
      startAt: isoToVnText(v.startAt),
      endAt: isoToVnText(v.endAt),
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
    startAt: nowVnText(10),
    endAt: nowVnText(10 + 30 * 24 * 60),
    quantity: 100,
    perUserLimit: 1,
  };
}

/**
 * Tạo / sửa voucher (VCH-01). Voucher đang diễn ra chỉ lùi được giờ kết thúc và tăng số lượt (các ô khác khóa).
 * Thời gian nhập dạng "DD/MM/YYYY HH:mm" theo giờ Việt Nam. `platform`: voucher sàn (chữ hướng dẫn khác).
 */
export function VoucherFormSheet({
  open,
  voucher,
  path,
  queryKey,
  platform = false,
  onClose,
  onSaved,
}: {
  open: boolean;
  voucher: Voucher | null;
  /** POST {path}, PUT {path}/{id} */
  path: string;
  /** Khóa cache của danh sách, tải lại sau khi lưu */
  queryKey: QueryKey;
  platform?: boolean;
  onClose: () => void;
  onSaved: (v: Voucher) => void;
}) {
  const queryClient = useQueryClient();
  const isEdit = !!voucher;
  const locked = voucher?.state === 'RUNNING';
  const [f, setF] = useState<FormValues>(defaults(voucher));
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setF(defaults(voucher));
      setErrors({});
    }
  }, [open, voucher]);

  const original = voucher ? defaults(voucher) : null;
  const set = <K extends keyof FormValues>(k: K, v: FormValues[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  /** Ô thời gian không đổi thì gửi lại đúng giá trị cũ (giữ giây, mili giây) */
  const timeToIso = (field: 'startAt' | 'endAt', input: string) =>
    voucher && original && input === original[field] ? voucher[field] : vnTextToIso(input);
  const percent = f.discountType === 'PERCENT';

  function validate() {
    const e: typeof errors = {};
    if (!locked) {
      const code = f.code.trim().toUpperCase();
      if (!code) e.code = 'Vui lòng nhập mã voucher.';
      else if (!/^[A-Z0-9]+$/.test(code)) e.code = 'Mã chỉ gồm chữ in hoa và số, không dấu.';
      else if (code.length < L.codeMin || code.length > L.codeMax)
        e.code = `Mã dài từ ${L.codeMin} đến ${L.codeMax} ký tự.`;
      const n = f.name.trim().length;
      if (!n) e.name = 'Vui lòng nhập tên voucher.';
      else if (n < L.nameMin || n > L.nameMax)
        e.name = `Tên voucher dài từ ${L.nameMin} đến ${L.nameMax} ký tự.`;
      if (f.value === null) e.value = 'Vui lòng nhập mức giảm.';
      else if (percent && (f.value < 1 || f.value > L.percentMax))
        e.value = `Giảm theo % từ 1 đến ${L.percentMax}.`;
      else if (!percent && f.value < L.amountMin)
        e.value = `Mức giảm ít nhất ${formatMoney(L.amountMin)}.`;
      else if (!percent && f.value > L.money) e.value = 'Mức giảm quá lớn.';
      if (percent) {
        if (f.maxDiscount === null) e.maxDiscount = 'Vui lòng nhập mức giảm tối đa.';
        else if (f.maxDiscount < L.maxDiscountMin)
          e.maxDiscount = `Giảm tối đa ít nhất ${formatMoney(L.maxDiscountMin)}.`;
        else if (f.maxDiscount > L.money) e.maxDiscount = 'Mức giảm tối đa quá lớn.';
      }
      if ((f.minOrder ?? 0) > L.money) e.minOrder = 'Giá trị đơn tối thiểu quá lớn.';
      const startIso = vnTextToIso(f.startAt);
      if (!startIso) e.startAt = 'Vui lòng nhập thời gian bắt đầu dạng DD/MM/YYYY HH:mm.';
      else if (
        !(original && f.startAt === original.startAt) &&
        new Date(startIso).getTime() < Date.now() - 60_000
      )
        e.startAt = 'Thời gian bắt đầu phải từ bây giờ trở đi.';
      if (f.perUserLimit === null || f.perUserLimit < 1)
        e.perUserLimit = 'Mỗi người dùng được ít nhất 1 lần.';
      else if (f.perUserLimit > L.quantityMax) e.perUserLimit = 'Số lần mỗi người quá lớn.';
    }
    const end = vnTextToIso(f.endAt);
    if (!end) e.endAt = 'Vui lòng nhập thời gian kết thúc dạng DD/MM/YYYY HH:mm.';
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
    else if (f.quantity > L.quantityMax)
      e.quantity = `Số lượt tối đa ${formatNumber(L.quantityMax)}.`;
    else if (locked && voucher && f.quantity < voucher.quantity)
      e.quantity = `Voucher đang diễn ra chỉ tăng được số lượt (hiện ${voucher.quantity}).`;
    return e;
  }

  async function submit() {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: VoucherInput = locked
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
      const saved = await api<Voucher>(isEdit ? `${path}/${voucher.id}` : path, {
        method: isEdit ? 'PUT' : 'POST',
        body,
      });
      await queryClient.invalidateQueries({ queryKey });
      notify(isEdit ? `Đã lưu voucher ${saved.code}.` : `Đã tạo voucher ${saved.code}.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'VOUCHER_CODE_TAKEN') {
          setErrors({ code: err.message });
          return;
        }
        if (err.code === 'VOUCHER_STARTED' || err.code === 'VOUCHER_ENDED') {
          // Voucher vừa đổi trạng thái (tới giờ bắt đầu / kết thúc): tải lại danh sách
          notify(
            err.code === 'VOUCHER_STARTED'
              ? `${err.message} Voucher đang chạy chỉ lùi được giờ kết thúc và tăng số lượt.`
              : err.message,
          );
          void queryClient.invalidateQueries({ queryKey });
          onClose();
          return;
        }
        if (Object.keys(err.fields).length) {
          setErrors(err.fields as typeof errors);
          return;
        }
      }
      notifyError(err);
    } finally {
      setBusy(false);
    }
  }

  const lockHint = locked ? 'Voucher đang diễn ra nên không đổi được.' : undefined;
  return (
    <Sheet
      visible={open}
      onClose={() => !busy && onClose()}
      title={isEdit ? `Sửa voucher ${voucher.code}` : platform ? 'Tạo voucher sàn' : 'Tạo voucher'}
      footer={
        <Button title={isEdit ? 'Lưu voucher' : 'Tạo voucher'} loading={busy} onPress={submit} />
      }
    >
      <View style={{ gap: space.md }}>
        {platform ? (
          <T variant="caption">
            Voucher sàn: sàn chịu phần tiền giảm, dùng được cho đơn của mọi shop.
          </T>
        ) : null}
        {locked ? (
          <View
            style={{ backgroundColor: colors.warningSoft, padding: 10, borderRadius: radius.md }}
          >
            <T>
              Voucher đang diễn ra: chỉ lùi được giờ kết thúc về sau và tăng tổng số lượt; các ô
              khác đã khóa.
            </T>
          </View>
        ) : null}
        <Field
          label="Mã voucher *"
          value={f.code}
          autoCapitalize="characters"
          maxLength={L.codeMax}
          editable={!locked}
          placeholder={platform ? 'Ví dụ: GIAM50K' : 'Ví dụ: SHOP50K'}
          // Gõ chữ thường, có dấu cách: đổi ngay thành in hoa, bỏ ký tự lạ
          onChangeText={(t) => set('code', t.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          error={errors.code}
          hint={
            lockHint ??
            `${L.codeMin}–${L.codeMax} chữ in hoa hoặc số, không dấu${platform ? ', không trùng trên sàn' : ''}.`
          }
        />
        <Field
          label="Tên voucher *"
          value={f.name}
          maxLength={L.nameMax}
          editable={!locked}
          placeholder="Ví dụ: Giảm 50.000đ cho đơn từ 500.000đ"
          onChangeText={(t) => set('name', t)}
          error={errors.name}
          hint={lockHint}
        />
        <T variant="label">Loại giảm</T>
        <Row gap={space.sm}>
          <View style={{ flex: 1 }}>
            <RadioRow
              selected={f.discountType === 'AMOUNT'}
              onPress={() => !locked && set('discountType', 'AMOUNT')}
              title="Số tiền"
            />
          </View>
          <View style={{ flex: 1 }}>
            <RadioRow
              selected={percent}
              onPress={() => !locked && set('discountType', 'PERCENT')}
              title="Theo %"
            />
          </View>
        </Row>
        {platform && (
          // VCH-04: mã miễn phí vận chuyển chỉ có ở voucher sàn (sàn chịu phí ship)
          <RadioRow
            selected={f.discountType === 'SHIPPING'}
            onPress={() => !locked && set('discountType', 'SHIPPING')}
            title="Miễn phí vận chuyển"
          />
        )}
        <NumberField
          label={f.discountType === 'SHIPPING' ? 'Giảm phí vận chuyển tối đa *' : 'Mức giảm *'}
          suffix={percent ? '%' : 'đ'}
          value={f.value}
          maxDigits={percent ? 2 : 10}
          editable={!locked}
          onChange={(v) => set('value', v)}
          error={errors.value}
          hint={percent ? `1–${L.percentMax}%` : `Từ ${formatMoney(L.amountMin)}`}
        />
        {percent ? (
          <NumberField
            label="Giảm tối đa *"
            suffix="đ"
            value={f.maxDiscount}
            editable={!locked}
            onChange={(v) => set('maxDiscount', v)}
            error={errors.maxDiscount}
            hint="Trần số tiền giảm."
          />
        ) : null}
        <NumberField
          label="Đơn tối thiểu"
          suffix="đ"
          value={f.minOrder}
          editable={!locked}
          onChange={(v) => set('minOrder', v)}
          error={errors.minOrder}
          hint="Tiền hàng; 0 = mọi đơn hàng."
        />
        <Field
          label="Bắt đầu *"
          value={f.startAt}
          editable={!locked}
          placeholder="DD/MM/YYYY HH:mm"
          keyboardType="numbers-and-punctuation"
          onChangeText={(t) => set('startAt', t)}
          error={errors.startAt}
          hint={lockHint ?? 'Giờ Việt Nam, từ bây giờ trở đi.'}
        />
        <Field
          label="Kết thúc *"
          value={f.endAt}
          placeholder="DD/MM/YYYY HH:mm"
          keyboardType="numbers-and-punctuation"
          onChangeText={(t) => set('endAt', t)}
          error={errors.endAt}
          hint={
            locked
              ? 'Chỉ lùi về sau giờ kết thúc hiện tại.'
              : `Sau lúc bắt đầu, dài tối đa ${PRODUCT_LIMITS.voucherMaxDays} ngày.`
          }
        />
        <NumberField
          label="Tổng số lượt *"
          value={f.quantity}
          maxDigits={7}
          onChange={(v) => set('quantity', v)}
          error={errors.quantity}
          hint={
            locked
              ? `Chỉ tăng thêm (hiện ${formatNumber(voucher.quantity)}).`
              : platform
                ? 'Số lần voucher được dùng trên toàn sàn.'
                : undefined
          }
        />
        <NumberField
          label="Mỗi người dùng được *"
          suffix="lần"
          value={f.perUserLimit}
          maxDigits={7}
          editable={!locked}
          onChange={(v) => set('perUserLimit', v)}
          error={errors.perUserLimit}
          hint={lockHint ?? 'Số lần một tài khoản được dùng.'}
        />
      </View>
    </Sheet>
  );
}
