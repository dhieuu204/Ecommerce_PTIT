/**
 * Các khối của trang chi tiết sản phẩm (app/product/[id].tsx): ảnh trượt, nút nổi trên ảnh, thẻ trắng có tiêu đề,
 * cam kết của sàn, thẻ shop, thông số, mô tả thu gọn. Chỉ hiển thị, dữ liệu do màn hình truyền vào.
 */
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Avatar, CountBadge, Img, Ionicons, SectionTitle, T, type IconName } from '@/components/ui';
import { API, api } from '@/lib/api';
import type { ProductDetail, PublicShop } from '@/lib/catalog-types';
import { mediaUrl } from '@/lib/config';
import { formatRating } from '@/features/shopping/catalog';
import { formatNumber } from '@/lib/format';
import { cardStyle, colors, radius, rowBetween, shadowStrong, space, whiteAlpha } from '@/theme';

/** Mô tả bỏ khúc "Thông số nổi bật" (đã hiện trong bảng thông số) */
export function withoutSpecs(description: string): string {
  const lines = description.replace(/\r\n/g, '\n').split('\n');
  const at = lines.findIndex((l) => l.trim() === 'Thông số nổi bật');
  if (at < 0) return description;
  let end = at + 1;
  while (end < lines.length && /^[-•*]\s/.test(lines[end]!.trim())) end++;
  return [...lines.slice(0, at), ...lines.slice(end)]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Các dòng "- Nhãn: giá trị" trong khúc "Thông số nổi bật" của mô tả */
function parseSpecs(description: string): Array<[string, string]> {
  const at = description.indexOf('Thông số nổi bật');
  if (at < 0) return [];
  return description
    .slice(at)
    .split('\n')
    .filter((l) => l.startsWith('- ') && l.includes(':'))
    .map((l) => {
      const [label, ...rest] = l.slice(2).split(':');
      return [label!.trim(), rest.join(':').trim()] as [string, string];
    });
}

const formatWeight = (g: number) =>
  g >= 1000 ? `${String(Math.round(g / 10) / 100).replace('.', ',')} kg` : `${g} g`;

function joinedFor(joinedAt: string): string {
  const days = Math.max(0, Math.floor((Date.now() - new Date(joinedAt).getTime()) / 86_400_000));
  if (days < 30) return `${days} ngày`;
  if (days < 365) return `${Math.floor(days / 30)} tháng`;
  return `${Math.floor(days / 365)} năm`;
}

/** Nút tròn trắng nổi trên ảnh (quay lại, giỏ hàng) */
export function FloatButton({
  icon,
  onPress,
  badge,
}: {
  icon: IconName;
  onPress: () => void;
  badge?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      style={{
        width: 38,
        height: 38,
        borderRadius: radius.round,
        backgroundColor: whiteAlpha(0.92),
        alignItems: 'center',
        justifyContent: 'center',
        ...shadowStrong,
      }}
    >
      <Ionicons name={icon} size={20} color={colors.heading} />
      {badge ? (
        <CountBadge count={badge} style={{ position: 'absolute', top: -3, right: -3 }} />
      ) : null}
    </Pressable>
  );
}

/** Ảnh sản phẩm: trượt ngang trên nền xám nhạt, dải ảnh nhỏ bên dưới để chọn nhanh */
export function Gallery({ images, focusUrl }: { images: string[]; focusUrl: string | null }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const go = (i: number) => {
    ref.current?.scrollTo({ x: i * width, animated: true });
    setIndex(i);
  };
  // Chọn phân loại có ảnh riêng thì cuộn tới ảnh đó
  useEffect(() => {
    if (!focusUrl) return;
    const i = images.indexOf(focusUrl);
    if (i >= 0) {
      ref.current?.scrollTo({ x: i * width, animated: true });
      setIndex(i);
    }
  }, [focusUrl, images, width]);
  const list = images.length ? images : [null];
  return (
    <View style={{ backgroundColor: colors.bg }}>
      <ScrollView
        ref={ref}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
      >
        {list.map((u, i) => (
          <View
            key={`${u}-${i}`}
            style={{ width, height: width * 0.92, padding: space.xl, paddingTop: 64 }}
          >
            <Image
              source={{ uri: mediaUrl(u) }}
              style={{ flex: 1 }}
              contentFit="contain"
              transition={150}
            />
          </View>
        ))}
      </ScrollView>
      {images.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: space.md, paddingBottom: 28 }}
        >
          {images.map((u, i) => (
            <Pressable
              key={`${u}-${i}`}
              onPress={() => go(i)}
              style={{
                width: 54,
                height: 54,
                borderRadius: radius.md,
                backgroundColor: colors.card,
                borderWidth: 1.5,
                borderColor: i === index ? colors.primary : 'transparent',
                padding: 4,
              }}
            >
              <Img uri={u} style={{ flex: 1, backgroundColor: colors.card }} contentFit="contain" />
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <View style={{ height: 20 }} />
      )}
    </View>
  );
}

/** Thẻ trắng của trang (bo 10px, đổ bóng nhẹ), có tiêu đề gạch cam nếu có */
export function Block({
  title,
  right,
  children,
}: {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={[cardStyle, { marginHorizontal: space.md, gap: space.md }]}>
      {title ? (
        <View style={rowBetween}>
          <SectionTitle title={title} />
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Ba cam kết của sàn, hiện ngay dưới phần chọn phiên bản */
export const PERKS: Array<{ icon: IconName; title: string; note: string }> = [
  { icon: 'shield-checkmark-outline', title: 'Chính hãng', note: 'Shop đã được sàn duyệt' },
  { icon: 'car-outline', title: 'Giao qua GHN', note: 'Theo dõi đơn dễ dàng' },
  { icon: 'refresh-outline', title: 'Đổi trả', note: 'Theo chính sách sàn' },
];

export function ShopCard({ product }: { product: ProductDetail }) {
  const shop = useQuery({
    queryKey: ['shopping', 'shop', product.shop.id],
    queryFn: () => api<PublicShop>(`${API.market}/shops/${product.shop.id}`),
  });
  const s = shop.data;
  const open = () => router.push({ pathname: '/shop/[id]', params: { id: product.shop.id } });
  const stats: Array<[string, string]> = [
    [formatNumber(product.shop.productCount), 'Sản phẩm'],
    [
      s && s.ratingAvg !== null && s.ratingCount > 0 ? `${formatRating(s.ratingAvg)}★` : '–',
      'Đánh giá',
    ],
    [formatNumber(s?.followerCount ?? 0), 'Theo dõi'],
  ];
  return (
    <Block>
      <Pressable
        onPress={open}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
      >
        <Avatar name={product.shop.name} uri={product.shop.logoUrl} size={50} />
        <View style={{ flex: 1, gap: 2 }}>
          <T bold numberOfLines={1} style={{ fontSize: 15, color: colors.heading }}>
            {product.shop.name}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="location-outline" size={12} color={colors.muted} />
            <T variant="caption">
              {s?.provinceName ? `${s.provinceName} · ` : ''}Tham gia{' '}
              {joinedFor(product.shop.joinedAt)}
            </T>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.faint} />
      </Pressable>
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: colors.bg,
          borderRadius: radius.md,
          paddingVertical: 10,
        }}
      >
        {stats.map(([v, l], i) => (
          <View
            key={l}
            style={[
              { flex: 1, alignItems: 'center', gap: 2 },
              i > 0 && { borderLeftWidth: 1, borderLeftColor: colors.border },
            ]}
          >
            <T bold style={{ color: colors.heading }}>
              {v}
            </T>
            <T variant="caption">{l}</T>
          </View>
        ))}
      </View>
    </Block>
  );
}

/** Thông số: 4 thông số đầu dạng ô 2 cột, bấm "Xem tất cả" mở bảng đầy đủ */
export function Specs({ product, variantText }: { product: ProductDetail; variantText: string }) {
  const [open, setOpen] = useState(false);
  const specs = parseSpecs(product.description);
  const rows: Array<[string, string]> = [
    ...specs,
    ...(variantText ? ([['Phân loại', variantText]] as Array<[string, string]>) : []),
    ['Khối lượng đóng gói', formatWeight(product.weight)],
    [
      'Danh mục',
      product.category.parent
        ? `${product.category.parent.name} › ${product.category.name}`
        : product.category.name,
    ],
  ];
  const highlights = specs.slice(0, 4);
  return (
    <Block
      title="Thông số kỹ thuật"
      right={
        <Pressable onPress={() => setOpen((o) => !o)} hitSlop={8}>
          <T variant="caption" color={colors.primary}>
            {open ? 'Thu gọn' : 'Xem tất cả'}
          </T>
        </Pressable>
      }
    >
      {!open && highlights.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {highlights.map(([k, v], i) => (
            <View
              key={`${k}-${i}`}
              style={{
                width: '48.5%',
                backgroundColor: colors.bg,
                borderRadius: radius.md,
                padding: 10,
                gap: 2,
              }}
            >
              <T variant="caption" numberOfLines={1}>
                {k}
              </T>
              <T bold numberOfLines={2} style={{ fontSize: 13, color: colors.heading }}>
                {v}
              </T>
            </View>
          ))}
        </View>
      ) : (
        <View
          style={{
            borderRadius: radius.md,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          {rows.map(([k, v], i) => (
            <View
              key={`${k}-${i}`}
              style={{
                flexDirection: 'row',
                backgroundColor: i % 2 ? colors.card : colors.bg,
                paddingVertical: 9,
                paddingHorizontal: 12,
                gap: 12,
              }}
            >
              <T variant="caption" style={{ width: 118, fontSize: 12.5 }}>
                {k}
              </T>
              <T style={{ flex: 1, fontSize: 13 }}>{v}</T>
            </View>
          ))}
        </View>
      )}
    </Block>
  );
}

/** Mô tả thu gọn 6 dòng, bấm để xem hết */
export function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (!text.trim()) return null;
  return (
    <Block title="Mô tả sản phẩm">
      <T numberOfLines={open ? undefined : 6} style={{ lineHeight: 22 }}>
        {text}
      </T>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          paddingTop: 2,
        }}
      >
        <T color={colors.primary} bold style={{ fontSize: 13 }}>
          {open ? 'Thu gọn' : 'Xem thêm'}
        </T>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.primary} />
      </Pressable>
    </Block>
  );
}
