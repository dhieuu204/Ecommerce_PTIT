import { View } from 'react-native';
import { InfoRow, T } from '@/components/ui';
import { maskAccount } from '@/lib/format';
import type { ApplicationView, ShopView } from '@/lib/types';

/** Tóm tắt thông tin shop đã nộp / đang dùng. Số tài khoản chỉ hiện 4 số cuối. */
export function ShopSummary({ shop }: { shop: ShopView }) {
  return (
    <View style={{ gap: 8 }}>
      <InfoRow label="Tên shop" value={shop.name ?? '—'} bold />
      <View style={{ gap: 2 }}>
        <T muted>Mô tả</T>
        <T>{shop.description || '—'}</T>
      </View>
      <InfoRow label="Số điện thoại shop" value={shop.phone ?? '—'} />
      <View style={{ gap: 2 }}>
        <T muted>Địa chỉ lấy hàng</T>
        <T>{shop.pickupAddress?.fullText ?? '—'}</T>
      </View>
      <View style={{ gap: 2 }}>
        <T muted>Tài khoản nhận tiền</T>
        <T>
          {shop.bankAccount
            ? `${shop.bankAccount.bankName} · ${maskAccount(shop.bankAccount.accountNumber)} · ${shop.bankAccount.accountName}`
            : '—'}
        </T>
      </View>
    </View>
  );
}

/** Nội dung yêu cầu đổi thông tin: "tên shop → An Phát Mobile; tài khoản → Vietcombank ****5667" */
export function describeChange(change: ApplicationView['change']): string {
  if (!change) return 'thông tin shop';
  const parts: string[] = [];
  if (change.fields.includes('name')) parts.push(`tên shop thành "${change.name ?? ''}"`);
  if (change.fields.includes('bankAccount') && change.bankAccount) {
    parts.push(
      `tài khoản nhận tiền thành ${change.bankAccount.bankName} ${maskAccount(change.bankAccount.accountNumber)}`,
    );
  }
  return parts.join(' và ') || 'thông tin shop';
}

/** Tên chủ tài khoản như trên thẻ: viết hoa, bỏ dấu ("Nguyễn Văn An" → "NGUYEN VAN AN") */
export function toCardName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase();
}
