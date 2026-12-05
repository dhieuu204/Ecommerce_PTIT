/**
 * Tab "Trang chủ shop" (SHP-08): các khối shop tự xếp (GET /shops/{id}/sections), như ShopHome của
 * apps/web/src/pages/catalog/shop.tsx: mã giảm giá, danh mục/nhóm hàng, hàng sản phẩm, ảnh, đoạn chữ, giới thiệu.
 * Bấm danh mục hay "Xem thêm" thì sang tab Sản phẩm đã lọc sẵn.
 */
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { Button, Chip, EmptyState, ErrorState, Loading, SectionTitle, T } from '@/components/ui';
import { RichText } from '@/components/rich-text';
import { API, api } from '@/lib/api';
import type { ProductSort, PublicShop } from '@/lib/catalog-types';
import type { PublicSection } from '@/lib/section-types';
import { cardStyle, space } from '@/theme';
import { useProductRow, type ProductSearchParams } from './catalog';
import { ImagesBlock } from './home-sections';
import { ProductStrip } from './product-card';
import { ShopVouchers } from './vouchers';

/** Bộ lọc mở sẵn khi sang tab Sản phẩm */
export interface ShopBrowseTarget {
  groupId?: string;
  categoryId?: string;
  sort?: ProductSort;
}

/** Số thẻ một hàng sản phẩm */
const ROW_SIZE = 10;

function ShopRow({
  title,
  params,
  onMore,
}: {
  title: string | null;
  params: ProductSearchParams;
  onMore: () => void;
}) {
  const q = useProductRow(params, ROW_SIZE);
  const items = q.data?.items ?? [];
  if (q.isError || (q.isSuccess && items.length === 0)) return null;
  return (
    <ProductStrip
      title={title ?? ''}
      items={items}
      loading={q.isPending}
      right={<Button title="Xem thêm" variant="ghost" small onPress={onMore} />}
    />
  );
}

/** Nhóm hàng và danh mục shop đang bán */
function ShopCategories({
  shop,
  onBrowse,
}: {
  shop: PublicShop;
  onBrowse: (t: ShopBrowseTarget) => void;
}) {
  return (
    <View style={[cardStyle, { gap: space.sm }]}>
      <T variant="subtitle">Danh mục của shop</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {shop.groups.map((g) => (
          <Chip
            key={g.id}
            label={`${g.name} (${g.productCount})`}
            onPress={() => onBrowse({ groupId: g.id })}
          />
        ))}
        {shop.categories.map((c) => (
          <Chip
            key={c.id}
            label={`${c.name} (${c.productCount})`}
            onPress={() => onBrowse({ categoryId: c.id })}
          />
        ))}
      </View>
    </View>
  );
}

function ShopBlock({
  shop,
  section: s,
  onBrowse,
}: {
  shop: PublicShop;
  section: PublicSection;
  onBrowse: (t: ShopBrowseTarget) => void;
}) {
  switch (s.type) {
    case 'VOUCHERS':
      return <ShopVouchers shopId={shop.id} />;
    case 'CATEGORIES':
      return shop.categories.length + shop.groups.length > 1 ? (
        <ShopCategories shop={shop} onBrowse={onBrowse} />
      ) : null;
    case 'PRODUCTS': {
      const { productIds, groupId, pinned, categoryId, sort } = s.config;
      if (productIds?.length) {
        return s.products?.length ? (
          <ProductStrip title={s.title ?? ''} items={s.products.slice(0, ROW_SIZE)} />
        ) : null;
      }
      // Nhóm và hàng ghim theo thứ tự shop xếp
      const ordered = !!groupId || !!pinned;
      return (
        <ShopRow
          title={s.title}
          params={{
            shopId: shop.id,
            groupId: groupId ?? undefined,
            pinned: pinned ? 'true' : undefined,
            categoryId: categoryId ?? undefined,
            sort: ordered ? undefined : (sort ?? 'best_selling'),
          }}
          onMore={() =>
            onBrowse({
              groupId: groupId ?? undefined,
              categoryId: groupId ? undefined : (categoryId ?? undefined),
              sort: ordered ? undefined : sort,
            })
          }
        />
      );
    }
    case 'IMAGES':
      return <ImagesBlock section={s} />;
    case 'TEXT':
      return s.config.content?.trim() ? (
        <View style={[cardStyle, { gap: space.sm }]}>
          {s.title ? <SectionTitle title={s.title} /> : null}
          <RichText text={s.config.content} />
        </View>
      ) : null;
    default:
      return null;
  }
}

export function ShopHome({
  shop,
  onBrowse,
}: {
  shop: PublicShop;
  onBrowse: (t: ShopBrowseTarget) => void;
}) {
  const sections = useQuery({
    queryKey: ['shopping', 'shop-sections', shop.id],
    queryFn: () => api<PublicSection[]>(`${API.market}/shops/${shop.id}/sections`),
  });
  if (sections.isPending) return <Loading full={false} />;
  if (sections.isError) {
    return <ErrorState error={sections.error} onRetry={() => void sections.refetch()} />;
  }
  return (
    <View style={{ gap: space.lg }}>
      {sections.data.map((s) => (
        <ShopBlock key={s.key} shop={shop} section={s} onBrowse={onBrowse} />
      ))}
      {shop.productCount === 0 ? (
        <EmptyState icon="cube-outline" title="Shop chưa đăng sản phẩm nào" />
      ) : null}
      {shop.description ? (
        <View style={[cardStyle, { gap: space.sm }]}>
          <T variant="subtitle">Giới thiệu shop</T>
          <T style={{ lineHeight: 21 }}>{shop.description}</T>
        </View>
      ) : null}
    </View>
  );
}
