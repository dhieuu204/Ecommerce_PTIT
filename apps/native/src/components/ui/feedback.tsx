/** Thông báo nhanh (notify), báo lỗi (notifyError) và hộp xác nhận (confirm + ConfirmHost) */
import { useEffect, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, ToastAndroid, View } from 'react-native';
import { errorMessage } from '@/lib/query';
import { colors, radius, shadowDialog, space } from '@/theme';
import { Button } from './controls';
import { Ionicons, type IconName } from './icons';
import { T } from './text';

/** Thông báo ngắn (toast trên Android, hộp thoại trên iOS) */
export function notify(message: string) {
  if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT);
  else Alert.alert('', message);
}

/** Báo lỗi API/ngoại lệ cho người dùng */
export function notifyError(e: unknown) {
  notify(errorMessage(e));
}

/** Một yêu cầu xác nhận đang chờ, do ConfirmHost hiển thị */
interface ConfirmRequest {
  title: string;
  message: string;
  okText: string;
  destructive: boolean;
  icon?: IconName;
  resolve: (ok: boolean) => void;
}
let showConfirm: ((req: ConfirmRequest) => void) | null = null;

/**
 * Hỏi xác nhận bằng hộp thoại theo giao diện của app; trả true khi người dùng bấm nút đồng ý.
 * Cần <ConfirmHost /> ở app/_layout.tsx (chưa gắn thì dùng hộp thoại hệ thống).
 */
export function confirm(
  title: string,
  message = '',
  okText = 'Đồng ý',
  destructive = false,
  icon?: IconName,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (showConfirm) {
      showConfirm({ title, message, okText, destructive, icon, resolve });
      return;
    }
    Alert.alert(title, message, [
      { text: 'Hủy', style: 'cancel', onPress: () => resolve(false) },
      {
        text: okText,
        style: destructive ? 'destructive' : 'default',
        onPress: () => resolve(true),
      },
    ]);
  });
}

/** Nơi hiện hộp xác nhận của confirm(): gắn một lần ở gốc app */
export function ConfirmHost() {
  const [req, setReq] = useState<ConfirmRequest | null>(null);
  useEffect(() => {
    showConfirm = (r) =>
      setReq((cur) => {
        cur?.resolve(false);
        return r;
      });
    return () => {
      showConfirm = null;
    };
  }, []);
  const close = (ok: boolean) => {
    req?.resolve(ok);
    setReq(null);
  };
  const tone = req?.destructive
    ? { fg: colors.danger, bg: colors.dangerSoft }
    : { fg: colors.primary, bg: colors.primarySoft };
  const icon: IconName = req?.icon ?? (req?.destructive ? 'trash-outline' : 'help-circle-outline');
  return (
    <Modal
      visible={!!req}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => close(false)}
    >
      <View style={styles.dialogWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close(false)} />
        {req ? (
          <View style={styles.dialog}>
            <View style={[styles.dialogIcon, { backgroundColor: tone.bg }]}>
              <Ionicons name={icon} size={28} color={tone.fg} />
            </View>
            <T variant="subtitle" center style={{ fontSize: 17 }}>
              {req.title}
            </T>
            {req.message ? (
              <T muted center style={{ lineHeight: 21 }}>
                {req.message}
              </T>
            ) : null}
            <View
              style={{
                flexDirection: 'row',
                gap: space.sm,
                marginTop: space.sm,
                alignSelf: 'stretch',
              }}
            >
              <Button title="Hủy" variant="secondary" flex onPress={() => close(false)} />
              <Button
                title={req.okText}
                variant={req.destructive ? 'danger' : 'primary'}
                flex
                onPress={() => close(true)}
              />
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dialogWrap: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
  },
  dialog: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    paddingBottom: space.lg,
    alignItems: 'center',
    gap: space.sm,
    ...shadowDialog,
  },
  dialogIcon: {
    width: 60,
    height: 60,
    borderRadius: radius.round,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
});
