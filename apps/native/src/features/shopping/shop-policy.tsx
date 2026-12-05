/** Shop tạm nghỉ (SHP-09) và miễn phí vận chuyển của shop (SHP-10), như apps/web/src/components/catalog/shop-policy.tsx */
import { View } from 'react-native';
import { Ionicons, T } from '@/components/ui';
import type { FreeShipView, VacationView } from '@/lib/catalog-types';
import { formatDate, formatMoney } from '@/lib/format';
import { colors, radius, space } from '@/theme';

/** "Miễn phí vận chuyển đơn từ 300.000đ, tối đa 30.000đ" */
export function freeShipText(f: FreeShipView): string {
  const from = f.minOrder > 0 ? ` đơn từ ${formatMoney(f.minOrder)}` : '';
  return `Miễn phí vận chuyển${from}${f.max === null ? '' : `, tối đa ${formatMoney(f.max)}`}`;
}

export function FreeShipLine({ freeShip }: { freeShip: FreeShipView | null }) {
  if (!freeShip) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Ionicons name="car-outline" size={16} color={colors.success} />
      <T variant="caption" color={colors.success} style={{ flex: 1 }}>
        {freeShipText(freeShip)}
      </T>
    </View>
  );
}

/** Báo shop đang tạm nghỉ, kèm lời nhắn và ngày bán lại */
export function VacationNotice({ vacation }: { vacation: VacationView | null }) {
  if (!vacation) return null;
  return (
    <View
      accessibilityRole="summary"
      style={{
        flexDirection: 'row',
        gap: space.sm,
        backgroundColor: colors.warningSoft,
        borderRadius: radius.md,
        padding: space.md,
      }}
    >
      <Ionicons name="pause-circle-outline" size={18} color={colors.warning} />
      <T style={{ flex: 1, fontSize: 13 }}>
        <T bold style={{ fontSize: 13 }}>
          Shop đang tạm nghỉ{vacation.until ? `, bán lại từ ${formatDate(vacation.until)}` : ''}.
        </T>{' '}
        {vacation.note ?? 'Bạn vẫn xem hàng và nhắn tin được.'}
      </T>
    </View>
  );
}

/** Nhãn "Chính hãng" sàn gắn cho shop (SHP-05) */
export function OfficialBadge() {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
        backgroundColor: colors.successSoft,
        borderRadius: radius.sm - 2,
        paddingHorizontal: 5,
        paddingVertical: 1,
      }}
    >
      <Ionicons name="shield-checkmark" size={11} color={colors.success} />
      <T bold color={colors.success} style={{ fontSize: 10.5 }}>
        Chính hãng
      </T>
    </View>
  );
}
