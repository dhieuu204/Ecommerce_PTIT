/**
 * Tab Danh mục: cột trái danh mục cấp 1 (ảnh sản phẩm đại diện), bên phải thẻ banner của danh mục đang chọn,
 * lưới danh mục con (ảnh = sản phẩm bán chạy nhất của mục con) và hàng bán chạy của danh mục.
 */
import { useQueries } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Chip, ErrorState, Img, Ionicons, Loading, SectionTitle, T } from '@/components/ui';
import { useCategories, useProductRow } from '@/features/shopping/catalog';
import { CategoryArt, categoryShortName, openCategory } from '@/features/shopping/home-blocks';
import { ProductCard } from '@/features/shopping/product-card';
import { API, api } from '@/lib/api';
import type { CategoryNode, ProductCardData } from '@/lib/catalog-types';
import { colors, radius, shadow, space } from '@/theme';

const SIDEBAR = 92;

export default function CategoriesScreen() {
  const q = useCategories();
  const [activeId, setActiveId] = useState<string | null>(null);
  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const tree = q.data;
  const active = tree.find((c) => c.id === activeId) ?? tree[0];
  if (!active) return <ErrorState error={new Error('Chưa có danh mục nào.')} />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Ô tìm kiếm */}
      <Pressable
        onPress={() => router.push('/search')}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          margin: space.md,
          marginBottom: space.sm,
          backgroundColor: colors.card,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          paddingVertical: 10,
        }}
      >
        <Ionicons name="search" size={18} color={colors.faint} />
        <T muted>Tìm trong {tree.length} danh mục…</T>
      </Pressable>
      {/* Lối vào trang Gian hàng (GET /shops) */}
      <View
        style={{
          flexDirection: 'row',
          gap: 6,
          paddingHorizontal: space.md,
          paddingBottom: space.sm,
        }}
      >
        <Chip
          label="Gian hàng chính hãng"
          onPress={() => router.push({ pathname: '/shops', params: { official: 'true' } })}
        />
        <Chip label="Tất cả gian hàng" onPress={() => router.push('/shops')} />
      </View>

      <View style={{ flex: 1, flexDirection: 'row' }}>
        {/* Cột trái: danh mục cấp 1 */}
        <ScrollView style={{ width: SIDEBAR, flexGrow: 0 }} showsVerticalScrollIndicator={false}>
          {tree.map((c) => {
            const on = c.id === active.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => setActiveId(c.id)}
                style={{
                  paddingVertical: 10,
                  paddingHorizontal: 6,
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: on ? colors.card : 'transparent',
                  borderTopRightRadius: on ? radius.card : 0,
                  borderBottomRightRadius: on ? radius.card : 0,
                }}
              >
                {on ? (
                  <View
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 14,
                      bottom: 14,
                      width: 3,
                      borderRadius: radius.round,
                      backgroundColor: colors.primary,
                    }}
                  />
                ) : null}
                <View
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: radius.md,
                    backgroundColor: on ? colors.primarySoft : colors.card,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <CategoryArt category={c} size={36} />
                </View>
                <T
                  center
                  numberOfLines={2}
                  style={{ fontSize: 11.5, fontWeight: on ? '700' : '500' }}
                  color={on ? colors.primary : colors.text}
                >
                  {categoryShortName(c)}
                </T>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Bên phải: danh mục đang chọn */}
        <CategoryPanel key={active.id} category={active} />
      </View>
    </View>
  );
}

function CategoryPanel({ category }: { category: CategoryNode }) {
  const { width } = useWindowDimensions();
  const panel = width - SIDEBAR - space.md; // trừ lề phải
  const children = category.children ?? [];
  const tile = (panel - space.md * 2 - space.sm * 2) / 3;
  const best = useProductRow({ categoryId: category.id, sort: 'best_selling' }, 6);

  // Ảnh mỗi danh mục con: sản phẩm bán chạy nhất của mục đó
  const covers = useQueries({
    queries: children.map((c) => ({
      queryKey: ['shopping', 'category-cover', c.id],
      queryFn: () =>
        api<{ items: ProductCardData[] }>(`${API.market}/products`, {
          query: { categoryId: c.id, sort: 'best_selling', pageSize: 1 },
        }),
      staleTime: 10 * 60_000,
    })),
  });

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{
        paddingRight: space.md,
        paddingLeft: space.sm,
        paddingBottom: space.xl,
        gap: space.md,
      }}
      showsVerticalScrollIndicator={false}
    >
      {/* Thẻ banner của danh mục */}
      <Pressable
        onPress={() => openCategory(category.slug)}
        style={{
          backgroundColor: colors.primarySoft,
          borderRadius: radius.lg,
          padding: space.md,
          flexDirection: 'row',
          alignItems: 'center',
          overflow: 'hidden',
          minHeight: 104,
        }}
      >
        <View style={{ flex: 1, gap: 6, zIndex: 1 }}>
          <T variant="subtitle" numberOfLines={2}>
            {category.name}
          </T>
          <T variant="caption">{children.length} danh mục con</T>
          <View
            style={{
              alignSelf: 'flex-start',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 2,
              backgroundColor: colors.primary,
              borderRadius: radius.sm,
              paddingHorizontal: 10,
              paddingVertical: 5,
              marginTop: 2,
            }}
          >
            <T color={colors.onPrimary} bold style={{ fontSize: 12 }}>
              Xem tất cả
            </T>
            <Ionicons name="chevron-forward" size={13} color={colors.onPrimary} />
          </View>
        </View>
        <View style={{ marginRight: -8 }}>
          <CategoryArt category={category} size={96} />
        </View>
      </Pressable>

      {/* Danh mục con */}
      {children.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <SectionTitle title="Danh mục con" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {children.map((c, i) => {
              const cover = covers[i]?.data?.items[0]?.image;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => openCategory(c.slug)}
                  style={({ pressed }) => [
                    {
                      width: tile,
                      backgroundColor: colors.card,
                      borderRadius: radius.card,
                      padding: 6,
                      paddingBottom: 8,
                      alignItems: 'center',
                      gap: 4,
                      ...shadow,
                    },
                    pressed && { transform: [{ scale: 0.96 }] },
                  ]}
                >
                  <Img
                    uri={cover}
                    style={{ width: tile - 16, height: tile - 16, backgroundColor: colors.card }}
                    contentFit="contain"
                  />
                  <T
                    center
                    numberOfLines={2}
                    style={{ fontSize: 11.5, fontWeight: '600', color: colors.heading }}
                  >
                    {c.name}
                  </T>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* Bán chạy trong danh mục */}
      {best.data?.items.length ? (
        <View style={{ gap: space.sm }}>
          <SectionTitle title="Bán chạy" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {best.data.items.map((p) => (
              <ProductCard key={p.id} product={p} width={(panel - space.md * 2 - space.sm) / 2} />
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}
