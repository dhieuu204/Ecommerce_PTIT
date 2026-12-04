/**
 * Ảnh trong bucket riêng tư (ảnh bằng chứng trả hàng, khiếu nại, báo cáo vi phạm, biên lai...): tải kèm vé
 * đăng nhập (header Authorization), bấm để xem lớn. Dùng chung cho cả 3 khu.
 */
import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { API, getAccessToken } from '@/lib/api';
import { SERVER_URL } from '@/lib/config';
import { blackAlpha, colors, radius } from '@/theme';
import { Ionicons, Row, T } from './ui';

/**
 * Một ảnh riêng tư theo `path` (ví dụ /api/market/v1/<khóa>), hoặc ảnh trên máy (`localUri`) khi vừa chọn.
 * Tải lỗi thì hiện ô xám có biểu tượng ảnh.
 */
export function PrivateImage({
  path,
  size = 80,
  localUri,
}: {
  path?: string;
  size?: number;
  localUri?: string;
}) {
  const [big, setBig] = useState(false);
  const [failed, setFailed] = useState(false);
  const token = getAccessToken();
  const source = localUri
    ? { uri: localUri }
    : {
        uri: `${SERVER_URL}${path}`,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        cacheKey: path,
      };
  const box = {
    width: size,
    height: size,
    borderRadius: radius.md,
    backgroundColor: colors.neutralSoft,
  };
  if (failed) {
    return (
      <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}>
        <Ionicons name="image-outline" size={22} color={colors.faint} />
      </View>
    );
  }
  return (
    <>
      <Pressable onPress={() => setBig(true)}>
        <Image source={source} onError={() => setFailed(true)} contentFit="cover" style={box} />
      </Pressable>
      <Modal visible={big} transparent animationType="fade" onRequestClose={() => setBig(false)}>
        <Pressable
          onPress={() => setBig(false)}
          style={{ flex: 1, backgroundColor: blackAlpha(0.9), justifyContent: 'center' }}
        >
          <Image source={source} contentFit="contain" style={{ width: '100%', height: '80%' }} />
          <T center color={colors.onPrimary}>
            Chạm để đóng
          </T>
        </Pressable>
      </Modal>
    </>
  );
}

/**
 * Dãy ảnh bằng chứng theo khóa ảnh của marketplace (`return-images/...`, `report-images/...`).
 * Không có ảnh: hiện `empty` (nếu truyền), không thì không hiện gì.
 */
export function EvidenceGallery({
  keys,
  empty,
  size,
}: {
  keys: string[];
  empty?: string;
  size?: number;
}) {
  if (keys.length === 0) return empty ? <T variant="caption">{empty}</T> : null;
  return (
    <Row wrap gap={8}>
      {keys.map((k) => (
        <PrivateImage key={k} path={`${API.market}/${k}`} size={size} />
      ))}
    </Row>
  );
}
