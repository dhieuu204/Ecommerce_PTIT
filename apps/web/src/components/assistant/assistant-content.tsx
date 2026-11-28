import { IconPackage, IconPhotoOff, IconStarFilled } from '@tabler/icons-react';
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import { OfficialBadge } from '@/components/catalog/official-badge';
import { formatSold } from '@/components/catalog/product-card';
import { Skeleton } from '@/components/ui/skeleton';
import type { AssistantOrderRef } from '@/lib/assistant-types';
import type { ProductCardData } from '@/lib/catalog-types';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { AssistantAddToCart } from './assistant-add-to-cart';

const PRODUCT_REF = /\[\[(P\d{1,4})\]\]/g;
const INLINE = /(\*\*[^*\n]+\*\*|\[\[D\d{1,4}\]\])/g;

/**
 * Chữ đang trả dần: bỏ khối câu gợi ý (hiện riêng thành nút) và mã ngắn chưa viết xong ở cuối, để người
 * dùng không thấy "[[P" hay "[[goi-y: …" lấp ló.
 */
export function cleanStreaming(text: string): string {
  return text
    .replace(/\[\[\s*g[oợ]i[\s\S]*$/i, '')
    .replace(/\[\[[^\]]*\]?$/, '')
    .replace(/\*\*$/, '');
}

/**
 * Thẻ sản phẩm gọn trong khung trợ lý: giá, sao, đã bán lấy từ database (không phải chữ AI viết). Còn hàng thì có
 * nút Thêm vào giỏ (khách tự bấm).
 */
export function AssistantProductCard({
  card,
  onOpen,
}: {
  card: ProductCardData;
  onOpen?: () => void;
}) {
  const price = card.flash?.price ?? card.minPrice;
  const original =
    card.flash && card.flash.price < card.minPrice
      ? card.minPrice
      : card.originalPrice && card.originalPrice > card.minPrice
        ? card.originalPrice
        : null;
  return (
    <div className="rounded-xl bg-card p-2.5 ring-1 ring-ink/[0.08] transition hover:ring-navy/40">
      <Link to={`/san-pham/${card.id}`} onClick={onOpen} className="group flex gap-3">
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-mist">
          {card.image ? (
            <img src={card.image} alt="" loading="lazy" className="size-full object-contain" />
          ) : (
            <IconPhotoOff className="size-5 text-ink/30" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 text-[13px] leading-snug font-medium text-charcoal group-hover:text-navy">
            {card.shop.official && <OfficialBadge className="mr-1 align-[1px]" />}
            {card.name}
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
            {card.flash && (
              <span className="rounded-md bg-navy px-1 text-[10px] font-bold text-white">
                FLASH
              </span>
            )}
            <span className="text-sm font-bold text-navy tabular-nums">
              {card.maxPrice > card.minPrice && !card.flash && (
                <span className="mr-0.5 text-[11px] font-medium text-ink/50">Từ</span>
              )}
              {formatMoney(price)}
            </span>
            {original && (
              <span className="text-[11px] text-ink/40 line-through tabular-nums">
                {formatMoney(original)}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-ink/55">
            {card.ratingAvg !== null && (
              <span className="inline-flex items-center gap-0.5 font-medium text-ink/70">
                <IconStarFilled className="size-3 text-champagne" />
                {card.ratingAvg.toFixed(1)}
              </span>
            )}
            {card.soldCount > 0 && <span>Đã bán {formatSold(card.soldCount)}</span>}
            <span className="truncate">{card.shop.name}</span>
            {!card.inStock && <span className="font-medium text-red-600">Hết hàng</span>}
          </div>
        </div>
      </Link>
      {card.inStock && (
        <div className="pl-[76px]">
          <AssistantAddToCart productId={card.id} name={card.name} />
        </div>
      )}
    </div>
  );
}

function CardSlot({
  card,
  streaming,
  onOpen,
}: {
  card: ProductCardData | undefined;
  streaming: boolean;
  onOpen?: () => void;
}) {
  if (card) return <AssistantProductCard card={card} onOpen={onOpen} />;
  if (streaming) return <Skeleton className="h-[118px] rounded-xl" />;
  return (
    <div className="rounded-xl bg-mist px-3 py-2 text-xs text-ink/55">
      Sản phẩm này không còn bán trên sàn.
    </div>
  );
}

/** Chữ trong một dòng: **đậm** và mã đơn [[D1]] thành nút mở đơn; mã sản phẩm đã tách ra thành thẻ */
function Inline({
  text,
  orders,
  onOpen,
}: {
  text: string;
  orders: Record<string, AssistantOrderRef>;
  onOpen?: () => void;
}) {
  const parts = text
    .replace(PRODUCT_REF, '')
    .replace(/[ \t]{2,}/g, ' ')
    .split(INLINE);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong key={i} className="font-semibold text-charcoal">
              {part.slice(2, -2)}
            </strong>
          );
        }
        const order = /^\[\[(D\d+)\]\]$/.exec(part);
        if (order) {
          const ref = orders[order[1]!];
          return ref ? (
            <Link
              key={i}
              to={`/tai-khoan/don-mua/${ref.id}`}
              onClick={onOpen}
              className="mx-0.5 inline-flex items-center gap-1 rounded-lg bg-champagne-50 px-1.5 py-px align-[1px] text-xs font-semibold text-navy hover:underline"
            >
              <IconPackage className="size-3.5" />
              {ref.code}
            </Link>
          ) : null;
        }
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </>
  );
}

type Block = { kind: 'p'; lines: string[] } | { kind: 'ul' | 'ol'; items: string[] };

/** Tách chữ thành đoạn và danh sách ("- " hoặc "1. ") */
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

/**
 * Câu trả lời của trợ lý: định dạng đơn giản, mỗi sản phẩm được nhắc hiện thẻ ngay dưới dòng nhắc tới nó
 * (mỗi sản phẩm một thẻ). Thẻ lấy từ `cards` (máy chủ gửi, giá thật).
 */
export function AssistantContent({
  text,
  cards,
  orders,
  streaming = false,
  onOpen,
}: {
  text: string;
  cards: Record<string, ProductCardData>;
  orders: Record<string, AssistantOrderRef>;
  streaming?: boolean;
  onOpen?: () => void;
}) {
  const shown = new Set<string>();
  const cardsAfter = (line: string): ReactNode => {
    const refs = [...line.matchAll(PRODUCT_REF)].map((m) => m[1]!).filter((r) => !shown.has(r));
    if (!refs.length) return null;
    refs.forEach((r) => shown.add(r));
    return (
      <div className="mt-2 grid gap-2">
        {refs.map((r) => (
          <CardSlot key={r} card={cards[r]} streaming={streaming} onOpen={onOpen} />
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-2.5 text-sm leading-relaxed break-words text-ink">
      {blocks(streaming ? cleanStreaming(text) : text).map((b, i) => {
        if (b.kind === 'p') {
          const joined = b.lines.join('\n');
          return (
            <div key={i}>
              <p className="whitespace-pre-line">
                <Inline text={joined} orders={orders} onOpen={onOpen} />
              </p>
              {cardsAfter(joined)}
            </div>
          );
        }
        const List = b.kind === 'ul' ? 'ul' : 'ol';
        return (
          <List
            key={i}
            className={cn(
              'space-y-2.5 pl-5',
              b.kind === 'ul'
                ? 'list-disc marker:text-navy'
                : 'list-decimal marker:font-semibold marker:text-navy',
            )}
          >
            {b.items.map((item, j) => (
              <li key={j} className="pl-0.5">
                <Inline text={item} orders={orders} onOpen={onOpen} />
                {cardsAfter(item)}
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
