/** Bảng trượt từ dưới lên: Sheet, PromptSheet (nhập một đoạn chữ), SelectField (ô chọn mở bảng chọn) */
import { useEffect, useState, type ReactNode } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, space } from '@/theme';
import { Button, Field, IconButton } from './controls';
import { Ionicons } from './icons';
import { Divider } from './layout';
import { base } from './styles';
import { T } from './text';

/** Bảng trượt từ dưới lên (chọn biến thể, lọc, nhập lý do...) */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.sheetHandle} />
        <View style={[base.rowBetween, { marginBottom: space.sm }]}>
          <T variant="subtitle">{title ?? ''}</T>
          <IconButton name="close" onPress={onClose} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
          {children}
        </ScrollView>
        {footer ? <View style={{ paddingTop: space.md }}>{footer}</View> : null}
      </SafeAreaView>
    </Modal>
  );
}

/** Hộp nhập một đoạn chữ (lý do từ chối, ghi chú...). Mỗi lần mở là ô trống. */
export function PromptSheet({
  visible,
  title,
  label,
  placeholder,
  okText = 'Xác nhận',
  required = true,
  onSubmit,
  onClose,
  loading,
}: {
  visible: boolean;
  title: string;
  label?: string;
  placeholder?: string;
  okText?: string;
  required?: boolean;
  onSubmit: (text: string) => void;
  onClose: () => void;
  loading?: boolean;
}) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (visible) setText('');
  }, [visible]);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <Button
          title={okText}
          loading={loading}
          disabled={required && !text.trim()}
          onPress={() => onSubmit(text.trim())}
        />
      }
    >
      <Field
        label={label}
        placeholder={placeholder}
        value={text}
        onChangeText={setText}
        multiline
      />
    </Sheet>
  );
}

/** Ô chọn một giá trị trong danh sách (mở bảng chọn), dùng cho tỉnh/huyện, danh mục, lý do... */
export function SelectField<V extends string | number>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Chọn',
  error,
  disabled,
  searchable,
}: {
  label?: string;
  value: V | null | undefined;
  options: Array<{ value: V; label: string; description?: string }>;
  onChange: (value: V) => void;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const current = options.find((o) => o.value === value);
  const shown = q
    ? options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()))
    : options;
  return (
    <View style={{ gap: 4 }}>
      {label ? <T variant="label">{label}</T> : null}
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[
          base.input,
          base.rowBetween,
          !!error && { borderColor: colors.danger },
          disabled && { backgroundColor: colors.neutralSoft },
        ]}
      >
        <T color={current ? colors.text : colors.faint} numberOfLines={1} style={{ flex: 1 }}>
          {current?.label ?? placeholder}
        </T>
        <Ionicons name="chevron-down" size={16} color={colors.muted} />
      </Pressable>
      {error ? (
        <T variant="caption" color={colors.danger}>
          {error}
        </T>
      ) : null}
      <Sheet visible={open} onClose={() => setOpen(false)} title={label ?? placeholder}>
        {searchable ? (
          <Field placeholder="Tìm..." value={q} onChangeText={setQ} style={{ marginBottom: 8 }} />
        ) : null}
        <FlatList
          data={shown}
          keyExtractor={(o) => String(o.value)}
          style={{ maxHeight: 420 }}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={Divider}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                onChange(item.value);
                setOpen(false);
                setQ('');
              }}
              style={[base.rowBetween, { paddingVertical: 12 }]}
            >
              <View style={{ flex: 1 }}>
                <T bold={item.value === value}>{item.label}</T>
                {item.description ? <T variant="caption">{item.description}</T> : null}
              </View>
              {item.value === value ? (
                <Ionicons name="checkmark" size={18} color={colors.primary} />
              ) : null}
            </Pressable>
          )}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingBottom: space.lg,
    paddingTop: space.sm,
    maxHeight: '88%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.round,
    backgroundColor: colors.borderStrong,
    marginBottom: space.sm,
  },
});
