/** Trạng thái: nhãn màu (Badge), đang tải, lỗi, trống, hiển thị theo truy vấn (QueryView), ô số liệu */
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/lib/query';
import { colors, radius, space } from '@/theme';
import { Button } from './controls';
import { Ionicons, type IconName } from './icons';
import { base } from './styles';
import { T, Text } from './text';

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
export const tones: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: colors.neutralSoft, fg: colors.muted },
  primary: { bg: colors.primarySoft, fg: colors.primary },
  success: { bg: colors.successSoft, fg: colors.success },
  warning: { bg: colors.warningSoft, fg: colors.warning },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  info: { bg: colors.infoSoft, fg: colors.info },
};

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const t = tones[tone];
  return (
    <View
      style={{
        backgroundColor: t.bg,
        borderRadius: radius.sm,
        paddingHorizontal: 8,
        paddingVertical: 3,
        alignSelf: 'flex-start',
      }}
    >
      <Text style={{ color: t.fg, fontSize: 11.5, fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

export function Loading({ full = true }: { full?: boolean }) {
  return (
    <View
      style={[
        { padding: space.xl, alignItems: 'center' },
        full && { flex: 1, justifyContent: 'center' },
      ]}
    >
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <View style={base.center}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.dangerSoft }]}>
        <Ionicons name="cloud-offline-outline" size={36} color={colors.danger} />
      </View>
      <T muted center>
        {errorMessage(error)}
      </T>
      {onRetry ? <Button title="Thử lại" variant="outline" small onPress={onRetry} /> : null}
    </View>
  );
}

export function EmptyState({
  icon = 'file-tray-outline',
  title,
  description,
  action,
}: {
  icon?: IconName;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <View style={base.center}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={38} color={colors.primary} />
      </View>
      <T variant="subtitle" center>
        {title}
      </T>
      {description ? (
        <T muted center>
          {description}
        </T>
      ) : null}
      {action}
    </View>
  );
}

/**
 * Hiển thị theo trạng thái của một truy vấn React Query: đang tải, lỗi (có nút thử lại), hoặc nội dung.
 * Không lỗi mà chưa có dữ liệu (đang tải lại, hoặc máy chủ trả rỗng) thì hiện đang tải/"Chưa có dữ liệu",
 * không báo lỗi.
 * Dùng: <QueryView query={q}>{(data) => ...}</QueryView>
 */
export function QueryView<D>({
  query,
  children,
}: {
  query: {
    data: D | undefined;
    error: unknown;
    isPending: boolean;
    isFetching?: boolean;
    refetch: () => unknown;
  };
  children: (data: D) => ReactNode;
}) {
  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data === undefined) {
    if (query.isFetching) return <Loading />;
    return (
      <EmptyState
        title="Chưa có dữ liệu"
        action={
          <Button title="Tải lại" variant="outline" small onPress={() => void query.refetch()} />
        }
      />
    );
  }
  return <>{children(query.data)}</>;
}

/** Ô số liệu (báo cáo, ví, tổng quan) */
export function StatTile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: Tone;
}) {
  const fg = tone ? tones[tone].fg : colors.primary;
  return (
    <View
      style={[
        base.card,
        { flex: 1, minWidth: 140, gap: 4, borderLeftWidth: 3, borderLeftColor: fg },
      ]}
    >
      <T variant="caption">{label}</T>
      <T variant="subtitle" color={tone ? fg : undefined}>
        {value}
      </T>
      {hint ? <T variant="caption">{hint}</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: radius.round,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
});
