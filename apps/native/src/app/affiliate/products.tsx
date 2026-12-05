/**
 * Khu Cộng tác viên › Sản phẩm có hoa hồng (P7, AFF-03), như apps/web/src/pages/affiliate/products.tsx: tìm hàng,
 * sắp xếp, sao chép link sản phẩm hoặc link shop. Tài khoản bị khóa thì không lấy link mới.
 */
import { Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Img,
  Ionicons,
  Loading,
  Row,
  T,
  TextInput,
} from '@/components/ui';
import { useMyAffiliate } from '@/features/affiliate/hooks';
import { copyText, useCopied } from '@/features/affiliate/link-button';
import { openProduct } from '@/features/shopping/catalog';
import { affiliateLink } from '@/lib/affiliate-link';
import type { AffiliateProduct } from '@/lib/affiliate-types';
import { API } from '@/lib/api';
import { formatMoney, formatNumber, ratePercent } from '@/lib/format';
import { usePagedList } from '@/lib/paging';
import { cardStyle, colors, radius, space } from '@/theme';

const PAGE_SIZE = 20;
const SORTS = [
  { value: 'rate', label: 'Hoa hồng cao' },
  { value: 'best_selling', label: 'Bán chạy' },
  { value: 'newest', label: 'Mới nhất' },
] as const;
type Sort = (typeof SORTS)[number]['value'];

export default function AffiliateProductsScreen() {
  const me = useMyAffiliate();
  const code = me.data?.affiliate?.code ?? null;
  const active = me.data?.status === 'ACTIVE';
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('rate');
  const list = usePagedList<AffiliateProduct>(
    ['affiliate', 'products'],
    `${API.market}/affiliate-products`,
    { q: q || undefined, sort },
    { pageSize: PAGE_SIZE, enabled: active },
  );

  const header = (
    <View style={{ gap: space.sm, paddingBottom: space.sm }}>
      <T variant="caption">
        Hoa hồng do shop đặt cho từng sản phẩm, tính trên tiền hàng sau voucher của shop.
      </T>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: colors.card,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
        }}
      >
        <Ionicons name="search" size={18} color={colors.faint} />
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={() => setQ(draft.trim())}
          placeholder="Tìm theo tên sản phẩm"
          placeholderTextColor={colors.faint}
          returnKeyType="search"
          style={{ flex: 1, paddingVertical: 10, color: colors.text }}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {SORTS.map((s) => (
          <Chip
            key={s.value}
            label={s.label}
            active={sort === s.value}
            onPress={() => setSort(s.value)}
          />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: 'Sản phẩm có hoa hồng' }} />
      {!active ? (
        <EmptyState
          icon="link-outline"
          title="Tài khoản đang bị khóa"
          description="Mở lại tài khoản thì bạn lấy được link mới."
        />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => <ProductRow p={item} code={code} />}
          ListHeaderComponent={header}
          contentContainerStyle={{ padding: space.md, gap: space.sm }}
          keyboardShouldPersistTaps="handled"
          onEndReached={list.loadMore}
          onEndReachedThreshold={0.5}
          refreshing={list.isRefetching && !list.isFetchingNextPage}
          onRefresh={() => void list.refetch()}
          ListFooterComponent={list.isFetchingNextPage ? <Loading full={false} /> : undefined}
          ListEmptyComponent={
            list.isPending ? (
              <Loading full={false} />
            ) : (
              <EmptyState
                icon="cube-outline"
                title={q ? 'Không có sản phẩm phù hợp' : 'Chưa có sản phẩm nào bật hoa hồng'}
                description={
                  q
                    ? 'Thử từ khóa khác.'
                    : 'Khi shop bật hoa hồng cho sản phẩm, sản phẩm hiện ở đây.'
                }
              />
            )
          }
        />
      )}
    </>
  );
}

function ProductRow({ p, code }: { p: AffiliateProduct; code: string | null }) {
  const { copied, mark } = useCopied<'product' | 'shop'>();
  const copy = async (kind: 'product' | 'shop') => {
    if (!code) return;
    const link = affiliateLink(
      code,
      kind === 'product' ? { productId: p.id } : { shopId: p.shop.id },
    );
    const done = kind === 'product' ? 'Đã sao chép link sản phẩm.' : 'Đã sao chép link shop.';
    if (await copyText(link, done)) mark(kind);
  };
  const price =
    p.minPrice === p.maxPrice
      ? formatMoney(p.minPrice)
      : `${formatMoney(p.minPrice)} – ${formatMoney(p.maxPrice)}`;
  return (
    <View style={[cardStyle, { gap: space.sm }]}>
      <Pressable onPress={() => openProduct(p.id)} style={{ flexDirection: 'row', gap: space.sm }}>
        <Img uri={p.image} size={64} style={{ borderRadius: radius.md }} />
        <View style={{ flex: 1, gap: 2 }}>
          <T bold numberOfLines={2}>
            {p.name}
          </T>
          <T variant="caption" numberOfLines={1}>
            {p.shop.name} · {price} · đã bán {formatNumber(p.soldCount)}
          </T>
          <T variant="caption">
            <T bold color={colors.primary} style={{ fontSize: 12 }}>
              Hoa hồng {ratePercent(p.commissionRate)}
            </T>{' '}
            · từ {formatMoney(p.commissionFrom)} mỗi sản phẩm
          </T>
        </View>
      </Pressable>
      <Row>
        <Button
          small
          flex
          variant="outline"
          icon={copied === 'product' ? 'checkmark' : 'link'}
          title="Link sản phẩm"
          onPress={() => void copy('product')}
        />
        <Button
          small
          flex
          variant="outline"
          icon={copied === 'shop' ? 'checkmark' : 'link'}
          title="Link shop"
          onPress={() => void copy('shop')}
        />
      </Row>
    </View>
  );
}
