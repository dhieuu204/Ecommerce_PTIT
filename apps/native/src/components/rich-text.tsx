/**
 * Nội dung admin soạn (khối chữ trang chủ), giống apps/web/src/components/rich-text.tsx: định dạng đơn giản, không
 * chạy HTML. Link trong sàn mở màn hình của app; link ngoài (đã lọc bằng safeHref: chỉ https, mailto, tel) mở bằng
 * ứng dụng của máy.
 */
import { Linking, View } from 'react-native';
import { T } from '@/components/ui';
import { useApprovalConfig, useMarketConfig, usePaymentConfig } from '@/hooks/use-public-config';
import { BRAND } from '@/lib/brand';
import { formatMoney } from '@/lib/format';
import { fillVariables, parseRichText, type Inline, type RichTextValues } from '@/lib/rich-text';
import { openSiteLink } from '@/lib/site-link';
import { colors, space } from '@/theme';

/** Phần vạn → "5%" */
const ratePercent = (x100: number) =>
  `${(x100 / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`;

/** Giá trị các biến {{…}} lấy từ cấu hình đang dùng (như usePolicyValues của web) */
function usePolicyValues(): RichTextValues {
  const market = useMarketConfig()?.settings;
  const payment = usePaymentConfig()?.settings;
  const approval = useApprovalConfig()?.settings;
  return {
    ten_san: BRAND,
    ...(payment && {
      phi_san: ratePercent(payment.platform_fee_percent_x100),
      rut_toi_thieu: formatMoney(payment.withdraw_min_amount),
    }),
    ...(approval && { han_kiem_tra_don: `${approval.review_timeout_hours} giờ` }),
    ...(market && {
      han_thanh_toan: `${market.payment_minutes} phút`,
      han_xac_nhan: `${market.confirm_hours} giờ`,
      han_ban_giao: `${market.handover_hours} giờ`,
      han_tra_hang: `${market.complete_days} ngày`,
      han_shop_tra_loi: `${market.return_response_hours} giờ`,
      han_gui_tra: `${market.return_ship_days} ngày`,
      han_kiem_hang: `${market.return_inspect_hours} giờ`,
      han_khieu_nai: `${market.return_dispute_hours} giờ`,
      han_danh_gia: `${market.review_days} ngày`,
    }),
  };
}

function openHref(href: string) {
  if (href.startsWith('/')) openSiteLink(href);
  else void Linking.openURL(href).catch(() => undefined);
}

function Inlines({ items }: { items: Inline[] }) {
  return items.map((x, i) => {
    if (x.kind === 'bold') {
      return (
        <T key={i} bold style={{ color: colors.heading }}>
          {x.text}
        </T>
      );
    }
    if (x.kind === 'link') {
      return (
        <T key={i} color={colors.primary} bold onPress={() => openHref(x.href)}>
          {x.text}
        </T>
      );
    }
    return x.text;
  });
}

export function RichText({ text }: { text: string }) {
  const values = usePolicyValues();
  return (
    <View style={{ gap: space.sm }}>
      {parseRichText(fillVariables(text, values)).map((b, i) => {
        switch (b.kind) {
          case 'h2':
          case 'h3':
            return (
              <T key={i} variant={b.kind === 'h2' ? 'subtitle' : 'label'}>
                <Inlines items={b.inlines} />
              </T>
            );
          case 'ul':
          case 'ol':
            return (
              <View key={i} style={{ gap: 4 }}>
                {b.items.map((item, j) => (
                  <View key={j} style={{ flexDirection: 'row', gap: 6 }}>
                    <T style={{ lineHeight: 21 }}>{b.kind === 'ul' ? '•' : `${j + 1}.`}</T>
                    <T style={{ flex: 1, lineHeight: 21 }}>
                      <Inlines items={item} />
                    </T>
                  </View>
                ))}
              </View>
            );
          default:
            return (
              <T key={i} style={{ lineHeight: 21 }}>
                {b.lines.map((line, j) => (
                  <T key={j}>
                    {j > 0 ? '\n' : ''}
                    <Inlines items={line} />
                  </T>
                ))}
              </T>
            );
        }
      })}
    </View>
  );
}
