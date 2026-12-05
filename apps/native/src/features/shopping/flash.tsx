/**
 * Flash Sale (FLS-02, FLS-03), cùng quy tắc với web (apps/web/src/components/catalog/flash-strip.tsx và
 * components/home/home-flash-sale.tsx): giá đang bán của phân loại, dải đếm ngược ở trang sản phẩm, nhãn của dòng
 * giỏ/đặt hàng và khối Flash Sale trang chủ. Máy chủ mới là nơi quyết định giá khi đặt hàng; ở đây chỉ hiển thị.
 */
import type { Page } from '@san/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Img, Ionicons, Loading, T } from '@/components/ui';
import { GradientView } from '@/components/ui/gradient';
import { API, api } from '@/lib/api';
import type {
  FlashSaleCard,
  FlashSlot,
  LineFlash,
  ProductCardData,
  ProductFlashSale,
} from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { cardStyle, colors, radius, space } from '@/theme';
import { discountPercent, openProduct } from './catalog';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Giờ Việt Nam lệch UTC +7 (không đổi giờ theo mùa) */
const VN_OFFSET_MS = 7 * HOUR_MS;
/** Số tab khung giờ ở trang chủ: khung đang diễn ra + các khung kế tiếp có hàng */
const TAB_COUNT = 4;
/** Số thẻ mỗi khung */
const SLOT_SIZE = 20;

export const FLASH_KEY = ['shopping', 'flash'] as const;

const pad = (n: number) => String(n).padStart(2, '0');
const vnDay = (t: number) => Math.floor((t + VN_OFFSET_MS) / DAY_MS);

/** "HH:mm" theo giờ Việt Nam (tính tay, không phụ thuộc bảng múi giờ của máy) */
function vnClock(t: number): string {
  const d = new Date(t + VN_OFFSET_MS);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "HH:mm hôm nay" / "HH:mm ngày mai" / "HH:mm" */
function vnWhen(t: number, now: number): string {
  if (vnDay(t) === vnDay(now)) return `${vnClock(t)} hôm nay`;
  if (vnDay(t) === vnDay(now) + 1) return `${vnClock(t)} ngày mai`;
  return vnClock(t);
}

/** Thời gian còn lại dạng "HH:mm:ss" */
function hms(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** Đồng hồ chạy từng giây */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/**
 * Giá đang bán của phân loại: giá Flash khi khung đang chạy, phân loại có đăng ký, còn suất và rẻ hơn giá thường.
 * Giá gạch ngang lúc Flash là giá gốc (nếu có) hoặc giá bán thường, như giỏ hàng tính.
 */
export function effectivePrice(
  variant: { id: string; price: number; originalPrice: number | null },
  flash: ProductFlashSale | null,
): { price: number; originalPrice: number | null; flash: boolean } {
  const f = flash?.running ? flash.variants.find((v) => v.variantId === variant.id) : undefined;
  if (f && f.remaining > 0 && f.flashPrice < variant.price) {
    return {
      price: f.flashPrice,
      originalPrice: variant.originalPrice ?? variant.price,
      flash: true,
    };
  }
  return { price: variant.price, originalPrice: variant.originalPrice, flash: false };
}

/** Giá hiện trên thẻ sản phẩm: giá Flash thấp nhất khi đang chạy, giá gạch ngang theo đó (như web) */
export function cardPrice(p: ProductCardData): {
  price: number;
  originalPrice: number | null;
  flash: boolean;
} {
  if (p.flash && p.flash.price < p.minPrice) {
    return { price: p.flash.price, originalPrice: p.originalPrice ?? p.minPrice, flash: true };
  }
  return { price: p.minPrice, originalPrice: p.originalPrice, flash: false };
}

/** Chữ "FLASH ⚡ SALE" */
function FlashTitle({ size = 15, color = colors.onPrimary }: { size?: number; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      <T style={{ fontSize: size, fontWeight: '800', fontStyle: 'italic', color }}>FLASH</T>
      <Ionicons name="flash" size={size} color={colors.accent} />
      <T style={{ fontSize: size, fontWeight: '800', fontStyle: 'italic', color }}>SALE</T>
    </View>
  );
}

/** Nhãn nhỏ "⚡ Flash Sale" trên nền cam */
export function FlashBadge() {
  return (
    <GradientView
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
        alignSelf: 'flex-start',
        borderRadius: radius.sm - 2,
        paddingHorizontal: 6,
        paddingVertical: 1,
      }}
    >
      <Ionicons name="flash" size={10} color={colors.accent} />
      <T bold color={colors.onPrimary} style={{ fontSize: 10.5 }}>
        Flash Sale
      </T>
    </GradientView>
  );
}

/**
 * Dải Flash Sale ở trang sản phẩm: đang chạy thì đếm ngược tới lúc kết thúc và số suất còn của phân loại đang chọn;
 * sắp tới thì giờ mở bán và giá Flash thấp nhất. Tới giờ bắt đầu hoặc kết thúc thì tải lại sản phẩm để giá đổi theo.
 */
export function FlashStrip({
  flash,
  variantId,
  onTimeUp,
}: {
  flash: ProductFlashSale;
  variantId: string;
  onTimeUp: () => void;
}) {
  const now = useNow();
  const target = Date.parse(flash.running ? flash.endAt : flash.startAt);
  // Mỗi mốc chỉ báo một lần; tải lại xong khung có mốc mới (sắp mở → đang chạy) thì báo tiếp ở mốc đó
  const firedAt = useRef<number | null>(null);
  useEffect(() => {
    if (now >= target && firedAt.current !== target) {
      firedAt.current = target;
      onTimeUp();
    }
  }, [now, target, onTimeUp]);

  const mine = flash.variants.find((v) => v.variantId === variantId);
  const from = flash.variants.length ? Math.min(...flash.variants.map((v) => v.flashPrice)) : 0;
  let note: string;
  if (!flash.running) {
    note = `Giá Flash chỉ từ ${formatMoney(from)} · Mỗi khách tối đa ${flash.perUserLimit} sản phẩm`;
  } else if (!mine) {
    note = 'Phân loại đang chọn không có giá Flash Sale, chọn phân loại khác để mua giá Flash.';
  } else if (mine.remaining <= 0) {
    note = 'Phân loại này đã hết suất Flash Sale, đang bán giá thường.';
  } else {
    note = `Còn ${mine.remaining}/${mine.quantity} suất giá Flash · Mỗi khách tối đa ${flash.perUserLimit} sản phẩm`;
  }

  return (
    <View style={{ borderRadius: radius.md, overflow: 'hidden' }}>
      <GradientView
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: space.md,
          paddingVertical: 8,
          gap: space.sm,
        }}
      >
        <FlashTitle />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="time-outline" size={14} color={colors.onPrimary} />
          <T color={colors.onPrimary} style={{ fontSize: 12.5 }}>
            {flash.running ? 'Kết thúc trong ' : 'Mở bán lúc '}
            <T
              bold
              color={colors.onPrimary}
              style={{ fontSize: 12.5, fontVariant: ['tabular-nums'] }}
            >
              {flash.running ? hms(target - now) : vnWhen(target, now)}
            </T>
          </T>
        </View>
      </GradientView>
      <View
        style={{
          backgroundColor: colors.warningSoft,
          paddingHorizontal: space.md,
          paddingVertical: 7,
        }}
      >
        <T variant="caption" style={{ color: colors.text }}>
          {note}
        </T>
      </View>
    </View>
  );
}

/**
 * Nhãn của một dòng giỏ/đặt hàng (FLS-02): "Flash Sale" khi đang tính giá Flash; phân loại đang Flash Sale mà dòng
 * tính giá thường thì ghi lý do máy chủ trả (vượt suất, vượt giới hạn mỗi người).
 */
export function FlashLineTag({ flash }: { flash: LineFlash | null | undefined }) {
  if (!flash) return null;
  if (flash.itemId) return <FlashBadge />;
  if (!flash.note) return null;
  return (
    <T variant="caption" color={colors.warning}>
      {flash.note}
    </T>
  );
}

/** Chữ trên thanh suất của thẻ đang bán */
function stockText(quantity: number, sold: number): string {
  const left = quantity - sold;
  if (left <= 0) return 'Đã hết suất';
  if (left <= Math.max(2, quantity * 0.2)) return `Chỉ còn ${left} suất`;
  return `Đã bán ${sold}/${quantity}`;
}

/** Thẻ sản phẩm trong khối Flash Sale: ảnh, nhãn -%, giá Flash, thanh suất (khung sắp tới: giờ mở bán) */
function FlashCard({ product: p, opensAt }: { product: FlashSaleCard; opensAt?: string }) {
  const { flashPrice, originalPrice, quantity, sold } = p.flashSale;
  const pct = discountPercent(flashPrice, originalPrice);
  const soldOut = sold >= quantity;
  const fill = quantity > 0 ? Math.min(1, sold / quantity) : 0;
  return (
    <Pressable
      onPress={() => openProduct(p.id)}
      accessibilityLabel={p.name}
      style={({ pressed }) => [
        { width: 140, backgroundColor: colors.card, borderRadius: radius.card, padding: 6 },
        { borderWidth: 1, borderColor: colors.border },
        pressed && { opacity: 0.92 },
      ]}
    >
      <View style={{ backgroundColor: colors.neutralSoft, borderRadius: radius.md, padding: 8 }}>
        <Img
          uri={p.image}
          style={{
            width: '100%',
            aspectRatio: 1,
            backgroundColor: 'transparent',
            opacity: soldOut && !opensAt ? 0.5 : 1,
          }}
          contentFit="contain"
        />
        {pct > 0 ? (
          <View
            style={{
              position: 'absolute',
              top: 6,
              right: 6,
              backgroundColor: colors.primary,
              borderRadius: radius.sm - 2,
              paddingHorizontal: 5,
              paddingVertical: 1,
            }}
          >
            <T bold color={colors.onPrimary} style={{ fontSize: 10.5 }}>
              -{pct}%
            </T>
          </View>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 2, paddingTop: 6, gap: 2 }}>
        <T
          numberOfLines={2}
          style={{ minHeight: 32, fontSize: 12, lineHeight: 16, color: colors.heading }}
        >
          {p.name}
        </T>
        <T bold color={colors.primary} style={{ fontSize: 14 }}>
          {formatMoney(flashPrice)}
        </T>
        {pct > 0 ? (
          <T variant="caption" style={{ fontSize: 10.5, textDecorationLine: 'line-through' }}>
            {formatMoney(originalPrice)}
          </T>
        ) : null}
        <View
          style={{
            marginTop: 4,
            height: 16,
            borderRadius: radius.round,
            backgroundColor: colors.neutralSoft,
            overflow: 'hidden',
            justifyContent: 'center',
          }}
        >
          {!opensAt ? (
            <View
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: `${Math.round(Math.max(fill, 0.06) * 100)}%`,
                backgroundColor: colors.primaryBorder,
              }}
            />
          ) : null}
          <T center bold style={{ fontSize: 9.5, color: colors.heading }}>
            {opensAt ? `Mở bán lúc ${opensAt} · ${quantity} suất` : stockText(quantity, sold)}
          </T>
        </View>
      </View>
    </Pressable>
  );
}

/** Tab khung giờ: giờ bắt đầu - kết thúc và trạng thái */
function SlotTab({
  slot,
  active,
  now,
  onPress,
}: {
  slot: FlashSlot;
  active: boolean;
  now: number;
  onPress: () => void;
}) {
  const start = Date.parse(slot.startAt);
  const status = slot.running
    ? 'Đang diễn ra'
    : vnDay(start) > vnDay(now)
      ? 'Ngày mai'
      : 'Sắp diễn ra';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      style={{
        alignItems: 'center',
        paddingHorizontal: space.md,
        paddingVertical: 4,
        borderBottomWidth: 2,
        borderBottomColor: active ? colors.accent : 'transparent',
      }}
    >
      <T bold style={{ fontSize: 13, color: active ? colors.heading : colors.muted }}>
        {vnClock(start)} - {vnClock(Date.parse(slot.endAt))}
      </T>
      <T
        variant="caption"
        color={slot.running ? colors.primary : colors.muted}
        style={{ fontSize: 11 }}
      >
        {status}
      </T>
    </Pressable>
  );
}

/**
 * Khối Flash Sale trang chủ: khung giờ từ GET /flash-sales/slots, sản phẩm của khung từ GET /flash-sales?startAt=.
 * Lỗi tải hoặc không khung nào có hàng thì ẩn cả khối.
 */
export function FlashSaleSection() {
  const now = useNow();
  const qc = useQueryClient();
  const slots = useQuery({
    queryKey: [...FLASH_KEY, 'slots'],
    queryFn: () => api<FlashSlot[]>(`${API.market}/flash-sales/slots`),
    refetchInterval: 60_000,
  });
  const all = slots.data ?? [];
  const tabs = [
    ...all.filter((s) => s.running),
    ...all.filter((s) => !s.running && s.productCount > 0),
  ].slice(0, TAB_COUNT);
  const [picked, setPicked] = useState<string | null>(null);
  const slot =
    tabs.find((s) => s.startAt === picked) ?? tabs.find((s) => s.productCount > 0) ?? tabs[0];
  const live = !!slot?.running;

  // Hết giờ khung đang chạy: tải lại khung và sản phẩm (mỗi khung một lần)
  const liveEnd = all.find((s) => s.running)?.endAt;
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (liveEnd && now >= Date.parse(liveEnd) && handled.current !== liveEnd) {
      handled.current = liveEnd;
      setPicked(null);
      void qc.invalidateQueries({ queryKey: FLASH_KEY });
    }
  }, [now, liveEnd, qc]);

  const items = useQuery({
    queryKey: [...FLASH_KEY, 'items', slot?.startAt],
    queryFn: () =>
      api<Page<FlashSaleCard>>(`${API.market}/flash-sales`, {
        query: { startAt: slot!.startAt, pageSize: SLOT_SIZE },
      }),
    enabled: !!slot,
    refetchInterval: live ? 60_000 : false,
  });

  if (slots.isError || (slots.isSuccess && !tabs.some((s) => s.productCount > 0))) return null;
  if (!slot) return slots.isPending ? <Loading full={false} /> : null;
  const products = items.data?.items ?? [];
  const opensAt = live ? undefined : vnClock(Date.parse(slot.startAt));

  return (
    <View style={[cardStyle, { gap: space.sm, padding: space.md }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <FlashTitle size={20} color={colors.primary} />
        <View style={{ alignItems: 'flex-end' }}>
          <T variant="caption" style={{ fontSize: 10.5 }}>
            {live ? 'KẾT THÚC TRONG' : 'BẮT ĐẦU SAU'}
          </T>
          <T bold style={{ fontSize: 15, color: colors.heading, fontVariant: ['tabular-nums'] }}>
            {hms(Date.parse(live ? slot.endAt : slot.startAt) - now)}
          </T>
        </View>
      </View>
      {tabs.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {tabs.map((s) => (
            <SlotTab
              key={s.startAt}
              slot={s}
              active={s.startAt === slot.startAt}
              now={now}
              onPress={() => setPicked(s.startAt)}
            />
          ))}
        </ScrollView>
      ) : null}
      {items.isPending ? (
        <Loading full={false} />
      ) : products.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.sm }}
        >
          {products.map((p) => (
            <FlashCard key={p.id} product={p} opensAt={opensAt} />
          ))}
        </ScrollView>
      ) : (
        <T variant="caption" center style={{ paddingVertical: space.lg }}>
          Khung giờ này chưa có sản phẩm, bạn xem các khung sắp diễn ra nhé.
        </T>
      )}
    </View>
  );
}
