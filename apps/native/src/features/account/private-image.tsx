import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Ionicons, T } from '@/components/ui';
import { getAccessToken } from '@/lib/api';
import { SERVER_URL } from '@/lib/config';
import { colors } from '@/theme';

/**
 * Ảnh trong bucket riêng tư (ảnh bằng chứng trả hàng, khiếu nại...): tải kèm vé đăng nhập qua `path`
 * (ví dụ /api/market/v1/<khóa>), bấm để xem lớn.
 */
export function PrivateImage({ path, size = 80, localUri }: { path?: string; size?: number; localUri?: string }) {
  const [big, setBig] = useState(false);
  const [failed, setFailed] = useState(false);
  const token = getAccessToken();
  const source = localUri
    ? { uri: localUri }
    : { uri: `${SERVER_URL}${path}`, headers: token ? { Authorization: `Bearer ${token}` } : undefined, cacheKey: path };
  if (failed) {
    return (
      <View style={{ width: size, height: size, borderRadius: 8, backgroundColor: '#F3F4F6', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="image-outline" size={22} color={colors.faint} />
      </View>
    );
  }
  return (
    <>
      <Pressable onPress={() => setBig(true)}>
        <Image source={source} onError={() => setFailed(true)} contentFit="cover" style={{ width: size, height: size, borderRadius: 8, backgroundColor: '#F3F4F6' }} />
      </Pressable>
      <Modal visible={big} transparent animationType="fade" onRequestClose={() => setBig(false)}>
        <Pressable onPress={() => setBig(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center' }}>
          <Image source={source} contentFit="contain" style={{ width: '100%', height: '80%' }} />
          <T center color="#fff">Chạm để đóng</T>
        </Pressable>
      </Modal>
    </>
  );
}
