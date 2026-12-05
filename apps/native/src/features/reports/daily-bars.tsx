/** Biểu đồ cột theo ngày vẽ bằng View (không thêm thư viện biểu đồ): báo cáo shop, tổng quan cộng tác viên */
import { View } from 'react-native';
import { EmptyState, Row, T } from '@/components/ui';
import { dayLabel } from '@/lib/vn-time';
import { colors } from '@/theme';

/** Tiền gọn: 1.250.000 → "1,3tr" */
export function compactMoney(vnd: number): string {
  const fmt = (n: number) => n.toFixed(1).replace('.', ',').replace(',0', '');
  const abs = Math.abs(vnd);
  if (abs >= 1e9) return `${fmt(vnd / 1e9)} tỷ`;
  if (abs >= 1e6) return `${fmt(vnd / 1e6)}tr`;
  if (abs >= 1e3) return `${fmt(vnd / 1e3)}k`;
  return String(vnd);
}

/** Biểu đồ cột đơn giản bằng View: mỗi ngày một cột, nhãn ngày thưa dần khi nhiều ngày */
export function DailyBars({
  points,
  format = compactMoney,
  emptyText,
}: {
  points: Array<{ date: string; value: number }>;
  /** Cách ghi số ở dòng "Cao nhất"; mặc định tiền gọn */
  format?: (v: number) => string;
  emptyText?: string;
}) {
  const max = Math.max(1, ...points.map((p) => p.value));
  if (points.every((p) => p.value === 0)) {
    return <EmptyState icon="bar-chart-outline" title="Chưa có số liệu" description={emptyText} />;
  }
  const labelEvery = Math.max(1, Math.ceil(points.length / 6));
  const best = points.reduce((a, b) => (b.value > a.value ? b : a));
  return (
    <View style={{ gap: 6 }}>
      <T variant="caption">
        Cao nhất {format(best.value)} ngày {dayLabel(best.date)}
      </T>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          height: 120,
          gap: points.length > 45 ? 0.5 : 2,
        }}
      >
        {points.map((p) => (
          <View
            key={p.date}
            style={{
              flex: 1,
              height: `${Math.max(p.value > 0 ? 3 : 0, (p.value / max) * 100)}%`,
              backgroundColor: colors.primary,
            }}
          />
        ))}
      </View>
      <Row between>
        {points
          .filter((_, i) => i % labelEvery === 0)
          .map((p) => (
            <T key={p.date} variant="caption" style={{ fontSize: 10 }}>
              {dayLabel(p.date)}
            </T>
          ))}
      </Row>
    </View>
  );
}
