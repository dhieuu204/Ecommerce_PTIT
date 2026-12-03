/**
 * Đặt hàng (ORD-01, VCH-02, SHIP-01, COD-01): địa chỉ, hàng tách theo shop kèm voucher shop và phí ship,
 * voucher sàn, phương thức thanh toán, chi tiết tiền. Bấm Đặt hàng → tạo đơn (gửi kèm mã thiết bị) →
 * sang cổng thanh toán (VNPay/mô phỏng) hoặc tới trang đơn (COD). Giống apps/web/src/pages/checkout/checkout.tsx.
 * Tham số: ?items=<mã dòng giỏ, cách nhau dấu phẩy>.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { RequireAuth } from '@/components/guards';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Ionicons,
  Loading,
  notify,
  QtyStepper,
  Screen,
  Section,
  styles as ui,
  T,
} from '@/components/ui';
import { AddressSheet } from '@/features/shopping/address-sheet';
import {
  DashedLine,
  LinkRow,
  MoneyRow,
  ShopHeader,
  SummaryBar,
  Thumb,
  VariantChip,
  WarningBox,
} from '@/features/shopping/checkout-ui';
import { CART_KEY, notifyCartError } from '@/features/shopping/cart';
import { openPayment, startPayment } from '@/features/shopping/payment';
import { ChangeVariantSheet } from '@/features/shopping/variant-picker';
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
  ShippingFeeSource,
} from '@/lib/order-types';
import { colors, radius, space } from '@/theme';

/** Lựa chọn của buyer gửi lên bản xem trước. undefined = để máy chủ tự chọn voucher tốt nhất */
interface Choices {
  addressId?: string;
  shopVouchers?: Record<string, string | null>;
  platformVoucherCode?: string | null;
  paymentMethod?: PaymentMethod;
}

const SHIPPING_SOURCE: Record<ShippingFeeSource, string> = {
  GHN: 'Theo giá GHN',
  FALLBACK: 'Phí dự phòng (GHN tạm lỗi)',
  FIXED: 'Phí cố định (chưa nối GHN)',
};

/** Chờ khách bấm xong +/− rồi mới lưu, tránh tính lại phí GHN sau mỗi lần bấm */
const QUANTITY_SAVE_DELAY = 400;

function toBody(c: Choices) {
  const body: Record<string, unknown> = {};
  if (c.addressId) body.addressId = c.addressId;
  if (c.shopVouchers) {
    body.shopVouchers = Object.entries(c.shopVouchers).map(([shopId, code]) => ({ shopId, code }));
  }
  if (c.platformVoucherCode !== undefined) body.platformVoucherCode = c.platformVoucherCode;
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

interface LineEdit {
  locked: boolean;
  switching: string | null;
  trackSaving: (delta: 1 | -1) => void;
  saveQuantity: (line: CheckoutLine, quantity: number) => Promise<void>;
  changeVariant: (line: CheckoutLine, variantId: string) => void;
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
  const [voucherFor, setVoucherFor] = useState<CheckoutShop | 'PLATFORM' | null>(null);
  const [placing, setPlacing] = useState<null | 'ORDER' | 'PAY'>(null);
  const [saving, setSaving] = useState(0);
  const [switching, setSwitching] = useState<string | null>(null);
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
      const cart = await api<Cart>(lineUrl(line.cartItemId), { method: 'PATCH', body: { variantId } });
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
    const current = Object.fromEntries(data.shops.map((s) => [s.shop.id, s.shopVoucher?.code ?? null]));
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
        c.shopVouchers ?? Object.fromEntries(data.shops.map((s) => [s.shop.id, s.shopVoucher?.code ?? null])),
      platformVoucherCode: code,
    }));
  };

  const place = async () => {
    if (!data?.canPlace || placing) return;
    setPlacing('ORDER');
    let order: PlacedOrder;
    try {
      order = await api<PlacedOrder>(`${API.market}/orders`, {
        method: 'POST',
        body: { checkoutId: data.checkoutId },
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
      await openPayment(link, order.orderId, true);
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
  const itemCount = data.shops.reduce((sum, s) => sum + s.items.reduce((a, i) => a + i.quantity, 0), 0);
  const saved = data.shopDiscount + data.platformDiscount;
  const eligiblePlatform = data.platformVouchers.filter((v) => v.eligible).length;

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

      {/* Địa chỉ nhận hàng */}
      <Pressable
        onPress={() => setAddressOpen(true)}
        style={({ pressed }) => [ui.card, { flexDirection: 'row', gap: 12, alignItems: 'center' }, pressed && { opacity: 0.9 }]}
      >
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: radius.round,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="location" size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <T variant="caption" style={{ fontWeight: '600', letterSpacing: 0.3 }}>
            ĐỊA CHỈ NHẬN HÀNG
          </T>
          <T bold style={{ color: colors.heading }}>
            {data.address.receiverName}
            <T muted style={{ fontWeight: '400' }}>
              {'  '}
              {data.address.phone}
            </T>
          </T>
          <T variant="caption" numberOfLines={2} style={{ color: colors.text }}>
            {data.address.fullAddress}
          </T>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.faint} />
      </Pressable>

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
        />
      ))}

      {/* Voucher sàn */}
      <View style={[ui.card, { paddingVertical: 4 }]}>
        <LinkRow
          icon="ticket-outline"
          title="Voucher của sàn"
          value={
            data.platformVoucher
              ? `-${formatMoney(data.platformVoucher.discount)}`
              : eligiblePlatform > 0
                ? `${eligiblePlatform} mã dùng được`
                : 'Nhập mã'
          }
          valueColor={data.platformVoucher ? colors.success : colors.primary}
          onPress={() => setVoucherFor('PLATFORM')}
        />
        {data.platformVoucher ? (
          <View style={{ paddingLeft: 40, paddingBottom: 10, marginTop: -4 }}>
            <T variant="caption">
              <T variant="caption" bold color={colors.heading}>
                {data.platformVoucher.code}
              </T>
              {'  '}
              {data.platformVoucher.name}
            </T>
          </View>
        ) : null}
        {data.voucherErrors
          .filter((v) => v.shopId === null)
          .map((v) => (
            <T key={v.code} variant="caption" color={colors.danger} style={{ paddingLeft: 40, paddingBottom: 8 }}>
              Mã {v.code}: {v.message}
            </T>
          ))}
      </View>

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
          <MoneyRow label={`Tiền hàng (${itemCount} sản phẩm)`} value={formatMoney(data.subtotal)} />
          <MoneyRow label="Phí vận chuyển" value={formatMoney(data.shippingFee)} />
          {data.shopDiscount > 0 ? (
            <MoneyRow label="Voucher của shop" value={`-${formatMoney(data.shopDiscount)}`} tone="discount" />
          ) : null}
          {data.platformDiscount > 0 ? (
            <MoneyRow label="Voucher của sàn" value={`-${formatMoney(data.platformDiscount)}`} tone="discount" />
          ) : null}
          <DashedLine />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T bold style={{ color: colors.heading }}>
              Tổng thanh toán
            </T>
            <T style={{ fontSize: 19, fontWeight: '800', letterSpacing: -0.3 }} color={colors.primary}>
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
        title={voucherFor === 'PLATFORM' ? 'Voucher của sàn' : `Voucher của ${voucherFor?.shop.name ?? 'shop'}`}
        options={voucherFor === 'PLATFORM' ? data.platformVouchers : (voucherFor?.vouchers ?? [])}
        current={
          voucherFor === 'PLATFORM'
            ? (data.platformVoucher?.code ?? null)
            : (voucherFor?.shopVoucher?.code ?? null)
        }
        allowCode={voucherFor === 'PLATFORM'}
        onPick={(code) =>
          voucherFor === 'PLATFORM'
            ? pickPlatformVoucher(code)
            : voucherFor && pickShopVoucher(voucherFor.shop.id, code)
        }
      />
    </Screen>
  );
}

function MethodOption({
  selected,
  disabled,
  icon,
  title,
  text,
  onSelect,
}: {
  selected: boolean;
  disabled?: boolean;
  icon: 'card-outline' | 'cash-outline';
  title: string;
  text: string;
  onSelect: () => void;
}) {
  return (
    <Pressable
      disabled={disabled || selected}
      onPress={onSelect}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderWidth: 1.5,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? '#FFF8F6' : '#fff',
        borderRadius: radius.card,
        padding: 12,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View
        style={{
          width: 42,
          height: 42,
          borderRadius: radius.md,
          backgroundColor: selected ? colors.primary : colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={22} color={selected ? '#fff' : colors.muted} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T bold style={{ color: colors.heading }}>
          {title}
        </T>
        <T variant="caption">{text}</T>
      </View>
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: radius.round,
          borderWidth: selected ? 6 : 1.5,
          borderColor: selected ? colors.primary : '#C9CDD4',
          backgroundColor: '#fff',
        }}
      />
    </Pressable>
  );
}

function ShopBlock({
  shop,
  error,
  onVoucher,
  edit,
}: {
  shop: CheckoutShop;
  error?: string;
  onVoucher: () => void;
  edit: LineEdit;
}) {
  const eligible = shop.vouchers.filter((v) => v.eligible).length;
  const count = shop.items.reduce((a, i) => a + i.quantity, 0);
  return (
    <View style={[ui.card, { padding: 0, overflow: 'hidden' }]}>
      <ShopHeader shop={shop.shop} />
      <View style={{ paddingHorizontal: space.md, gap: 12, paddingBottom: 4 }}>
        {shop.items.map((it) => (
          <LineRow key={it.cartItemId} item={it} edit={edit} />
        ))}
      </View>
      <View style={{ marginTop: space.sm, paddingHorizontal: space.md, borderTopWidth: 1, borderTopColor: colors.border }}>
        <LinkRow
          icon="pricetag-outline"
          title="Voucher của shop"
          value={
            shop.shopVoucher
              ? `-${formatMoney(shop.shopVoucher.discount)}`
              : shop.vouchers.length === 0
                ? 'Chưa có'
                : eligible > 0
                  ? `${eligible} mã dùng được`
                  : 'Xem mã'
          }
          valueColor={shop.shopVoucher ? colors.success : shop.vouchers.length === 0 ? colors.faint : colors.primary}
          disabled={shop.vouchers.length === 0 && !shop.shopVoucher}
          onPress={onVoucher}
        />
        {error ? (
          <T variant="caption" color={colors.danger} style={{ paddingLeft: 40, marginTop: -4, paddingBottom: 6 }}>
            {error}
          </T>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
          <View
            style={{
              width: 30,
              height: 30,
              borderRadius: radius.sm,
              backgroundColor: colors.primarySoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="car-outline" size={16} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <T>Vận chuyển GHN</T>
            <T variant="caption">{SHIPPING_SOURCE[shop.shippingFeeSource]}</T>
          </View>
          <T style={{ fontWeight: '600' }}>{formatMoney(shop.shippingFee)}</T>
        </View>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: '#FAFAFB',
          paddingHorizontal: space.md,
          paddingVertical: 12,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <T muted>Thành tiền ({count} sản phẩm)</T>
        <T style={{ fontWeight: '800', fontSize: 15 }} color={colors.primary}>
          {formatMoney(shop.total)}
        </T>
      </View>
    </View>
  );
}

function LineRow({ item, edit }: { item: CheckoutLine; edit: LineEdit }) {
  const { trackSaving } = edit;
  const unavailable = item.state === 'UNAVAILABLE' || item.state === 'OWN_PRODUCT';
  const [changing, setChanging] = useState(false);
  // Số lượng hiện ngay khi bấm, lưu sau khi khách dừng bấm
  const [qty, setQty] = useState(item.quantity);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unsaved = useRef(0);
  useEffect(() => {
    if (unsaved.current === 0) setQty(item.quantity);
  }, [item.quantity]);
  useEffect(
    () => () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
        trackSaving(-1);
      }
    },
    [trackSaving],
  );
  const changeQty = (next: number) => {
    const confirmed = item.quantity;
    setQty(next);
    if (timer.current !== null) clearTimeout(timer.current);
    else {
      unsaved.current += 1;
      trackSaving(1);
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      edit
        .saveQuantity(item, next)
        .catch(() => setQty(confirmed))
        .finally(() => {
          unsaved.current -= 1;
          trackSaving(-1);
        });
    }, QUANTITY_SAVE_DELAY);
  };

  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Thumb uri={item.image} size={72} dim={unavailable} />
      <View style={{ flex: 1, gap: 5 }}>
        <T numberOfLines={2} style={{ fontSize: 13.5, lineHeight: 19, fontWeight: '600', color: colors.heading }}>
          {item.productName}
        </T>
        {item.variantName ? (
          <VariantChip
            label={edit.switching === item.cartItemId ? 'Đang đổi…' : item.variantName}
            disabled={unavailable || edit.locked}
            onPress={() => setChanging(true)}
          />
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <T style={{ fontSize: 14.5, fontWeight: '800' }} color={colors.primary}>
              {formatMoney(item.price)}
            </T>
            {item.originalPrice && item.originalPrice > item.price ? (
              <T variant="caption" style={{ fontSize: 11, textDecorationLine: 'line-through', color: colors.faint }}>
                {formatMoney(item.originalPrice)}
              </T>
            ) : null}
          </View>
          {unavailable ? (
            <T variant="caption">x{item.quantity}</T>
          ) : (
            <QtyStepper value={qty} max={Math.max(item.available, 1)} onChange={changeQty} />
          )}
        </View>
        {item.state === 'NOT_ENOUGH_STOCK' ? (
          <T variant="caption" color={colors.warning}>
            Chỉ còn {item.available} sản phẩm
          </T>
        ) : item.state === 'OUT_OF_STOCK' ? (
          <Badge label="Tạm hết hàng" tone="danger" />
        ) : item.state === 'UNAVAILABLE' ? (
          <Badge label="Không còn bán" tone="danger" />
        ) : item.state === 'OWN_PRODUCT' ? (
          <Badge label="Sản phẩm của shop bạn" tone="warning" />
        ) : null}
      </View>
      {changing ? (
        <ChangeVariantSheet
          visible
          productId={item.productId}
          variantId={item.variantId}
          onClose={() => setChanging(false)}
          onPick={(variantId) => {
            setChanging(false);
            edit.changeVariant(item, variantId);
          }}
        />
      ) : null}
    </View>
  );
}

/** Ba bước mua hàng, đang ở bước 2 */
function Steps() {
  const steps = ['Giỏ hàng', 'Đặt hàng', 'Thanh toán'];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm }}>
      {steps.map((label, i) => {
        const done = i < 1;
        const current = i === 1;
        return (
          <View key={label} style={{ flex: i < steps.length - 1 ? 1 : 0, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ alignItems: 'center', gap: 4 }}>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: radius.round,
                  backgroundColor: done || current ? colors.primary : colors.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {done ? (
                  <Ionicons name="checkmark" size={14} color="#fff" />
                ) : (
                  <T bold color={current ? '#fff' : colors.muted} style={{ fontSize: 12 }}>
                    {i + 1}
                  </T>
                )}
              </View>
              <T variant="caption" color={current ? colors.primary : undefined} style={{ fontWeight: current ? '700' : '500', fontSize: 11 }}>
                {label}
              </T>
            </View>
            {i < steps.length - 1 ? (
              <View
                style={{
                  flex: 1,
                  height: 2,
                  borderRadius: 1,
                  marginHorizontal: 6,
                  marginBottom: 18,
                  backgroundColor: done ? colors.primary : colors.border,
                }}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
