/** Ảnh từ máy chủ (Img) và ảnh đại diện (Avatar) */
import { Image, type ImageProps } from 'expo-image';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { mediaUrl } from '@/lib/config';
import { initials } from '@/lib/format';
import { colors, radius } from '@/theme';
import { Ionicons } from './icons';
import { Text } from './text';

/** Ảnh từ máy chủ (tự đổi localhost theo địa chỉ máy chủ, xem lib/config.ts) */
export function Img({
  uri,
  size,
  style,
  rounded,
  ...rest
}: Omit<ImageProps, 'source'> & {
  uri: string | null | undefined;
  size?: number;
  rounded?: boolean;
}) {
  const url = mediaUrl(uri);
  const box: ViewStyle = size ? { width: size, height: size } : {};
  if (!url) {
    return (
      <View
        style={[
          box,
          styles.placeholder,
          rounded && { borderRadius: radius.round },
          style as ViewStyle,
        ]}
      >
        <Ionicons
          name="image-outline"
          size={size ? Math.min(28, size / 2) : 24}
          color={colors.faint}
        />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: url }}
      contentFit="cover"
      transition={150}
      style={[
        box as object,
        { backgroundColor: colors.neutralSoft },
        rounded && { borderRadius: radius.round },
        style,
      ]}
      {...rest}
    />
  );
}

/** Ảnh đại diện: ảnh nếu có, không thì chữ cái đầu của tên */
export function Avatar({
  name,
  uri,
  size = 40,
}: {
  name: string;
  uri?: string | null;
  size?: number;
}) {
  if (uri) return <Img uri={uri} size={size} rounded />;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius.round,
        backgroundColor: colors.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: colors.primary, fontWeight: '700', fontSize: size * 0.38 }}>
        {initials(name) || '?'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    backgroundColor: colors.neutralSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
