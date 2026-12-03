import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Skeleton } from '@/components/ui/skeleton';
import { type BannerSlot, useBanners } from '@/hooks/use-banners';
import { cn } from '@/lib/utils';

/** Một banner chỉ là ảnh (chữ nằm sẵn trong ảnh), bấm vào thì sang trang tương ứng */
interface BannerImage {
  src: string;
  /** Mô tả ảnh cho trình đọc màn hình: chính là chữ in trên banner (hoặc tên sản phẩm trong ảnh) */
  alt: string;
  to: string;
}

interface Banner extends BannerImage {
  /** Ảnh HK Shop thế vào khi ảnh admin tải lên không mở được */
  fallback?: BannerImage;
}

/** Mỗi banner hiện bao lâu trước khi tự chuyển */
const SLIDE_MS = 6000;

/**
 * Banner HK Shop có sẵn (public/home/banners, dựng bằng scripts/render-home-banners.mjs từ ảnh sản phẩm demo),
 * dùng khi admin chưa đặt banner cho vị trí đó (trang /quan-tri/banner, ADM-03). Khung banner tỉ lệ 23:10;
 * ảnh khác tỉ lệ bị cắt bớt mép.
 */
const SLIDES: Banner[] = [
  {
    src: '/home/banners/hero-dien-thoai.webp',
    alt: 'iPhone, Galaxy chính hãng: giá tốt mỗi ngày từ các shop đã được sàn kiểm duyệt',
    to: '/danh-muc/dien-thoai',
  },
  {
    src: '/home/banners/hero-laptop.webp',
    alt: 'Mỏng nhẹ, mạnh mẽ: MacBook, iPad và laptop Windows, giao tận nơi qua GHN',
    to: '/danh-muc/laptop',
  },
  {
    src: '/home/banners/hero-am-thanh.webp',
    alt: 'Nghe thật hay, đeo thật chất: tai nghe, đồng hồ thông minh từ các shop uy tín',
    to: '/danh-muc/am-thanh',
  },
  {
    src: '/home/banners/hero-phu-kien.webp',
    alt: 'Phụ kiện chính hãng: sạc nhanh, ốp lưng, pin dự phòng từ nhiều shop',
    to: '/danh-muc/phu-kien',
  },
];

const SIDE_BANNERS: Banner[] = [
  {
    src: '/home/banners/side-cod.webp',
    alt: 'Nhận hàng rồi mới trả tiền: thanh toán khi nhận hàng (COD)',
    to: '/tim-kiem?sort=best_selling',
  },
  {
    src: '/home/banners/side-nhieu-shop.webp',
    alt: 'Một giỏ hàng, nhiều shop: thanh toán một lần qua VNPay',
    to: '/tim-kiem?sort=newest',
  },
];

/** Ảnh của banner; tải lỗi thì lùi về ảnh HK Shop */
function useBannerImage(b: Banner): [BannerImage, () => void] {
  const [failed, setFailed] = useState(false);
  return [failed && b.fallback ? b.fallback : b, () => setFailed(true)];
}

/** Banner admin đặt cho một vị trí; chưa có thì banner HK Shop. null = đang tải */
function useSlotBanners(slot: BannerSlot, defaults: Banner[]): Banner[] | null {
  const q = useBanners();
  if (q.isPending) return null;
  const own = (q.data ?? []).filter((b) => b.slot === slot);
  if (own.length === 0) return defaults;
  return own.map((b, i) => ({
    src: b.imageUrl,
    alt: b.alt,
    to: b.link,
    fallback: defaults[i % defaults.length],
  }));
}

/** Một slide của banner trượt: ảnh phủ kín khung, mờ dần khi chuyển */
function HeroSlide({ banner, active, first }: { banner: Banner; active: boolean; first: boolean }) {
  const [image, onError] = useBannerImage(banner);
  return (
    <Link
      to={image.to}
      aria-hidden={!active}
      tabIndex={active ? 0 : -1}
      className={cn(
        'absolute inset-0 transition-opacity duration-700 ease-out outline-none focus-visible:ring-2 focus-visible:ring-champagne focus-visible:ring-inset',
        active ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
    >
      <img
        src={image.src}
        alt={image.alt}
        onError={onError}
        decoding="async"
        // Banner đầu tải ngay (ảnh lớn nhất màn hình đầu), các banner sau tải nhẹ
        loading={first ? 'eager' : 'lazy'}
        fetchPriority={first ? 'high' : 'low'}
        className={cn(
          'size-full object-cover transition-transform duration-[1600ms] ease-out motion-reduce:transition-none',
          active ? 'scale-100' : 'scale-[1.03]',
        )}
      />
    </Link>
  );
}

/** Banner nhỏ ở cột phải */
function SideBanner({ banner }: { banner: Banner }) {
  const [image, onError] = useBannerImage(banner);
  return (
    <Link
      to={image.to}
      className="group overflow-hidden rounded-3xl bg-ivory-200 outline-none focus-visible:ring-2 focus-visible:ring-champagne"
    >
      <img
        src={image.src}
        alt={image.alt}
        onError={onError}
        decoding="async"
        className="aspect-[23/10] size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] lg:aspect-auto"
      />
    </Link>
  );
}

/** Nút ‹ › tròn trắng hai bên banner */
function Arrow({ dir, onClick }: { dir: 'prev' | 'next'; onClick: () => void }) {
  const Icon = dir === 'prev' ? IconChevronLeft : IconChevronRight;
  return (
    <button
      type="button"
      aria-label={dir === 'prev' ? 'Banner trước' : 'Banner sau'}
      onClick={onClick}
      className={cn(
        'absolute top-1/2 z-20 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-card/90 text-charcoal opacity-0 shadow-[0_8px_24px_-12px_rgba(15,26,61,0.35)] transition group-hover/hero:opacity-100 hover:bg-navy hover:text-white focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-champagne focus-visible:outline-none md:flex',
        dir === 'prev' ? 'left-4' : 'right-4',
      )}
    >
      <Icon className="size-5 [stroke-width:2]" />
    </button>
  );
}

/** Banner trượt bên trái: ảnh mờ dần sang ảnh sau, mũi tên hiện khi rê chuột, chấm chọn banner ở dưới */
function HeroCarousel({ slides }: { slides: Banner[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  const go = (i: number) => setIndex((i + count) % count);

  // Tự chuyển sau 6 giây; dừng khi rê chuột/focus; người dùng chọn giảm chuyển động thì không tự chuyển
  useEffect(() => {
    if (paused || count < 2) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setTimeout(() => setIndex((i) => (i + 1) % count), SLIDE_MS);
    return () => window.clearTimeout(t);
  }, [index, paused, count]);

  // Vuốt trái/phải trên điện thoại để đổi banner
  const touchX = useRef<number | null>(null);
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0]!.clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
  };

  return (
    <div
      aria-roledescription="carousel"
      aria-label="Banner nổi bật"
      className="group/hero relative aspect-[23/10] overflow-hidden rounded-3xl bg-ivory-200"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(e) => {
        touchX.current = e.touches[0]!.clientX;
      }}
      onTouchEnd={onTouchEnd}
    >
      {slides.map((s, i) => (
        <HeroSlide key={s.src} banner={s} active={i === index} first={i === 0} />
      ))}

      {count > 1 && (
        <>
          <Arrow dir="prev" onClick={() => go(index - 1)} />
          <Arrow dir="next" onClick={() => go(index + 1)} />
        </>
      )}

      {/* Chấm chọn banner: chấm đang xem dài ra thành vạch cam */}
      <div className="absolute inset-x-0 bottom-3 z-20 flex items-center justify-center gap-1 md:bottom-4">
        {slides.map((s, i) => (
          <button
            key={s.src}
            type="button"
            aria-label={`Xem banner ${i + 1}`}
            aria-current={i === index}
            onClick={() => go(i)}
            className="flex h-5 items-center justify-center rounded-full px-0.5 outline-none focus-visible:ring-2 focus-visible:ring-champagne"
          >
            <span
              className={cn(
                'block h-1.5 rounded-full shadow-sm transition-all duration-300',
                i === index ? 'w-5 bg-navy' : 'w-1.5 bg-white/80 hover:bg-white',
              )}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Đầu trang chủ kiểu Shopee: banner trượt chiếm 2/3 bên trái, 2 banner nhỏ xếp chồng bên phải; tất cả chỉ là
 * ảnh có link. Banner tự chuyển sau 6 giây, dừng khi rê chuột/focus; người dùng chọn giảm chuyển động thì
 * không tự chuyển.
 */
export function HomeHero() {
  const slides = useSlotBanners('HERO', SLIDES);
  const own = useSlotBanners('SIDE', SIDE_BANNERS);
  // Khung có 2 ô: admin mới đặt một banner thì ô còn lại dùng banner HK Shop
  const side = own && [...own, ...SIDE_BANNERS.slice(own.length)];
  return (
    <section className="mx-auto max-w-7xl px-4 pt-4 md:pt-5">
      <div className="grid gap-3 lg:grid-cols-[2fr_1fr] lg:gap-4">
        {slides ? (
          // Danh sách đổi thì dựng lại từ banner đầu
          <HeroCarousel key={slides.map((s) => s.src).join()} slides={slides} />
        ) : (
          <Skeleton className="aspect-[23/10] rounded-3xl" />
        )}
        {/* 2 ô nhỏ ẩn trên điện thoại: chữ trong ảnh quá nhỏ để đọc */}
        <div className="hidden grid-cols-2 gap-3 sm:grid lg:grid-cols-1 lg:grid-rows-2 lg:gap-4">
          {side
            ? side.map((b) => <SideBanner key={b.src} banner={b} />)
            : SIDE_BANNERS.map((b) => (
                <Skeleton
                  key={b.src}
                  className="aspect-[23/10] size-full rounded-3xl lg:aspect-auto"
                />
              ))}
        </div>
      </div>
    </section>
  );
}
