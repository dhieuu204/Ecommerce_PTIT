/**
 * Trang chủ theo các khối admin xếp (ADM-04, GET /home-sections) và banner admin đặt (ADM-03, GET /banners), giống
 * apps/web/src/pages/home.tsx và components/home/home-blocks.tsx. Chưa tùy chỉnh thì máy chủ trả bố cục mặc định.
 * Loại khối app chưa biết thì bỏ qua, không hiện nút chết.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { Button, Img, SectionTitle, T } from '@/components/ui';
import { RichText } from '@/components/rich-text';
import { API, api } from '@/lib/api';
import type { CategoryNode } from '@/lib/catalog-types';
import type { BannerData, PublicSection } from '@/lib/section-types';
import { openSiteLink } from '@/lib/site-link';
import { cardStyle, radius, space } from '@/theme';
import { useCategories, useProductRow, type ProductSearchParams } from './catalog';
import { FlashSaleSection } from './flash';
import { FeaturedShops, ProductSpotlight } from './home-featured';
import { HERO_BANNERS } from './home-art';
import {
  CategoryShowcase,
  HeroCarousel,
  openCategory,
  ServicePromises,
  type HeroSlide,
} from './home-blocks';
import { ProductStrip } from './product-card';
import { ShopStrip } from './shop-card';
import { HomeVoucherStrip } from './vouchers';

export const HOME_SECTIONS_KEY = ['shopping', 'home-sections'] as const;
export const BANNERS_KEY = ['shopping', 'banners'] as const;

/** Các khối trang chủ theo thứ tự admin xếp */
export function useHomeSections() {
  return useQuery({
    queryKey: HOME_SECTIONS_KEY,
    queryFn: () => api<PublicSection[]>(`${API.market}/home-sections`),
    staleTime: 60_000,
  });
}

/** Banner đang hiện. Lỗi mạng thì không thử lại lâu: trang chủ dùng ảnh có sẵn */
function useBanners() {
  return useQuery({
    queryKey: BANNERS_KEY,
    queryFn: () => api<BannerData[]>(`${API.market}/banners`),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/** Tìm danh mục (cấp 1 hoặc 2) theo mã */
function categoryById(tree: CategoryNode[] | undefined, id: string | null | undefined) {
  if (!id) return null;
  for (const parent of tree ?? []) {
    if (parent.id === id) return parent;
    const child = parent.children?.find((c) => c.id === id);
    if (child) return child;
  }
  return null;
}

/** Banner đầu trang: banner admin đặt cho vị trí HERO; chưa có (hoặc tải lỗi) thì banner đóng gói trong app */
function HomeHero() {
  const banners = useBanners();
  if (banners.isPending) return null;
  const own = (banners.data ?? []).filter((b) => b.slot === 'HERO');
  const slides: HeroSlide[] = own.length
    ? own.map((b, i) => ({
        key: b.id,
        title: b.alt,
        imageUrl: b.imageUrl,
        asset: HERO_BANNERS[i % HERO_BANNERS.length]!.image,
        onPress: () => openSiteLink(b.link),
      }))
    : HERO_BANNERS.map((b) => ({
        key: b.slug,
        title: b.title,
        asset: b.image,
        onPress: () => openCategory(b.slug),
      }));
  return (
    <View style={{ gap: space.lg }}>
      {/* Đổi bộ banner thì dựng lại băng trượt để vị trí bắt đầu từ ảnh đầu */}
      <HeroCarousel key={slides.map((s) => s.key).join()} slides={slides} />
      <ServicePromises />
    </View>
  );
}

/** Hàng sản phẩm cuộn ngang theo tham số tìm kiếm, có nút "Xem thêm"; không có hàng thì ẩn */
function ProductRowSection({
  title,
  params,
  more,
}: {
  title: string;
  params: ProductSearchParams;
  more: () => void;
}) {
  const q = useProductRow(params, 10);
  if (q.isError) return null;
  return (
    <ProductStrip
      title={title}
      items={q.data?.items ?? []}
      loading={q.isPending}
      right={<Button title="Xem thêm" variant="ghost" small onPress={more} />}
    />
  );
}

/** Khối hàng sản phẩm: các sản phẩm admin chọn, hoặc tự lấy theo danh mục và cách sắp xếp */
function ProductsBlock({ section: s, tree }: { section: PublicSection; tree?: CategoryNode[] }) {
  const { productIds, categoryId, sort = 'best_selling', rows = 1 } = s.config;
  if (productIds?.length) {
    return <ProductStrip title={s.title ?? ''} items={(s.products ?? []).slice(0, rows * 10)} />;
  }
  const category = categoryById(tree, categoryId);
  return (
    <ProductRowSection
      title={s.title ?? ''}
      params={{ categoryId: category?.id, sort }}
      more={() =>
        category
          ? router.push({ pathname: '/category/[slug]', params: { slug: category.slug, sort } })
          : router.push({ pathname: '/search', params: { sort } })
      }
    />
  );
}

/** Ô quảng cáo kèm sản phẩm: ảnh có chữ (nếu có) và hàng sản phẩm của danh mục hoặc do admin chọn */
function PromoProductsBlock({
  section: s,
  tree,
}: {
  section: PublicSection;
  tree?: CategoryNode[];
}) {
  const { width } = useWindowDimensions();
  const category = categoryById(tree, s.config.categoryId);
  const manual = !!s.config.productIds?.length;
  const auto = useProductRow({ categoryId: category?.id, sort: 'best_selling' }, 4);
  const items = manual ? (s.products ?? []) : (auto.data?.items ?? []);
  const loading = !manual && auto.isPending;
  if (!loading && items.length === 0) return null;
  const heading = s.config.heading ?? category?.name ?? s.title ?? '';
  const open = () =>
    openSiteLink(s.config.link ?? (category ? `/danh-muc/${category.slug}` : '/tim-kiem'));
  return (
    <View style={{ gap: space.sm }}>
      {s.config.imageUrl ? (
        <Pressable onPress={open} accessibilityLabel={heading}>
          <Img
            uri={s.config.imageUrl}
            style={{ width: width - space.md * 2, aspectRatio: 23 / 10, borderRadius: radius.lg }}
          />
        </Pressable>
      ) : null}
      <ProductStrip title={heading} items={items.slice(0, 4)} loading={loading} />
      {s.config.text ? <T variant="caption">{s.config.text}</T> : null}
    </View>
  );
}

/** Ảnh quảng cáo có link (1 đến 4 ảnh), xếp dọc trên điện thoại */
export function ImagesBlock({ section: s }: { section: PublicSection }) {
  const { width } = useWindowDimensions();
  const images = s.config.images ?? [];
  if (images.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      {s.title ? <SectionTitle title={s.title} /> : null}
      {images.map((img) => (
        <Pressable
          key={img.imageUrl}
          onPress={() => openSiteLink(img.link)}
          accessibilityLabel={img.alt}
        >
          <Img
            uri={img.imageUrl}
            style={{
              width: width - space.md * 2,
              aspectRatio: images.length === 1 ? 16 / 5 : 23 / 10,
              borderRadius: radius.lg,
            }}
          />
        </Pressable>
      ))}
    </View>
  );
}

/** Một khối trang chủ theo cấu hình admin đặt */
export function HomeBlock({ section: s }: { section: PublicSection }) {
  const categories = useCategories();
  switch (s.type) {
    case 'HERO':
      return <HomeHero />;
    case 'CATEGORIES':
      return <CategoryShowcase tree={categories.data ?? []} title={s.title ?? undefined} />;
    case 'FLASH_SALE':
      return <FlashSaleSection />;
    case 'PRODUCTS':
      return <ProductsBlock section={s} tree={categories.data} />;
    case 'PROMO_PRODUCTS':
      return <PromoProductsBlock section={s} tree={categories.data} />;
    case 'SHOPS':
      return (
        <ShopStrip
          title={s.title ?? 'Gian hàng'}
          limit={s.config.limit ?? 10}
          shops={s.config.shopIds?.length ? (s.shops ?? []) : undefined}
        />
      );
    case 'VOUCHERS':
      return <HomeVoucherStrip title={s.title} />;
    case 'FEATURED_SHOPS':
      return <FeaturedShops title={s.title} />;
    case 'SPOTLIGHT':
      return <ProductSpotlight productId={s.config.productId ?? null} />;
    case 'IMAGES':
      return <ImagesBlock section={s} />;
    case 'TEXT':
      return s.config.content?.trim() ? (
        <View style={{ gap: space.sm }}>
          {s.title ? <SectionTitle title={s.title} /> : null}
          <View style={[cardStyle, { padding: space.md }]}>
            <RichText text={s.config.content} />
          </View>
        </View>
      ) : null;
    default:
      // Loại khối mới mà bản app này chưa biết thì bỏ qua
      return null;
  }
}
