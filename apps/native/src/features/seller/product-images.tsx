/**
 * Ảnh chung của sản phẩm (CAT-02), port từ apps/web/src/pages/seller/product-images.tsx: ảnh tải lên ngay khi
 * chọn, ảnh đầu là ảnh bìa, tối đa PRODUCT_LIMITS.maxImages ảnh.
 */
import { Pressable, ScrollView, View } from 'react-native';
import { Img, Ionicons, notify, T } from '@/components/ui';
import { API } from '@/lib/api';
import { checkImage } from '@/lib/image-check';
import { pickImages, uploadError, uploadImage } from '@/lib/image-upload';
import { PRODUCT_LIMITS } from '@/lib/product-limits';
import { blackAlpha, colors, radius, space } from '@/theme';
import type { ImagePickerAsset } from 'expo-image-picker';

const THUMB = 84;

/** Tải một ảnh sản phẩm đã chọn; lỗi thì báo và trả null */
async function uploadProductImage(asset: ImagePickerAsset): Promise<string | null> {
  const err = checkImage(asset, PRODUCT_LIMITS.imageMaxMb);
  if (err) {
    notify(err);
    return null;
  }
  try {
    const { url } = await uploadImage<{ url: string }>(
      `${API.market}/uploads/product-image`,
      asset,
    );
    return url;
  } catch (e) {
    notify(uploadError(e));
    return null;
  }
}

/** Chọn và tải một ảnh sản phẩm (ảnh riêng của lựa chọn phân loại); trả đường dẫn hoặc null */
export async function pickProductImage(
  setUploading: (busy: boolean) => void,
): Promise<string | null> {
  const [asset] = await pickImages(1);
  if (!asset) return null;
  setUploading(true);
  try {
    return await uploadProductImage(asset);
  } finally {
    setUploading(false);
  }
}

/** Hàng ảnh chung: ảnh bìa đầu tiên, bấm ☆ để đặt làm bìa, ⊗ để bỏ, ô cuối để thêm */
export function ProductImagesField({
  images,
  onChange,
  uploading,
  setUploading,
  error,
}: {
  images: string[];
  onChange: (next: (cur: string[]) => string[]) => void;
  uploading: boolean;
  setUploading: (busy: boolean) => void;
  error?: string;
}) {
  async function add() {
    const room = PRODUCT_LIMITS.maxImages - images.length;
    if (room <= 0) {
      notify(`Tối đa ${PRODUCT_LIMITS.maxImages} ảnh.`);
      return;
    }
    const assets = await pickImages(room);
    if (!assets.length) return;
    setUploading(true);
    const added: string[] = [];
    for (const a of assets) {
      const url = await uploadProductImage(a);
      if (url) added.push(url);
    }
    onChange((imgs) => [...imgs, ...added].slice(0, PRODUCT_LIMITS.maxImages));
    setUploading(false);
  }

  return (
    <>
      <T variant="label">Ảnh sản phẩm *</T>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.sm }}
      >
        {images.map((url, i) => (
          <View key={url}>
            <Img
              uri={url}
              size={THUMB}
              contentFit="contain"
              style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.border }}
            />
            {i === 0 ? (
              <View
                style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  backgroundColor: blackAlpha(0.5),
                  borderBottomLeftRadius: radius.md,
                  borderBottomRightRadius: radius.md,
                }}
              >
                <T variant="caption" color={colors.onPrimary} center>
                  Ảnh bìa
                </T>
              </View>
            ) : (
              <Pressable
                onPress={() => onChange((imgs) => [url, ...imgs.filter((x) => x !== url)])}
                style={{ position: 'absolute', bottom: 2, left: 2 }}
                hitSlop={6}
              >
                <Ionicons name="star-outline" size={18} color={colors.warning} />
              </Pressable>
            )}
            <Pressable
              onPress={() => onChange((imgs) => imgs.filter((x) => x !== url))}
              style={{ position: 'absolute', top: -6, right: -6 }}
              hitSlop={6}
            >
              <Ionicons name="close-circle" size={22} color={colors.danger} />
            </Pressable>
          </View>
        ))}
        {images.length < PRODUCT_LIMITS.maxImages ? (
          <Pressable
            onPress={() => void add()}
            disabled={uploading}
            style={{
              width: THUMB,
              height: THUMB,
              borderRadius: radius.md,
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: error ? colors.danger : colors.faint,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons
              name={uploading ? 'hourglass-outline' : 'camera-outline'}
              size={24}
              color={colors.muted}
            />
            <T variant="caption">
              {images.length}/{PRODUCT_LIMITS.maxImages}
            </T>
          </Pressable>
        ) : null}
      </ScrollView>
      <T variant="caption" color={error ? colors.danger : undefined}>
        {error ??
          `JPG, PNG hoặc WebP, tối đa ${PRODUCT_LIMITS.imageMaxMb} MB. Ảnh đầu là ảnh bìa (bấm ☆ để đặt làm ảnh bìa).`}
      </T>
    </>
  );
}
