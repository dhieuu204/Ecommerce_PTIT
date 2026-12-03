import { Stack } from 'expo-router';
import { ProductEditor } from '@/features/seller/product-form';

/** Kênh người bán › Thêm sản phẩm mới (CAT-02): đăng xong là hàng lên sàn ngay */
export default function NewProductScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Thêm sản phẩm mới' }} />
      <ProductEditor key="new" />
    </>
  );
}
