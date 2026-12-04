/**
 * Hiển thị câu trả lời của trợ lý (giống apps/web/src/components/assistant/assistant-content.tsx): đoạn văn,
 * danh sách, **đậm**; mã [[P1]] thành thẻ sản phẩm ngay dưới dòng nhắc tới (giá thật từ database), [[D1]] thành
 * nút mở đơn.
 */
import { router } from 'expo-router';
import { Fragment, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Img, Ionicons, T } from '@/components/ui';
import { formatSold } from '@/features/shopping/catalog';
import type { AssistantOrderRef } from '@/lib/assistant-types';
import type { ProductCardData } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { colors, radius, space } from '@/theme';

const PRODUCT_REF = /\[\[(P\d{1,4})\]\]/g;
const INLINE = /(\*\*[^*\n]+\*\*|\[\[D\d{1,4}\]\])/g;

/** Chữ đang trả dần: bỏ khối câu gợi ý và mã ngắn chưa viết xong ở cuối */
export function cleanStreaming(text: string): string {
  return text
    .replace(/\[\[\s*g[oợ]i[\s\S]*$/i, '')
    .replace(/\[\[[^\]]*\]?$/, '')
    .replace(/\*\*$/, '');
}

/** Thẻ sản phẩm gọn trong khung chat; bấm để mở trang sản phẩm (chọn phân loại rồi mua) */
export function AssistantProductCard({ card }: { card: ProductCardData }) {
  const price = card.flash?.price ?? card.minPrice;
  const original =
    card.flash && card.flash.price < card.minPrice
      ? card.minPrice
      : card.originalPrice && card.originalPrice > card.minPrice
        ? card.originalPrice
        : null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/product/[id]', params: { id: card.id } })}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: 10,
        backgroundColor: colors.card,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 8,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: radius.md,
          backgroundColor: colors.neutralSoft,
          padding: 4,
        }}
      >
        <Img
          uri={card.image}
          style={{ flex: 1, backgroundColor: 'transparent' }}
          contentFit="contain"
        />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T
          numberOfLines={2}
          style={{ fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.heading }}
        >
          {card.shop.official ? '✓ ' : ''}
          {card.name}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {card.flash ? (
            <View
              style={{
                backgroundColor: colors.primary,
                borderRadius: radius.sm / 2,
                paddingHorizontal: 4,
              }}
            >
              <T color={colors.onPrimary} bold style={{ fontSize: 9.5 }}>
                FLASH
              </T>
            </View>
          ) : null}
          <T style={{ fontSize: 14, fontWeight: '800' }} color={colors.primary}>
            {card.maxPrice > card.minPrice && !card.flash ? 'Từ ' : ''}
            {formatMoney(price)}
          </T>
          {original ? (
            <T
              variant="caption"
              style={{ fontSize: 11, textDecorationLine: 'line-through', color: colors.faint }}
            >
              {formatMoney(original)}
            </T>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {card.ratingAvg !== null ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <Ionicons name="star" size={10} color={colors.star} />
              <T variant="caption" style={{ fontSize: 11 }}>
                {card.ratingAvg.toFixed(1)}
              </T>
            </View>
          ) : null}
          {card.soldCount > 0 ? (
            <T variant="caption" style={{ fontSize: 11 }}>
              Đã bán {formatSold(card.soldCount)}
            </T>
          ) : null}
          <T variant="caption" numberOfLines={1} style={{ fontSize: 11, flex: 1 }}>
            {card.shop.name}
          </T>
        </View>
        {!card.inStock ? (
          <T variant="caption" color={colors.danger} style={{ fontSize: 11, fontWeight: '600' }}>
            Hết hàng
          </T>
        ) : null}
      </View>
      <Ionicons
        name="chevron-forward"
        size={16}
        color={colors.faint}
        style={{ alignSelf: 'center' }}
      />
    </Pressable>
  );
}

function CardSlot({ card, streaming }: { card: ProductCardData | undefined; streaming: boolean }) {
  if (card) return <AssistantProductCard card={card} />;
  if (streaming)
    return <View style={{ height: 82, borderRadius: radius.card, backgroundColor: colors.bg }} />;
  return (
    <View
      style={{
        borderRadius: radius.md,
        backgroundColor: colors.bg,
        paddingHorizontal: 10,
        paddingVertical: 8,
      }}
    >
      <T variant="caption">Sản phẩm này không còn bán trên sàn.</T>
    </View>
  );
}

/** Chữ trong một dòng: **đậm** và mã đơn [[D1]] thành nút mở đơn */
function Inline({ text, orders }: { text: string; orders: Record<string, AssistantOrderRef> }) {
  const parts = text
    .replace(PRODUCT_REF, '')
    .replace(/[ \t]{2,}/g, ' ')
    .split(INLINE);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <T key={i} bold style={{ color: colors.heading, fontSize: 14.5, lineHeight: 22 }}>
              {part.slice(2, -2)}
            </T>
          );
        }
        const order = /^\[\[(D\d+)\]\]$/.exec(part);
        if (order) {
          const ref = orders[order[1]!];
          return ref ? (
            <T
              key={i}
              bold
              color={colors.primary}
              style={{ fontSize: 14, textDecorationLine: 'underline' }}
              onPress={() =>
                router.push({ pathname: '/account/orders/[id]', params: { id: ref.id } })
              }
            >
              {` ${ref.code} `}
            </T>
          ) : null;
        }
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}

type Block = { kind: 'p'; lines: string[] } | { kind: 'ul' | 'ol'; items: string[] };

function blocks(text: string): Block[] {
  const out: Block[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const ul = /^\s*[-*•]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const last = out[out.length - 1];
    if (ul || ol) {
      const kind = ul ? 'ul' : 'ol';
      const item = (ul ?? ol)![1]!;
      if (last && last.kind === kind) last.items.push(item);
      else out.push({ kind, items: [item] });
    } else if (!line.trim()) {
      out.push({ kind: 'p', lines: [] });
    } else if (last?.kind === 'p' && last.lines.length) {
      last.lines.push(line);
    } else {
      out.push({ kind: 'p', lines: [line] });
    }
  }
  return out.filter((b) => (b.kind === 'p' ? b.lines.length > 0 : b.items.length > 0));
}

const body = { fontSize: 14.5, lineHeight: 22 };

export function AssistantContent({
  text,
  cards,
  orders,
  streaming = false,
}: {
  text: string;
  cards: Record<string, ProductCardData>;
  orders: Record<string, AssistantOrderRef>;
  streaming?: boolean;
}) {
  const shown = new Set<string>();
  const cardsAfter = (line: string): ReactNode => {
    const refs = [...line.matchAll(PRODUCT_REF)].map((m) => m[1]!).filter((r) => !shown.has(r));
    if (!refs.length) return null;
    refs.forEach((r) => shown.add(r));
    return (
      <View style={{ gap: 8, marginTop: 8 }}>
        {refs.map((r) => (
          <CardSlot key={r} card={cards[r]} streaming={streaming} />
        ))}
      </View>
    );
  };
  return (
    <View style={{ gap: space.sm }}>
      {blocks(streaming ? cleanStreaming(text) : text).map((b, i) => {
        if (b.kind === 'p') {
          const joined = b.lines.join('\n');
          return (
            <View key={i}>
              <T style={body}>
                <Inline text={joined} orders={orders} />
              </T>
              {cardsAfter(joined)}
            </View>
          );
        }
        return (
          <View key={i} style={{ gap: 8 }}>
            {b.items.map((item, j) => (
              <View key={j}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <T style={[body, { color: colors.primary, fontWeight: '700', minWidth: 14 }]}>
                    {b.kind === 'ul' ? '•' : `${j + 1}.`}
                  </T>
                  <T style={[body, { flex: 1 }]}>
                    <Inline text={item} orders={orders} />
                  </T>
                </View>
                <View style={{ paddingLeft: 22 }}>{cardsAfter(item)}</View>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}
