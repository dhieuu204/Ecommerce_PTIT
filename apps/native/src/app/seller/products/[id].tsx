import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, EmptyState, ErrorState, Loading } from '@/components/ui';
import { ProductEditor } from '@/features/seller/product-form';
import { useSellerProduct } from '@/features/seller/queries';
import { ApiError } from '@/lib/api';
import type { SellerProduct } from '@/lib/catalog-types';

/**
 * Kênh người bán › Sửa sản phẩm (CAT-03). Form dựng từ một bản chụp, chỉ thay khi mở trang hoặc vừa lưu,
 * để ẩn/hiện hay điều chỉnh tồn không làm mất chữ đang gõ.
 */
export default function EditProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const product = useSellerProduct(id);
  const [snapshot, setSnapshot] = useState<{ data: SellerProduct; version: number } | null>(null);
  if (product.data && (!snapshot || snapshot.data.id !== product.data.id)) {
    setSnapshot({ data: product.data, version: (snapshot?.version ?? 0) + 1 });
  }

  const title = <Stack.Screen options={{ title: 'Sửa sản phẩm' }} />;
  if (product.isPending)
    return (
      <>
        {title}
        <Loading />
      </>
    );
  if (product.isError) {
    if (product.error instanceof ApiError && product.error.status === 404) {
      return (
        <>
          {title}
          <EmptyState
            icon="cube-outline"
            title="Không tìm thấy sản phẩm"
            description="Sản phẩm không có hoặc không thuộc shop của bạn."
            action={
              <Button
                title="Về danh sách sản phẩm"
                variant="outline"
                onPress={() => router.replace('/seller/products')}
              />
            }
          />
        </>
      );
    }
    return (
      <>
        {title}
        <ErrorState error={product.error} onRetry={() => void product.refetch()} />
      </>
    );
  }
  if (!snapshot)
    return (
      <>
        {title}
        <Loading />
      </>
    );
  return (
    <>
      {title}
      <ProductEditor
        key={`${snapshot.data.id}-${snapshot.version}`}
        initialProduct={snapshot.data}
        live={product.data}
        onSaved={(p) => setSnapshot((s) => ({ data: p, version: (s?.version ?? 0) + 1 }))}
      />
    </>
  );
}
