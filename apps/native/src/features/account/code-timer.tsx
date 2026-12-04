import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, T } from '@/components/ui';
import { LIMITS } from '@/lib/limits';

/** Thời điểm gửi mã gần nhất, theo mục đích + email (giữ trong bộ nhớ, đủ cho một lần mở app) */
const sentAtMap = new Map<string, number>();

export function rememberCodeSent(purpose: 'verify' | 'reset', email: string) {
  sentAtMap.set(`${purpose}:${email}`, Date.now());
}

export function useCodeClock(purpose: 'verify' | 'reset', email: string) {
  const key = `${purpose}:${email}`;
  const [sentAt, setSentAt] = useState<number | null>(() => sentAtMap.get(key) ?? null);
  return {
    sentAt,
    markSent: () => {
      const now = Date.now();
      sentAtMap.set(key, now);
      setSentAt(now);
    },
  };
}

/** Đếm ngược gửi lại mã và thời hạn mã (giống CodeTimers bản web) */
export function CodeTimers({
  sentAt,
  onResend,
}: {
  sentAt: number | null;
  onResend: () => Promise<void>;
}) {
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const waited = sentAt ? Math.floor((now - sentAt) / 1000) : Infinity;
  const cooldown = Math.max(0, LIMITS.resendCooldownSeconds - waited);
  const ttlLeft = sentAt ? Math.max(0, LIMITS.codeTtlMinutes * 60 - waited) : null;
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  return (
    <View style={{ alignItems: 'center', gap: 4 }}>
      {ttlLeft !== null ? (
        <T variant="caption">
          {ttlLeft > 0 ? `Mã hết hạn sau ${mmss(ttlLeft)}` : 'Mã đã hết hạn, bạn gửi lại mã mới.'}
        </T>
      ) : null}
      <Button
        variant="ghost"
        small
        title={cooldown > 0 ? `Gửi lại mã sau ${cooldown}s` : 'Gửi lại mã'}
        disabled={cooldown > 0}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await onResend();
          } finally {
            setBusy(false);
          }
        }}
      />
    </View>
  );
}
