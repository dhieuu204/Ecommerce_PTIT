/**
 * Bảng nhập lý do dùng chung cho cả 3 khu. Hai cách dùng:
 *
 * 1. Chọn lý do có sẵn (`reasons`): người dùng chọn một lý do trong danh sách hoặc "Khác" rồi tự ghi;
 *    lý do ít nhất 3 ký tự (giống web). Ví dụ người mua hủy đơn, shop hủy/từ chối yêu cầu hủy.
 * 2. Ô nhập tự do (không truyền `reasons`): ô lý do có đếm ký tự, `required`, `min`/`max`, và `quick` là các lý do
 *    hay dùng bấm để điền thêm. Ví dụ quản trị viên duyệt/từ chối, đình chỉ, khóa tài khoản.
 *
 * `onSubmit` trả Promise thì bảng tự chờ (nút quay) và tự đóng khi xong; lỗi thì giữ bảng mở để thử lại
 * (nơi gọi tự báo lỗi). Trả void thì nơi gọi tự lo `loading`, `error` và tự đóng.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { colors, radius, space } from '@/theme';
import { Button, Chip, Field, Ionicons, Row, Sheet, T } from './ui';

const OTHER = 'Khác';
/** Lý do chọn sẵn/tự ghi ít nhất bao nhiêu ký tự */
const PICK_MIN = 3;

export interface ReasonSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Chữ trên nút xác nhận */
  okText?: string;
  /** Nút xác nhận màu đỏ (hủy, từ chối, khóa...) */
  danger?: boolean;
  loading?: boolean;
  /** Lỗi từ máy chủ hiện dưới ô lý do (cách 2) */
  error?: string | null;
  onSubmit: (reason: string) => unknown;
  /** Ô nhập thêm (số tiền, lựa chọn...) đặt trên phần lý do */
  children?: ReactNode;

  // ----- Cách 1: chọn lý do có sẵn -----
  /** Danh sách lý do có sẵn; luôn thêm "Khác" ở cuối */
  reasons?: string[];
  /** Kiểu hiện danh sách lý do: chip nhỏ (mặc định) hay dòng chọn một (radio) */
  reasonStyle?: 'chips' | 'radio';

  // ----- Cách 2: ô nhập tự do -----
  label?: string;
  required?: boolean;
  placeholder?: string;
  max?: number;
  /** Độ dài tối thiểu khi có nhập (ví dụ lý do đình chỉ 5–500 ký tự) */
  min?: number;
  /** Lý do hay dùng, bấm để điền thêm vào ô */
  quick?: string[];
}

export function ReasonSheet({
  visible,
  onClose,
  title,
  description,
  okText = 'Xác nhận',
  danger,
  loading,
  error,
  onSubmit,
  children,
  reasons,
  reasonStyle = 'chips',
  label = 'Lý do',
  required,
  placeholder,
  max = 500,
  min = 0,
  quick,
}: ReasonSheetProps) {
  const pickMode = !!reasons;
  const [picked, setPicked] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [local, setLocal] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (visible) {
      setPicked(null);
      setText('');
      setLocal(null);
    }
  }, [visible]);

  const busy = pending || !!loading;
  const isOther = picked === OTHER;
  const pickedReason = isOther ? text.trim() : (picked ?? '');

  /** Kiểm lý do theo cách dùng; trả lý do hợp lệ hoặc null (đã báo lỗi ở ô) */
  const validate = (): string | null => {
    if (pickMode) return pickedReason.length >= PICK_MIN ? pickedReason : null;
    const value = text.trim();
    if (required && !value) {
      setLocal(`Vui lòng nhập ${label.toLowerCase()}.`);
      return null;
    }
    if (value.length > max || (min > 0 && (required || value) && value.length < min)) {
      setLocal(min ? `${label} dài từ ${min} đến ${max} ký tự.` : `${label} tối đa ${max} ký tự.`);
      return null;
    }
    return value;
  };

  const submit = async () => {
    const reason = validate();
    if (reason === null) return;
    const result = onSubmit(reason);
    if (!(result instanceof Promise)) return;
    setPending(true);
    try {
      await result;
      onClose();
    } catch {
      // nơi gọi tự báo lỗi; giữ bảng mở để thử lại
    } finally {
      setPending(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={() => !busy && onClose()}
      title={title}
      footer={
        <Button
          title={okText}
          variant={danger ? 'danger' : 'primary'}
          loading={busy}
          disabled={pickMode && pickedReason.length < PICK_MIN}
          onPress={() => void submit()}
        />
      }
    >
      <View style={{ gap: space.sm }}>
        {description ? <T muted>{description}</T> : null}
        {children}
        {pickMode ? (
          <>
            {reasonStyle === 'radio' ? (
              [...reasons, OTHER].map((r) => (
                <RadioOption
                  key={r}
                  label={r}
                  selected={picked === r}
                  onPress={() => setPicked(r)}
                />
              ))
            ) : (
              <Row wrap>
                {[...reasons, OTHER].map((r) => (
                  <Chip key={r} label={r} active={picked === r} onPress={() => setPicked(r)} />
                ))}
              </Row>
            )}
            {isOther ? (
              <Field
                autoFocus
                value={text}
                onChangeText={setText}
                maxLength={max}
                multiline
                placeholder={`Nhập lý do (ít nhất ${PICK_MIN} ký tự)`}
              />
            ) : null}
          </>
        ) : (
          <>
            <Field
              label={required ? `${label} *` : `${label} (không bắt buộc)`}
              value={text}
              onChangeText={(v) => {
                setText(v);
                setLocal(null);
              }}
              placeholder={placeholder}
              multiline
              error={local ?? error ?? undefined}
              hint={`${text.length}/${max}`}
            />
            {quick?.length ? (
              <Row wrap gap={6}>
                {quick.map((q) => (
                  <Chip
                    key={q}
                    label={q}
                    onPress={() => setText((cur) => (cur.trim() ? `${cur.trim()}. ${q}` : q))}
                  />
                ))}
              </Row>
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

/** Một dòng chọn lý do kiểu radio */
function RadioOption({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 12,
        borderWidth: 1,
        borderRadius: radius.md,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.card,
      }}
    >
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={20}
        color={selected ? colors.primary : colors.faint}
      />
      <T bold style={{ flex: 1 }}>
        {label}
      </T>
    </Pressable>
  );
}
