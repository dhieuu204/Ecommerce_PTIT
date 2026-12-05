/**
 * Nút "Lấy link tiếp thị" (P7, AFF-03), như AffiliateLinkButton của web: chỉ hiện cho cộng tác viên đang hoạt
 * động, không hiện với hàng của shop mình. Link sản phẩm cần sản phẩm có bật hoa hồng; link shop thì không.
 */
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons, notify, T } from '@/components/ui';
import { useMyShop } from '@/hooks/use-my-shop';
import { affiliateLink } from '@/lib/affiliate-link';
import { formatMoney, ratePercent } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { useMyAffiliate } from './hooks';

/** Sao chép vào bộ nhớ tạm; không được thì báo để người dùng tự chép */
export async function copyText(text: string, done: string): Promise<boolean> {
  try {
    await Clipboard.setStringAsync(text);
    notify(done);
    return true;
  } catch {
    notify(`Chưa sao chép được, bạn chép thủ công nhé: ${text}`);
    return false;
  }
}

/** Đánh dấu "đã chép" trong 2 giây */
export function useCopied<K>() {
  const [copied, setCopied] = useState<K | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const mark = (k: K) => {
    setCopied(k);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2000);
  };
  return { copied, mark };
}

export function AffiliateLinkButton({
  target,
  shopId,
  rate,
  price,
}: {
  target: { productId: string } | { shopId: string };
  shopId: string;
  /** Hoa hồng của sản phẩm (link sản phẩm); undefined với link shop */
  rate?: number | null;
  /** Giá thấp nhất, để ước tính hoa hồng mỗi sản phẩm */
  price?: number;
}) {
  const me = useMyAffiliate();
  const shop = useMyShop();
  const { copied, mark } = useCopied<true>();
  const code = me.data?.status === 'ACTIVE' ? me.data.affiliate?.code : null;
  const isProduct = 'productId' in target;
  if (!code || shop.data?.shop?.id === shopId || (isProduct && !rate)) return null;

  const copy = async () => {
    if (await copyText(affiliateLink(code, target), 'Đã sao chép link tiếp thị.')) mark(true);
  };
  return (
    <Pressable
      onPress={() => void copy()}
      accessibilityRole="button"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: colors.primary,
        backgroundColor: colors.primarySoft,
        borderRadius: radius.md,
        padding: space.sm,
      }}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: radius.round,
          backgroundColor: colors.card,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={copied ? 'checkmark' : 'link'} size={18} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <T bold color={colors.primary}>
          {isProduct ? 'Lấy link tiếp thị' : 'Lấy link shop'}
          {rate ? ` · Hoa hồng ${ratePercent(rate)}` : ''}
        </T>
        <T variant="caption">
          {isProduct && rate && price
            ? `Khoảng ${formatMoney(Math.floor((price * rate) / 10_000))} mỗi sản phẩm bán được qua link`
            : 'Mọi sản phẩm có hoa hồng của shop đều được tính cho bạn'}
        </T>
      </View>
    </Pressable>
  );
}
