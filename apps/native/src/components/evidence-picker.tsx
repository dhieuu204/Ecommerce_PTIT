/**
 * Chọn và tải ảnh bằng chứng (JPG/PNG/WebP) lên bucket riêng tư của marketplace, dùng cho trả hàng và báo cáo vi
 * phạm (giống ReportImagePicker/ReturnImagePicker của web). Mỗi ảnh tải ngay khi chọn; máy chủ trả khóa ảnh để gửi
 * kèm yêu cầu. Ảnh xem trước là file trên máy, không cần tải lại từ bucket riêng tư.
 */
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { colors, radius } from '@/theme';
import { PrivateImage } from './private-image';
import { Ionicons, notify, Row, T } from './ui';
import { checkImage } from '@/lib/image-check';
import { pickImages, uploadError, uploadImage } from '@/lib/image-upload';

export interface PickedImage {
  key: string;
  /** Ảnh xem trước trên máy */
  preview: string;
}

export interface EvidenceImagePickerProps {
  value: PickedImage[];
  onChange: (next: PickedImage[]) => void;
  /** API tải ảnh, ví dụ `${API.market}/uploads/report-image` */
  uploadPath: string;
  max: number;
  maxMb: number;
  disabled?: boolean;
}

const TILE = 80;

export function EvidenceImagePicker({
  value,
  onChange,
  uploadPath,
  max,
  maxMb,
  disabled,
}: EvidenceImagePickerProps) {
  const [uploading, setUploading] = useState(0);
  // Ảnh tải xong lần lượt: luôn ghép vào danh sách mới nhất, không ghi đè ảnh vừa thêm
  const latest = useRef(value);
  latest.current = value;

  const pick = async () => {
    const room = max - latest.current.length;
    const assets = await pickImages(room);
    if (!assets.length) return;
    setUploading((n) => n + assets.length);
    for (const asset of assets) {
      try {
        const problem = checkImage(asset, maxMb);
        if (problem) {
          notify(problem);
          continue;
        }
        const { key } = await uploadImage<{ key: string }>(uploadPath, asset);
        const next = [...latest.current, { key, preview: asset.uri }];
        latest.current = next;
        onChange(next);
      } catch (e) {
        notify(uploadError(e, maxMb));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  return (
    <Row wrap>
      {value.map((img) => (
        <View key={img.key}>
          <PrivateImage localUri={img.preview} />
          <Pressable
            disabled={disabled}
            onPress={() => onChange(value.filter((i) => i.key !== img.key))}
            accessibilityLabel="Bỏ ảnh"
            hitSlop={6}
            style={{
              position: 'absolute',
              top: -6,
              right: -6,
              backgroundColor: colors.card,
              borderRadius: radius.round,
            }}
          >
            <Ionicons name="close-circle" size={22} color={colors.danger} />
          </Pressable>
        </View>
      ))}
      {Array.from({ length: uploading }, (_, i) => (
        <View
          key={`up-${i}`}
          style={{
            width: TILE,
            height: TILE,
            borderRadius: radius.sm,
            backgroundColor: colors.neutralSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ActivityIndicator color={colors.primary} />
        </View>
      ))}
      {value.length + uploading < max ? (
        <Pressable
          disabled={disabled}
          onPress={() => void pick()}
          style={{
            width: TILE,
            height: TILE,
            borderRadius: radius.sm,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: colors.faint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="camera-outline" size={22} color={colors.muted} />
          <T variant="caption">Thêm ảnh</T>
        </Pressable>
      ) : null}
    </Row>
  );
}
