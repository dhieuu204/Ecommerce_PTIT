/**
 * Đặt hàng (ORD-01, VCH-02, SHIP-01, COD-01): địa chỉ, hàng tách theo shop kèm voucher shop và phí ship,
 * voucher sàn, phương thức thanh toán, chi tiết tiền. Bấm Đặt hàng → tạo đơn (gửi kèm mã thiết bị) →
 * sang cổng thanh toán (VNPay/mô phỏng) hoặc tới trang đơn (COD). Giống apps/web/src/pages/checkout/checkout.tsx.
 * Tham số: ?items=<mã dòng giỏ, cách nhau dấu phẩy>.
 */
import { affiliateClickIds } from '@/lib/affiliate-link';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Button,
  EmptyState,
  ErrorState,
  Ionicons,
  Loading,
  MoneyRow,
  notify,
  Screen,
  Section,
  T,
} from '@/components/ui';
import { AddressSheet } from '@/features/shopping/address-sheet';
import { CART_KEY, notifyCartError } from '@/features/shopping/cart';
import {
  AddressCard,
  type LineEdit,
  MethodOption,
  ShopBlock,
  Steps,
  VoucherCard,
} from '@/features/shopping/checkout-parts';
import { DashedLine, SummaryBar, WarningBox } from '@/features/shopping/checkout-ui';
import { openPayment, startPayment } from '@/features/shopping/payment';
import { VoucherSheet } from '@/features/shopping/voucher-sheet';
import { API, api, ApiError } from '@/lib/api';
import type { Cart } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import type {
  CheckoutLine,
  CheckoutPreview,
  CheckoutShop,
  PaymentMethod,
  PlacedOrder,
} from '@/lib/order-types';
import { colors } from '@/theme';

/** Lựa chọn của buyer gửi lên bản xem trước. undefined = để máy chủ tự chọn voucher tốt nhất */
interface Choices {
  addressId?: string;
  shopVouchers?: Record<string, string | null>;
  platformVoucherCode?: string | null;
  /** Mã miễn phí vận chuyển (VCH-04): undefined = để máy chủ tự chọn, null = không dùng */
  shippingVoucherCode?: string | null;
  paymentMethod?: PaymentMethod;
}

/** Bảng chọn voucher đang mở: của một shop, voucher sàn hay mã miễn phí vận chuyển */
type VoucherTarget = CheckoutShop | 'PLATFORM' | 'SHIPPING';

function toBody(c: Choices) {
  const body: Record<string, unknown> = {};
  if (c.addressId) body.addressId = c.addressId;
  if (c.shopVouchers) {
    body.shopVouchers = Object.entries(c.shopVouchers).map(([shopId, code]) => ({ shopId, code }));
  }
  if (c.platformVoucherCode !== undefined) body.platformVoucherCode = c.platformVoucherCode;
  if (c.shippingVoucherCode !== undefined) body.shippingVoucherCode = c.shippingVoucherCode;
  if (c.paymentMethod) body.paymentMethod = c.paymentMethod;
  return body;
}

export default function CheckoutRoute() {
  return (
    <>
      <Stack.Screen options={{ title: 'Đặt hàng' }} />
      <RequireAuth>
        <CheckoutScreen />
      </RequireAuth>
    </>
  );
}

function CheckoutScreen() {
  const params = useLocalSearchParams<{ items?: string }>();
  const itemIds = (params.items ?? '').split(',').filter(Boolean);
  const [choices, setChoices] = useState<Choices>({});
  const qc = useQueryClient();

  const preview = useQuery({
    queryKey: ['shopping', 'checkout', itemIds, choices],
    queryFn: () =>
      api<CheckoutPreview>(`${API.market}/checkout/preview`, {
        method: 'POST',
        body: { itemIds, ...toBody(choices) },
      }),
    enabled: itemIds.length > 0,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    retry: false,
  });

  const [addressOpen, setAddressOpen] = useState(false);
  const [voucherFor, setVoucherFor] = useState<VoucherTarget | null>(null);
  const [placing, setPlacing] = useState<null | 'ORDER' | 'PAY'>(null);
  const [saving, setSaving] = useState(0);
  const [switching, setSwitching] = useState<string | null>(null);
  /** Lời nhắn cho từng shop (ORD-07), gửi kèm lúc đặt hàng */
  const [notes, setNotes] = useState<Record<string, string>>({});
  const trackSaving = useCallback((delta: 1 | -1) => setSaving((n) => n + delta), []);
  const data = preview.data;

  const lineUrl = (id: string) => `${API.market}/cart/items/${id}`;
  const refreshAfterEdit = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['shopping', 'checkout'] }),
      qc.invalidateQueries({ queryKey: CART_KEY }),
    ]);

  const saveQuantity = async (line: CheckoutLine, quantity: number) => {
    try {
      await api<Cart>(lineUrl(line.cartItemId), { method: 'PATCH', body: { quantity } });
    } catch (e) {
      notifyCartError(e);
      throw e;
    } finally {
      await refreshAfterEdit();
    }
  };

  const changeVariant = async (line: CheckoutLine, variantId: string) => {
    trackSaving(1);
    setSwitching(line.cartItemId);
    try {
      const cart = await api<Cart>(lineUrl(line.cartItemId), {
        method: 'PATCH',
        body: { variantId },
      });
      const next = cart.shops.flatMap((g) => g.items).find((it) => it.variantId === variantId);
      // Phân loại mới đã có dòng riêng trong giỏ: máy chủ gộp vào dòng đó và xóa dòng này
      if (next && next.id !== line.cartItemId) {
        const inOrder = itemIds.includes(next.id);
        if (!inOrder && next.quantity !== line.quantity) {
          await api<Cart>(lineUrl(next.id), { method: 'PATCH', body: { quantity: line.quantity } });
        }
        const ids = inOrder
          ? itemIds.filter((id) => id !== line.cartItemId)
          : itemIds.map((id) => (id === line.cartItemId ? next.id : id));
        router.setParams({ items: ids.join(',') });
      }
      notify('Đã đổi phân loại.');
    } catch (e) {
      notifyCartError(e);
    } finally {
      setSwitching(null);
      await refreshAfterEdit();
      trackSaving(-1);
    }
  };

  const edit: LineEdit = {
    locked: saving > 0,
    switching,
    trackSaving,
    saveQuantity,
    changeVariant: (line, variantId) => void changeVariant(line, variantId),
  };

  /** Đổi voucher của một shop: giữ nguyên lựa chọn hiện tại của các shop khác */
  const pickShopVoucher = (shopId: string, code: string | null) => {
    if (!data) return;
    const current = Object.fromEntries(
      data.shops.map((s) => [s.shop.id, s.shopVoucher?.code ?? null]),
    );
    setChoices((c) => ({
      ...c,
      shopVouchers: { ...current, [shopId]: code },
      platformVoucherCode: c.platformVoucherCode ?? data.platformVoucher?.code ?? null,
    }));
  };
  const pickPlatformVoucher = (code: string | null) => {
    if (!data) return;
    setChoices((c) => ({
      ...c,
      shopVouchers:
        c.shopVouchers ??
        Object.fromEntries(data.shops.map((s) => [s.shop.id, s.shopVoucher?.code ?? null])),
      platformVoucherCode: code,
    }));
  };
  const pickShippingVoucher = (code: string | null) => {
    if (!data) return;
    setChoices((c) => ({
      ...c,
      shopVouchers:
        c.shopVouchers ??
        Object.fromEntries(data.shops.map((s) => [s.shop.id, s.shopVoucher?.code ?? null])),
      platformVoucherCode: c.platformVoucherCode ?? data.platformVoucher?.code ?? null,
      shippingVoucherCode: code,
    }));
  };

  const place = async () => {
    if (!data?.canPlace || placing) return;
    setPlacing('ORDER');
    let order: PlacedOrder;
    try {
      order = await api<PlacedOrder>(`${API.market}/orders`, {
        method: 'POST',
        body: {
          checkoutId: data.checkoutId,
          notes: data.shops
            .map((s) => ({ shopId: s.shop.id, note: (notes[s.shop.id] ?? '').trim() }))
            .filter((n) => n.note),
          // Lượt bấm link cộng tác viên còn hạn: máy chủ gắn đơn với CTV (AFF-04)
          affiliateClickIds: await affiliateClickIds(),
        },
        withDeviceId: true,
      });
    } catch (e) {
      setPlacing(null);
      if (e instanceof ApiError && e.code === 'CHECKOUT_CHANGED') {
        const problems = (e.details.problems as string[] | undefined) ?? [e.message];
        Alert.alert(
          'Đơn hàng có thay đổi',
          `Chưa có đơn nào được tạo. Tiền đã được tính lại, bạn xem lại rồi đặt hàng.\n\n• ${problems.join('\n• ')}`,
        );
      } else if (e instanceof ApiError && e.code === 'CHECKOUT_EXPIRED') {
        notify('Phiên đặt hàng đã hết hạn, đơn vừa được tính lại.');
      } else {
        notify(e instanceof Error ? e.message : 'Chưa đặt được hàng, bạn thử lại.');
      }
      void qc.invalidateQueries({ queryKey: ['shopping', 'checkout'] });
      return;
    }
    void qc.invalidateQueries({ queryKey: CART_KEY });
    if (data.paymentMethod === 'COD') {
      notify('Đặt hàng thành công! Bạn thanh toán bằng tiền mặt khi nhận hàng.');
      router.replace({ pathname: '/account/orders/[id]', params: { id: order.orderId } });
      return;
    }
    setPlacing('PAY');
    try {
      const link = await startPayment(order.orderId);
      openPayment(link, order.orderId, true);
    } catch (e) {
      notify(
        `Đã đặt hàng nhưng chưa mở được trang thanh toán. ${e instanceof Error ? e.message : ''} Bạn thanh toán lại trong Đơn mua.`,
      );
      router.replace({ pathname: '/account/orders/[id]', params: { id: order.orderId } });
    }
  };

  if (itemIds.length === 0) {
    return (
      <EmptyState
        icon="bag-outline"
        title="Chưa chọn sản phẩm để đặt hàng"
        description="Bạn quay lại giỏ hàng, chọn các sản phẩm muốn mua rồi bấm Mua hàng."
        action={<Button title="Về giỏ hàng" onPress={() => router.navigate('/cart')} />}
      />
    );
  }

  if (preview.isError && !data) {
    const e = preview.error;
    if (e instanceof ApiError && e.code === 'EMPTY_CHECKOUT') {
      return (
        <EmptyState
          icon="bag-outline"
          title="Các sản phẩm này không còn trong giỏ"
          description="Có thể bạn đã đặt hàng rồi. Bạn xem và thanh toán tiếp trong Đơn mua."
          action={<Button title="Xem đơn mua" onPress={() => router.replace('/account/orders')} />}
        />
      );
    }
    if (e instanceof ApiError && e.code === 'ADDRESS_REQUIRED') {
      return (
        <Screen>
          <EmptyState
            icon="location-outline"
            title="Bạn chưa có địa chỉ nhận hàng"
            description="Thêm một địa chỉ để đặt hàng."
            action={<Button title="Thêm địa chỉ" onPress={() => setAddressOpen(true)} />}
          />
          <AddressSheet
            visible={addressOpen}
            onClose={() => setAddressOpen(false)}
            currentId=""
            onPick={(id) => {
              setChoices((c) => ({ ...c, addressId: id }));
              void preview.refetch();
            }}
          />
        </Screen>
      );
    }
    return <ErrorState error={e} onRetry={() => void preview.refetch()} />;
  }

  if (!data) return <Loading />;

  const busy = preview.isFetching || saving > 0;
  const itemCount = data.shops.reduce(
    (sum, s) => sum + s.items.reduce((a, i) => a + i.quantity, 0),
    0,
  );
  const saved =
    data.shopDiscount + data.platformDiscount + data.shippingDiscount + data.shopShippingDiscount;
  // Lỗi mã gõ tay ở ô mã vận chuyển và ô voucher sàn (cùng shopId = null)
  const platformErrors = data.voucherErrors.filter((v) => v.shopId === null);
  const isShippingError = (code: string) => code === choices.shippingVoucherCode;

  return (
    <Screen
      footer={
        <SummaryBar
          total={data.total}
          saved={saved}
          busy={busy}
          button={{
            title: placing === 'PAY' ? 'Đang mở…' : placing ? 'Đang đặt…' : 'Đặt hàng',
            loading: !!placing,
            disabled: !data.canPlace || busy,
            onPress: () => void place(),
          }}
        />
      }
    >
      {/* Các bước */}
      <Steps />

      <AddressCard address={data.address} onPress={() => setAddressOpen(true)} />

      {data.problems.length > 0 ? (
        <WarningBox
          title="Một số sản phẩm cần sửa trước khi đặt hàng"
          lines={data.problems.map((p) => p.message)}
          action={
            <Pressable onPress={() => router.navigate('/cart')} style={{ marginTop: 4 }}>
              <T bold color={colors.primary} style={{ fontSize: 13 }}>
                Về giỏ hàng để sửa ›
              </T>
            </Pressable>
          }
        />
      ) : null}

      {data.shops.map((s) => (
        <ShopBlock
          key={s.shop.id}
          shop={s}
          error={data.voucherErrors.find((v) => v.shopId === s.shop.id)?.message}
          onVoucher={() => setVoucherFor(s)}
          edit={edit}
          note={notes[s.shop.id] ?? ''}
          onNote={(note) => setNotes((n) => ({ ...n, [s.shop.id]: note }))}
        />
      ))}

      <VoucherCard
        icon="ticket-outline"
        title="Voucher của sàn"
        applied={data.platformVoucher}
        eligible={data.platformVouchers.filter((v) => v.eligible).length}
        errors={platformErrors.filter((v) => !isShippingError(v.code))}
        tint={colors.success}
        onPress={() => setVoucherFor('PLATFORM')}
      />

      {/* Mã miễn phí vận chuyển của sàn (VCH-04): chỉ hiện khi sàn đang có mã */}
      {data.shippingVouchers.length > 0 || data.shippingVoucher ? (
        <VoucherCard
          icon="car-outline"
          title="Mã miễn phí vận chuyển"
          applied={data.shippingVoucher}
          eligible={data.shippingVouchers.filter((v) => v.eligible).length}
          errors={platformErrors.filter((v) => isShippingError(v.code))}
          tint={colors.success}
          onPress={() => setVoucherFor('SHIPPING')}
        />
      ) : null}

      {/* Phương thức thanh toán */}
      <Section title="Phương thức thanh toán">
        <MethodOption
          selected={data.paymentMethod === 'VNPAY'}
          icon="card-outline"
          title="Thanh toán qua VNPay"
          text="Thẻ ATM, thẻ quốc tế, QR ngân hàng"
          onSelect={() => setChoices((c) => ({ ...c, paymentMethod: 'VNPAY' }))}
        />
        <MethodOption
          selected={data.paymentMethod === 'COD'}
          disabled={!data.codAvailable && data.paymentMethod !== 'COD'}
          icon="cash-outline"
          title="Thanh toán khi nhận hàng"
          text={
            data.codAvailable
              ? data.shops.length > 1
                ? 'Trả tiền mặt cho từng kiện hàng của mỗi shop'
                : 'Trả tiền mặt cho nhân viên giao hàng'
              : 'Có shop trong đơn không nhận COD'
          }
          onSelect={() => setChoices((c) => ({ ...c, paymentMethod: 'COD' }))}
        />
      </Section>

      {/* Chi tiết tiền */}
      <Section title="Chi tiết thanh toán" style={busy ? { opacity: 0.6 } : undefined}>
        <View style={{ gap: 10 }}>
          <MoneyRow label={`Tiền hàng (${itemCount} sản phẩm)`} value={data.subtotal} />
          <MoneyRow label="Phí vận chuyển" value={data.shippingFee} />
          {data.shopDiscount > 0 ? (
            <MoneyRow label="Voucher của shop" value={data.shopDiscount} discount />
          ) : null}
          {data.platformDiscount > 0 ? (
            <MoneyRow label="Voucher của sàn" value={data.platformDiscount} discount />
          ) : null}
          {data.shopShippingDiscount > 0 ? (
            <MoneyRow label="Shop miễn phí vận chuyển" value={data.shopShippingDiscount} discount />
          ) : null}
          {data.shippingDiscount > 0 ? (
            <MoneyRow label="Giảm phí vận chuyển" value={data.shippingDiscount} discount />
          ) : null}
          <DashedLine />
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <T bold style={{ color: colors.heading }}>
              Tổng thanh toán
            </T>
            <T
              style={{ fontSize: 19, fontWeight: '800', letterSpacing: -0.3 }}
              color={colors.primary}
            >
              {formatMoney(data.total)}
            </T>
          </View>
        </View>
        {!data.canPlace && data.problems.length > 0 ? (
          <T variant="caption" color={colors.warning}>
            Sửa các sản phẩm được báo rồi mới đặt được hàng
          </T>
        ) : null}
      </Section>

      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
        <Ionicons name="shield-checkmark" size={16} color={colors.success} />
        <T variant="caption" style={{ flex: 1 }}>
          Thanh toán an toàn. Đơn giá trị lớn có thể cần sàn kiểm tra trước khi shop xử lý.
        </T>
      </View>

      <AddressSheet
        visible={addressOpen}
        onClose={() => setAddressOpen(false)}
        currentId={data.address.id}
        onPick={(id) => setChoices((c) => ({ ...c, addressId: id }))}
      />
      <VoucherSheet
        visible={voucherFor !== null}
        onClose={() => setVoucherFor(null)}
        title={
          voucherFor === 'PLATFORM'
            ? 'Voucher của sàn'
            : voucherFor === 'SHIPPING'
              ? 'Mã miễn phí vận chuyển'
              : `Voucher của ${voucherFor?.shop.name ?? 'shop'}`
        }
        options={
          voucherFor === 'PLATFORM'
            ? data.platformVouchers
            : voucherFor === 'SHIPPING'
              ? data.shippingVouchers
              : (voucherFor?.vouchers ?? [])
        }
        current={
          voucherFor === 'PLATFORM'
            ? (data.platformVoucher?.code ?? null)
            : voucherFor === 'SHIPPING'
              ? (data.shippingVoucher?.code ?? null)
              : (voucherFor?.shopVoucher?.code ?? null)
        }
        allowCode={voucherFor === 'PLATFORM' || voucherFor === 'SHIPPING'}
        onPick={(code) =>
          voucherFor === 'PLATFORM'
            ? pickPlatformVoucher(code)
            : voucherFor === 'SHIPPING'
              ? pickShippingVoucher(code)
              : voucherFor && pickShopVoucher(voucherFor.shop.id, code)
        }
      />
    </Screen>
  );
}
