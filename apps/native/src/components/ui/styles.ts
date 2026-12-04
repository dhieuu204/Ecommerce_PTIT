/** Style nội bộ dùng chung giữa các file trong components/ui (không export ra ngoài thư mục) */
import { StyleSheet } from 'react-native';
import { cardStyle, colors, radius, rowBetween, space } from '@/theme';

export const base = StyleSheet.create({
  card: cardStyle,
  rowBetween,
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
    gap: space.sm,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.input,
  },
});
