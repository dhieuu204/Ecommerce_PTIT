/**
 * Chọn voucher ở trang đặt hàng (của một shop, hoặc voucher sàn). Voucher chưa đủ điều kiện vẫn hiện, mờ và
 * ghi lý do. Voucher sàn có thêm ô nhập mã. Mã chưa có trong kho voucher (VCH-05) có nút "Lưu và dùng" (đủ điều
 * kiện: áp ngay, máy chủ tự lưu) hoặc "Lưu" (để dùng sau). Giống VoucherDialog của web (pages/checkout/checkout-parts.tsx).
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Field, notify, notifyError, Row, Sheet, T } from '@/components/ui';
import { API, api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import type { VoucherOption } from '@/lib/order-types';
import { colors, radius, space } from '@/theme';
import { MY_VOUCHERS_KEY, SAVED_VOUCHER_IDS_KEY } from './vouchers';
import { discountText } from '@/features/vouchers/labels';

export function VoucherSheet({
  visible,
  onClose,
  title,
  options,
  current,
  allowCode,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  options: VoucherOption[];
  current: string | null;
  allowCode?: boolean;
  onPick: (code: string | null) => void;
}) {
  const [picked, setPicked] = useState<string | null>(current);
  const [code, setCode] = useState('');
  useEffect(() => {
    if (visible) {
      setPicked(current);
      setCode('');
    }
  }, [visible, current]);
  const apply = (value: string | null) => {
    onPick(value);
    onClose();
  };
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <Row>
          <Button title="Không dùng voucher" variant="secondary" flex onPress={() => apply(null)} />
          <Button
            title="Xác nhận"
            flex
            disabled={!picked}
            onPress={() => picked && apply(picked)}
          />
        </Row>
      }
    >
      <View style={{ gap: space.sm }}>
        <T variant="caption">Mỗi đơn chỉ áp được một mã.</T>
        {allowCode ? (
          <Row>
            <Field
              style={{ flex: 1 }}
              value={code}
              onChangeText={(t) => setCode(t.toUpperCase())}
              placeholder="Nhập mã voucher"
              autoCapitalize="characters"
              maxLength={20}
            />
            <Button
              title="Áp dụng"
              disabled={!code.trim()}
              onPress={() => apply(code.trim().toUpperCase())}
            />
          </Row>
        ) : null}
        {options.length === 0 ? <T muted>Hiện chưa có voucher nào.</T> : null}
        {options.map((v) => {
          const on = picked === v.code;
          return (
            <Pressable
              key={v.code}
              disabled={!v.eligible || !v.saved}
              onPress={() => setPicked(v.code)}
              style={{
                borderWidth: 1,
                borderColor: on ? colors.primary : colors.border,
                backgroundColor: on ? colors.primarySoft : colors.card,
                borderRadius: radius.md,
                padding: space.sm,
                gap: 2,
                opacity: v.eligible || !v.saved ? 1 : 0.5,
              }}
            >
              <Row between>
                <T bold>{v.code}</T>
                {v.eligible && v.discount > 0 ? (
                  <T bold color={colors.primary}>
                    -{formatMoney(v.discount)}
                  </T>
                ) : null}
              </Row>
              <T variant="caption">{v.name}</T>
              <T variant="caption">
                {discountText(v)} · Đơn từ {formatMoney(v.minOrder)} · HSD {formatDate(v.endAt)}
              </T>
              {!v.eligible && v.reason ? (
                <T variant="caption" color={colors.danger}>
                  {v.reason}
                </T>
              ) : null}
              {!v.saved ? (
                v.eligible ? (
                  <Button small title="Lưu và dùng" onPress={() => apply(v.code)} />
                ) : (
                  <SaveForLater code={v.code} />
                )
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

/** Lưu mã chưa đủ điều kiện vào kho để dùng sau (VCH-05); lưu xong tính lại bản xem trước đơn */
function SaveForLater({ code }: { code: string }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api(`${API.market}/me/vouchers`, { method: 'POST', body: { code } });
      notify(`Đã lưu mã ${code} vào kho voucher.`);
      void qc.invalidateQueries({ queryKey: SAVED_VOUCHER_IDS_KEY });
      void qc.invalidateQueries({ queryKey: MY_VOUCHERS_KEY });
      await qc.invalidateQueries({ queryKey: ['shopping', 'checkout'] });
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button small variant="secondary" title="Lưu" loading={busy} onPress={() => void save()} />
  );
}
