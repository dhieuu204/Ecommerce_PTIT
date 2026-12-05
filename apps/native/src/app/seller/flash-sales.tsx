/**
 * Kênh người bán › Flash Sale (FLS-01), như apps/web/src/pages/seller/flash-sales.tsx: chọn khung giờ của sàn,
 * thêm sản phẩm với giá Flash và số suất từng phân loại. Máy chủ tự kiểm luật (mức giảm tối thiểu, số suất không
 * vượt số còn bán); khung đã bắt đầu thì khóa.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import {
  Button,
  EmptyState,
  ErrorState,
  Field,
  Img,
  Ionicons,
  Loading,
  notify,
  Row,
  Screen,
  Sheet,
  T,
} from '@/components/ui';
import { ConfirmSheet } from '@/features/seller/ui';
import { useDebounced } from '@/hooks/use-debounced';
import { API, ApiError, api } from '@/lib/api';
import type { SellerProduct, SellerProductRow } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { errorMessage } from '@/lib/query';
import type { Page } from '@/lib/types';
import { flashDayLabel, flashRange } from '@/lib/vn-time';
import { cardStyle, colors, radius, space } from '@/theme';

/** Một khung ở Kênh người bán (GET /shops/me/flash-sales/slots) */
interface SellerSlot {
  startAt: string;
  endAt: string;
  running: boolean;
  productCount: number;
  myProductCount: number;
  /** Đã bắt đầu: không sửa được */
  locked: boolean;
}
interface Overview {
  rules: { minDiscountPercent: number; perUserLimit: number };
  slots: SellerSlot[];
}
/** Sản phẩm shop đã đăng ký trong một khung */
interface FlashProduct {
  productId: string;
  name: string;
  image: string | null;
  status: string;
  /** Lý do sàn gỡ khỏi khung (FLS-05); null = đang tham gia */
  removedReason: string | null;
  variants: Array<{
    variantId: string;
    variantName: string;
    price: number;
    available: number;
    flashPrice: number;
    quantity: number;
    sold: number;
  }>;
}

const KEY = ['seller', 'flash-sales'] as const;
const PATH = `${API.market}/shops/me/flash-sales`;
const variantLabel = (v: { option1Value: string | null; option2Value: string | null }) =>
  [v.option1Value, v.option2Value].filter(Boolean).join(', ') || 'Mặc định';
const percentOff = (flash: number, price: number) => Math.round((1 - flash / price) * 100);
const digits = (s: string) => Number(s.replace(/\D/g, ''));

export default function SellerFlashSalesScreen() {
  const { khung } = useLocalSearchParams<{ khung?: string }>();
  const [picked, setPicked] = useState<string | undefined>(
    typeof khung === 'string' ? khung : undefined,
  );
  const overview = useQuery({
    queryKey: [...KEY, 'slots'],
    queryFn: () => api<Overview>(`${PATH}/slots`),
  });
  const slots = overview.data?.slots ?? [];
  // Chỉ nhận khung có trong danh sách của máy chủ
  const slot = slots.find((s) => s.startAt === picked) ?? slots.find((s) => !s.locked) ?? slots[0];
  const rules = overview.data?.rules;

  return (
    <Screen
      padded
      edges={[]}
      refreshing={overview.isRefetching}
      onRefresh={() => void overview.refetch()}
    >
      <Stack.Screen options={{ title: 'Flash Sale' }} />
      <View style={{ gap: space.md }}>
        {rules ? (
          <T variant="caption">
            Đăng ký sản phẩm vào các khung giờ Flash Sale của sàn. Giá Flash thấp hơn giá bán ít
            nhất {rules.minDiscountPercent}%, mỗi khách mua tối đa {rules.perUserLimit} sản phẩm mỗi
            phân loại. Chỉ sửa được trước giờ bắt đầu khung.
          </T>
        ) : null}
        {overview.isPending ? (
          <Loading full={false} />
        ) : overview.isError ? (
          <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
        ) : slots.length === 0 ? (
          <EmptyState icon="flash-outline" title="Sàn chưa mở khung Flash Sale nào" />
        ) : (
          <>
            <SlotPicker slots={slots} active={slot?.startAt} onPick={setPicked} />
            {slot && rules ? <SlotPanel key={slot.startAt} slot={slot} rules={rules} /> : null}
          </>
        )}
      </View>
    </Screen>
  );
}

/** Các khung giờ, chia theo ngày; mỗi ô ghi số sản phẩm shop đã đăng ký */
function SlotPicker({
  slots,
  active,
  onPick,
}: {
  slots: SellerSlot[];
  active?: string;
  onPick: (startAt: string) => void;
}) {
  const days = new Map<string, SellerSlot[]>();
  for (const s of slots) {
    const label = s.running ? 'Đang diễn ra' : flashDayLabel(s.startAt);
    days.set(label, [...(days.get(label) ?? []), s]);
  }
  return (
    <View style={[cardStyle, { gap: space.sm }]}>
      {[...days.entries()].map(([label, list]) => (
        <View key={label} style={{ gap: 6 }}>
          <T variant="caption" bold>
            {label}
          </T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Row gap={6}>
              {list.map((s) => {
                const on = s.startAt === active;
                return (
                  <Pressable
                    key={s.startAt}
                    onPress={() => onPick(s.startAt)}
                    accessibilityState={{ selected: on }}
                    style={{
                      borderWidth: 1,
                      borderColor: on ? colors.primary : colors.border,
                      backgroundColor: on ? colors.primarySoft : colors.card,
                      borderRadius: radius.md,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                    }}
                  >
                    <Row gap={4}>
                      {s.locked ? (
                        <Ionicons
                          name="lock-closed"
                          size={12}
                          color={on ? colors.primary : colors.text}
                        />
                      ) : null}
                      <T bold color={on ? colors.primary : colors.text}>
                        {flashRange(s)}
                      </T>
                    </Row>
                    <T variant="caption">
                      {s.myProductCount
                        ? `${s.myProductCount} sản phẩm của bạn`
                        : 'Chưa có sản phẩm'}
                    </T>
                  </Pressable>
                );
              })}
            </Row>
          </ScrollView>
        </View>
      ))}
    </View>
  );
}

/** Sản phẩm của shop trong khung đang chọn */
function SlotPanel({ slot, rules }: { slot: SellerSlot; rules: Overview['rules'] }) {
  const qc = useQueryClient();
  const itemsKey = [...KEY, 'items', slot.startAt];
  const list = useQuery({
    queryKey: itemsKey,
    queryFn: () => api<FlashProduct[]>(PATH, { query: { startAt: slot.startAt } }),
  });
  const [editing, setEditing] = useState<FlashProduct | 'new' | null>(null);
  const [removing, setRemoving] = useState<FlashProduct | null>(null);
  const refresh = (data: FlashProduct[]) => {
    qc.setQueryData(itemsKey, data);
    void qc.invalidateQueries({ queryKey: [...KEY, 'slots'] });
  };

  return (
    <View style={{ gap: space.sm }}>
      <View style={[cardStyle, { gap: 6 }]}>
        <T bold>
          Khung {flashRange(slot)} · {slot.running ? 'Đang diễn ra' : flashDayLabel(slot.startAt)}
        </T>
        <T variant="caption">
          {slot.locked
            ? 'Khung đã bắt đầu nên không sửa, không bỏ sản phẩm được nữa.'
            : `Cả sàn có ${slot.productCount} sản phẩm trong khung này.`}
        </T>
        {!slot.locked ? (
          <Button icon="add" title="Thêm sản phẩm" onPress={() => setEditing('new')} />
        ) : null}
      </View>

      {list.isPending ? (
        <Loading full={false} />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState
          icon="flash-outline"
          title="Chưa có sản phẩm trong khung này"
          description={
            slot.locked
              ? 'Khung đã bắt đầu, bạn đăng ký cho các khung sắp tới nhé.'
              : 'Thêm sản phẩm, đặt giá Flash và số suất để bán trong khung giờ này.'
          }
        />
      ) : (
        list.data.map((p) => (
          <View key={p.productId} style={[cardStyle, { gap: space.sm }]}>
            <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
              <Img uri={p.image} size={56} style={{ borderRadius: radius.sm }} />
              <View style={{ flex: 1, gap: 2 }}>
                <T bold numberOfLines={2}>
                  {p.name}
                </T>
                {p.removedReason !== null ? (
                  <T variant="caption" color={colors.danger}>
                    Sàn đã gỡ khỏi khung này. Lý do: {p.removedReason}
                  </T>
                ) : null}
                {p.status !== 'ACTIVE' ? (
                  <T variant="caption" color={colors.warning}>
                    Sản phẩm đang ẩn hoặc bị gỡ nên không bán giá Flash.
                  </T>
                ) : null}
              </View>
            </Row>
            {p.variants.map((v) => (
              <Row
                key={v.variantId}
                between
                gap={6}
                style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }}
              >
                <View style={{ flex: 1 }}>
                  <T numberOfLines={1}>{v.variantName || 'Mặc định'}</T>
                  <T variant="caption">Giá bán {formatMoney(v.price)}</T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T bold color={colors.primary}>
                    {formatMoney(v.flashPrice)}{' '}
                    <T variant="caption">-{percentOff(v.flashPrice, v.price)}%</T>
                  </T>
                  <T variant="caption">
                    Đã bán {v.sold} / {v.quantity} suất
                  </T>
                </View>
              </Row>
            ))}
            {!slot.locked && p.removedReason === null ? (
              <Row>
                <Button
                  small
                  flex
                  variant="outline"
                  icon="create-outline"
                  title="Sửa"
                  onPress={() => setEditing(p)}
                />
                <Button
                  small
                  flex
                  variant="ghost"
                  icon="trash-outline"
                  title="Bỏ khỏi khung"
                  onPress={() => setRemoving(p)}
                />
              </Row>
            ) : null}
          </View>
        ))
      )}

      {editing ? (
        <EditSheet
          slot={slot}
          rules={rules}
          initial={editing === 'new' ? null : editing}
          exclude={(list.data ?? []).map((p) => p.productId)}
          onClose={() => setEditing(null)}
          onSaved={(data) => {
            refresh(data);
            setEditing(null);
          }}
        />
      ) : null}
      <ConfirmSheet
        visible={removing !== null}
        onClose={() => setRemoving(null)}
        title="Bỏ sản phẩm khỏi khung?"
        description={
          removing
            ? `"${removing.name}" sẽ không bán giá Flash trong khung ${flashRange(slot)}.`
            : undefined
        }
        confirmLabel="Bỏ khỏi khung"
        danger
        onConfirm={async () => {
          try {
            const data = await api<FlashProduct[]>(`${PATH}/${removing!.productId}`, {
              method: 'DELETE',
              query: { startAt: slot.startAt },
            });
            refresh(data);
            notify('Đã bỏ sản phẩm khỏi khung.');
          } catch (e) {
            notify(errorMessage(e));
            throw e;
          }
        }}
      />
    </View>
  );
}

interface VariantRow {
  on: boolean;
  flashPrice: string;
  quantity: string;
}

/** Giá Flash gợi ý: giảm đúng mức tối thiểu, làm tròn xuống tới 1.000đ */
const suggest = (price: number, minOff: number) =>
  String(Math.floor((price * (100 - minOff)) / 100 / 1000) * 1000);

/**
 * Thêm hoặc sửa một sản phẩm trong khung: chọn sản phẩm (khi thêm), rồi bật phân loại muốn bán giá Flash, nhập
 * giá Flash và số suất. Lỗi từng ô hiện ngay dưới ô đó.
 */
function EditSheet({
  slot,
  rules,
  initial,
  exclude,
  onClose,
  onSaved,
}: {
  slot: SellerSlot;
  rules: Overview['rules'];
  initial: FlashProduct | null;
  exclude: string[];
  onClose: () => void;
  onSaved: (data: FlashProduct[]) => void;
}) {
  const [productId, setProductId] = useState<string | null>(initial?.productId ?? null);
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const products = useQuery({
    queryKey: ['seller', 'products', 'flash-pick', q],
    queryFn: () =>
      api<Page<SellerProductRow>>(`${API.market}/shops/me/products`, {
        query: { status: 'ACTIVE', q: q || undefined, pageSize: 8 },
      }),
    enabled: !productId,
    placeholderData: keepPreviousData,
  });
  const detail = useQuery({
    queryKey: ['seller', 'product', productId],
    queryFn: () => api<SellerProduct>(`${API.market}/shops/me/products/${productId}`),
    enabled: !!productId,
  });

  const [rows, setRows] = useState<Record<string, VariantRow>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // Điền sẵn: dòng đã đăng ký giữ nguyên; phân loại mới gợi ý giá giảm đúng mức tối thiểu, 10 suất
  useEffect(() => {
    if (!detail.data) return;
    const next: Record<string, VariantRow> = {};
    for (const v of detail.data.variants) {
      const had = initial?.variants.find((x) => x.variantId === v.id);
      next[v.id] = had
        ? { on: true, flashPrice: String(had.flashPrice), quantity: String(had.quantity) }
        : {
            on: !initial && v.available > 0,
            flashPrice: suggest(v.price, rules.minDiscountPercent),
            quantity: String(Math.min(10, v.available)),
          };
    }
    setRows(next);
    setErrors({});
  }, [detail.data, initial, rules.minDiscountPercent]);

  const set = (id: string, patch: Partial<VariantRow>) =>
    setRows((r) => ({ ...r, [id]: { ...r[id]!, ...patch } }));
  const chosen = detail.data?.variants.filter((v) => rows[v.id]?.on) ?? [];

  const save = async () => {
    if (!productId || !chosen.length || saving) return;
    setSaving(true);
    setErrors({});
    try {
      const data = await api<FlashProduct[]>(PATH, {
        method: 'PUT',
        body: {
          startAt: slot.startAt,
          productId,
          variants: chosen.map((v) => ({
            variantId: v.id,
            flashPrice: digits(rows[v.id]!.flashPrice),
            quantity: digits(rows[v.id]!.quantity),
          })),
        },
      });
      notify(initial ? 'Đã lưu thay đổi.' : 'Đã thêm sản phẩm vào khung.');
      onSaved(data);
    } catch (e) {
      // Lỗi "variants.0.flashPrice" → ô giá Flash của phân loại thứ nhất đã gửi
      if (e instanceof ApiError && Object.keys(e.fields).length) {
        const mapped: Record<string, string> = {};
        for (const [k, msg] of Object.entries(e.fields)) {
          const m = /^variants\.(\d+)\.(\w+)$/.exec(k);
          const v = m ? chosen[Number(m[1])] : undefined;
          mapped[v && m ? `${v.id}.${m[2]}` : k] = msg;
        }
        setErrors(mapped);
        notify('Một vài ô chưa hợp lệ, bạn xem lại nhé.');
      } else {
        notify(errorMessage(e));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible
      onClose={() => !saving && onClose()}
      title={initial ? 'Sửa sản phẩm Flash Sale' : 'Thêm sản phẩm Flash Sale'}
      footer={
        productId ? (
          <Button
            title={initial ? 'Lưu thay đổi' : 'Thêm vào khung'}
            loading={saving}
            disabled={!chosen.length}
            onPress={() => void save()}
          />
        ) : undefined
      }
    >
      <View style={{ gap: space.md }}>
        <T variant="caption">
          Khung {flashRange(slot)}, {flashDayLabel(slot.startAt).toLowerCase()}. Giá Flash thấp hơn
          giá bán ít nhất {rules.minDiscountPercent}%; số suất không vượt số còn bán được.
        </T>
        {!productId ? (
          <>
            <Field
              placeholder="Tìm sản phẩm đang bán của shop…"
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
            />
            {products.isPending ? (
              <Loading full={false} />
            ) : products.isError ? (
              <ErrorState error={products.error} onRetry={() => void products.refetch()} />
            ) : products.data.items.length === 0 ? (
              <T muted>Không có sản phẩm đang bán phù hợp.</T>
            ) : (
              products.data.items.map((p) => {
                const added = exclude.includes(p.id);
                return (
                  <Pressable
                    key={p.id}
                    disabled={added}
                    onPress={() => setProductId(p.id)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.sm,
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      padding: 6,
                      opacity: added ? 0.5 : 1,
                    }}
                  >
                    <Img uri={p.image} size={40} style={{ borderRadius: radius.sm }} />
                    <View style={{ flex: 1 }}>
                      <T numberOfLines={1}>{p.name}</T>
                      <T variant="caption">
                        {formatMoney(p.minPrice)} · còn {p.totalAvailable}
                      </T>
                    </View>
                    {added ? <T variant="caption">Đã có trong khung</T> : null}
                  </Pressable>
                );
              })
            )}
          </>
        ) : detail.isPending ? (
          <Loading full={false} />
        ) : detail.isError ? (
          <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
        ) : (
          <>
            <Row between gap={6}>
              <T bold numberOfLines={1} style={{ flex: 1 }}>
                {detail.data.name}
              </T>
              {!initial ? (
                <Button
                  small
                  variant="ghost"
                  title="Chọn sản phẩm khác"
                  onPress={() => setProductId(null)}
                />
              ) : null}
            </Row>
            {detail.data.variants.map((v) => {
              const r = rows[v.id];
              if (!r) return null;
              const price = digits(r.flashPrice);
              const lockedOff = v.available === 0 && !r.on;
              return (
                <View
                  key={v.id}
                  style={{
                    borderWidth: 1,
                    borderColor: r.on ? colors.primary : colors.border,
                    borderRadius: radius.md,
                    padding: space.sm,
                    gap: space.sm,
                  }}
                >
                  <Pressable
                    disabled={lockedOff}
                    onPress={() => set(v.id, { on: !r.on })}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: r.on, disabled: lockedOff }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
                  >
                    <Ionicons
                      name={r.on ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={lockedOff ? colors.faint : colors.primary}
                    />
                    <View style={{ flex: 1 }}>
                      <T bold>{variantLabel(v)}</T>
                      <T variant="caption">
                        Giá bán {formatMoney(v.price)} · còn {v.available}
                      </T>
                    </View>
                  </Pressable>
                  {r.on ? (
                    <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
                      <View style={{ flex: 1 }}>
                        <Field
                          label={
                            price > 0 && price < v.price
                              ? `Giá Flash (đ) -${percentOff(price, v.price)}%`
                              : 'Giá Flash (đ)'
                          }
                          keyboardType="number-pad"
                          value={r.flashPrice}
                          onChangeText={(flashPrice) => set(v.id, { flashPrice })}
                          error={errors[`${v.id}.flashPrice`]}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Field
                          label="Số suất"
                          keyboardType="number-pad"
                          value={r.quantity}
                          onChangeText={(quantity) => set(v.id, { quantity })}
                          error={errors[`${v.id}.quantity`]}
                        />
                      </View>
                    </Row>
                  ) : null}
                </View>
              );
            })}
            {errors.startAt ? <T color={colors.danger}>{errors.startAt}</T> : null}
          </>
        )}
      </View>
    </Sheet>
  );
}
