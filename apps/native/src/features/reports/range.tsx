/**
 * Khoảng ngày của trang Báo cáo (Kênh người bán và quản trị), giống apps/web/src/components/reports
 * (report-format.ts, use-report-params.ts): nút nhanh 7/30/90 ngày, hai ô ngày "DD/MM/YYYY" theo giờ Việt Nam.
 * Ô hợp lệ thì áp dụng ngay; khoảng gửi API là { from, to } dạng YYYY-MM-DD.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { Chip, Field, Row, T } from '@/components/ui';
import { addDays, fullDayLabel, parseDay, rangeDays, vnToday } from '@/lib/vn-time';
import { colors, space } from '@/theme';

/** Khớp REPORT_MAX_DAYS của marketplace-service và payment-service (báo INVALID_RANGE khi dài hơn) */
export const MAX_RANGE_DAYS = 366;
export const RANGE_PRESETS = [7, 30, 90] as const;

export function useReportRange() {
  const today = vnToday();
  const [range, setRange] = useState({ from: addDays(today, -29), to: today });
  const [fromText, setFromText] = useState(fullDayLabel(range.from));
  const [toText, setToText] = useState(fullDayLabel(range.to));

  const fromParsed = parseDay(fromText);
  const toParsed = parseDay(toText);
  const error =
    !fromParsed || !toParsed
      ? 'Nhập ngày dạng DD/MM/YYYY.'
      : fromParsed > toParsed
        ? 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.'
        : toParsed > today
          ? 'Ngày kết thúc không được sau hôm nay.'
          : rangeDays(fromParsed, toParsed) > MAX_RANGE_DAYS
            ? `Khoảng ngày dài tối đa ${MAX_RANGE_DAYS} ngày.`
            : null;
  // Ô ngày hợp lệ thì áp dụng ngay
  if (!error && (fromParsed !== range.from || toParsed !== range.to)) {
    setRange({ from: fromParsed!, to: toParsed! });
  }
  const preset =
    range.to === today
      ? RANGE_PRESETS.find((n) => range.from === addDays(today, -(n - 1)))
      : undefined;
  const applyPreset = (days: number) => {
    const r = { from: addDays(today, -(days - 1)), to: today };
    setRange(r);
    setFromText(fullDayLabel(r.from));
    setToText(fullDayLabel(r.to));
  };
  return { range, error, preset, applyPreset, fromText, setFromText, toText, setToText };
}

/** Nút nhanh và hai ô ngày; dưới cùng là lỗi hoặc câu giải thích khoảng đang xem */
export function ReportRangePicker({ r }: { r: ReturnType<typeof useReportRange> }) {
  return (
    <View style={{ gap: space.sm }}>
      <Row gap={6}>
        {RANGE_PRESETS.map((n) => (
          <Chip
            key={n}
            label={`${n} ngày`}
            active={r.preset === n}
            onPress={() => r.applyPreset(n)}
          />
        ))}
      </Row>
      <Row gap={space.sm}>
        <View style={{ flex: 1 }}>
          <Field
            label="Từ ngày"
            value={r.fromText}
            onChangeText={r.setFromText}
            placeholder="DD/MM/YYYY"
            maxLength={10}
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Tới ngày"
            value={r.toText}
            onChangeText={r.setToText}
            placeholder="DD/MM/YYYY"
            maxLength={10}
            keyboardType="numbers-and-punctuation"
          />
        </View>
      </Row>
      <T variant="caption" color={r.error ? colors.danger : undefined}>
        {r.error ??
          `Từ ${fullDayLabel(r.range.from)} tới hết ${fullDayLabel(r.range.to)}, giờ Việt Nam. Tối đa ${MAX_RANGE_DAYS} ngày.`}
      </T>
    </View>
  );
}
