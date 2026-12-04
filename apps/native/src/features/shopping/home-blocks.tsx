/**
 * Các khối trang chủ theo bản thiết kế đã chốt (HK-Shop-Homepage-Sections): banner trượt (03), cam kết dịch vụ (05),
 * Mua theo danh mục (06). Ảnh lấy từ features/shopping/home-art.ts.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Ionicons, SectionTitle, T, type IconName } from '@/components/ui';
import type { CategoryNode } from '@/lib/catalog-types';
import { blackAlpha, colors, radius, shadow, space } from '@/theme';
import { categoryIcon } from './category-icon';
import { CATEGORY_ART, CATEGORY_SHORT_NAME, HERO_BANNERS, HERO_RATIO } from './home-art';

export const openCategory = (slug: string) =>
  router.push({ pathname: '/category/[slug]', params: { slug } });

/** Mỗi banner hiện bao lâu trước khi tự chuyển (giống web: 6 giây) */
const SLIDE_MS = 6000;

/** Banner trượt ngang, tự chuyển, có chấm chỉ vị trí; bấm để mở danh mục của banner */
export function HeroCarousel() {
  const { width } = useWindowDimensions();
  const w = width - space.md * 2;
  const h = w / HERO_RATIO;
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      const next = (index + 1) % HERO_BANNERS.length;
      ref.current?.scrollTo({ x: next * w, animated: true });
      setIndex(next);
    }, SLIDE_MS);
    return () => clearTimeout(t);
  }, [index, w]);

  return (
    <View style={{ borderRadius: radius.lg, overflow: 'hidden', ...shadow }}>
      <ScrollView
        ref={ref}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / w))}
      >
        {HERO_BANNERS.map((b) => (
          <Pressable key={b.slug} onPress={() => openCategory(b.slug)} accessibilityLabel={b.title}>
            <Image source={b.image} style={{ width: w, height: h }} contentFit="cover" />
          </Pressable>
        ))}
      </ScrollView>
      <View
        style={{
          position: 'absolute',
          bottom: 8,
          alignSelf: 'center',
          flexDirection: 'row',
          gap: 5,
        }}
      >
        {HERO_BANNERS.map((b, i) => (
          <View
            key={b.slug}
            style={{
              width: i === index ? 16 : 6,
              height: 6,
              borderRadius: radius.round,
              backgroundColor: i === index ? colors.primary : blackAlpha(0.25),
            }}
          />
        ))}
      </View>
    </View>
  );
}

const PROMISES: Array<{ icon: IconName; title: string; note: string }> = [
  { icon: 'car-outline', title: 'Giao hàng qua GHN', note: 'Theo dõi đơn dễ dàng' },
  { icon: 'card-outline', title: 'VNPay hoặc COD', note: 'Thanh toán linh hoạt' },
  { icon: 'shield-checkmark-outline', title: 'Trả hàng, hoàn tiền', note: 'Mua sắm an tâm' },
  { icon: 'storefront-outline', title: 'Shop được kiểm duyệt', note: 'Lựa chọn đáng tin' },
];

/** Cam kết dịch vụ (thiết kế 05): 4 ô icon cam, 2 cột trên điện thoại */
export function ServicePromises() {
  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderRadius: radius.card,
        paddingVertical: space.sm,
        flexDirection: 'row',
        flexWrap: 'wrap',
        ...shadow,
      }}
    >
      {PROMISES.map((p) => (
        <View
          key={p.title}
          style={{
            width: '50%',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            padding: space.sm,
            paddingLeft: space.md,
          }}
        >
          <Ionicons name={p.icon} size={26} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <T bold style={{ fontSize: 12.5, color: colors.heading }} numberOfLines={1}>
              {p.title}
            </T>
            <T variant="caption" style={{ fontSize: 11 }} numberOfLines={1}>
              {p.note}
            </T>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Ảnh hoặc icon đại diện cho một danh mục cấp 1 */
export function CategoryArt({ category, size }: { category: CategoryNode; size: number }) {
  const art = CATEGORY_ART[category.slug];
  if (art) return <Image source={art} style={{ width: size, height: size }} contentFit="contain" />;
  return <Ionicons name={categoryIcon(category.icon)} size={size * 0.5} color={colors.faint} />;
}

export const categoryShortName = (c: CategoryNode) => CATEGORY_SHORT_NAME[c.slug] ?? c.name;

/**
 * Mua theo danh mục (thiết kế 06): thẻ trắng có ảnh sản phẩm thật và tên danh mục, lưới 4 cột
 * (sàn chuyên đồ điện tử có 8 danh mục cấp 1 → 2 hàng).
 */
export function CategoryShowcase({ tree }: { tree: CategoryNode[] }) {
  const { width } = useWindowDimensions();
  const gap = space.sm;
  const tile = (width - space.md * 2 - gap * 3) / 4;
  const items = tree.slice(0, 8);
  if (!items.length) return null;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionTitle title="Mua theo danh mục" />
        <Pressable
          onPress={() => router.push('/categories')}
          hitSlop={8}
          style={{ flexDirection: 'row', alignItems: 'center' }}
        >
          <T variant="caption" color={colors.primary}>
            Tất cả
          </T>
          <Ionicons name="chevron-forward" size={14} color={colors.primary} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {items.map((c) => (
          <Pressable
            key={c.id}
            onPress={() => openCategory(c.slug)}
            style={({ pressed }) => [
              {
                width: tile,
                backgroundColor: colors.card,
                borderRadius: radius.card,
                paddingTop: 10,
                paddingBottom: 8,
                paddingHorizontal: 4,
                alignItems: 'center',
                gap: 6,
                ...shadow,
              },
              pressed && { transform: [{ scale: 0.96 }] },
            ]}
          >
            <View
              style={{
                width: tile - 20,
                height: (tile - 20) * 0.8,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CategoryArt category={c} size={tile - 20} />
            </View>
            <T
              center
              numberOfLines={1}
              style={{ fontSize: 12, fontWeight: '600', color: colors.heading }}
            >
              {categoryShortName(c)}
            </T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
