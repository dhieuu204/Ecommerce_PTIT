import {
  IconBuildingStore,
  IconCalendar,
  IconMessage2,
  IconPackage,
  IconPlayerPause,
  IconRosetteDiscountCheckFilled,
  IconStarFilled,
  IconUsers,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useTitle } from '@/hooks/use-site';
import { AffiliateLinkButton } from '@/components/affiliate/affiliate-link-button';
import {
  useBrowseState,
  useProductSearch,
  type ProductSearchParams,
} from '@/components/catalog/browse-query';
import {
  Breadcrumb,
  CatalogBrowse,
  ChipRow,
  chipClass,
  NoProducts,
  NotFoundBlock,
  ProductResults,
} from '@/components/catalog/browse-parts';
import { OfficialBadge } from '@/components/catalog/official-badge';
import { FreeShipLine, VacationNotice } from '@/components/catalog/shop-policy';
import { VoucherTicket } from '@/components/catalog/voucher-ticket';
import { ChatWithShopButton } from '@/components/chat/chat-with-shop-button';
import { LoadError } from '@/components/console/empty-state';
import { ShopLogo } from '@/components/console/shop-logo';
import { ImagesBlock } from '@/components/home/home-blocks';
import { ProductRow, SectionTitle } from '@/components/home/home-sections';
import { ReportButton } from '@/components/moderation/report-button';
import { ShopEngagement } from '@/components/reviews/engagement';
import { ReviewsSection } from '@/components/reviews/review-list';
import { formatCount, formatRating } from '@/components/reviews/stars';
import { RichText } from '@/components/rich-text';
import { Skeleton } from '@/components/ui/skeleton';
import { useAffiliateLanding } from '@/hooks/use-my-affiliate';
import { API, ApiError, api } from '@/lib/api';
import type { ProductSort, PublicShop, Voucher } from '@/lib/catalog-types';
import type { PublicSection } from '@/lib/section-types';
import { cn } from '@/lib/utils';
import { CARD, CardTitle } from '@/pages/checkout/checkout-parts';

const SORTS: ProductSort[] = ['newest', 'best_selling', 'rating', 'price_asc', 'price_desc'];

/** Chiều cao lớn nhất của thanh đầu trang dính trên cùng (điện thoại) */
const STICKY_HEADER_PX = 128;
/** Số thẻ một hàng ở tab Trang chủ shop (5 cột trên màn lớn) */
const ROW_SIZE = 5;

/** Hàng bán chạy của shop: dùng chung cho hàng "Bán chạy nhất" và nền bìa dự phòng (một lần tải) */
const bestSelling = (shopId: string): ProductSearchParams => ({
  shopId,
  sort: 'best_selling',
  pageSize: 10,
});

type Tab = 'home' | 'products' | 'reviews';
/** Tab nằm trên đường dẫn (?tab=san-pham, ?tab=danh-gia) để gửi link vẫn đúng; Trang chủ shop không có tham số */
const TAB_PARAM: Record<Tab, string | undefined> = {
  home: undefined,
  products: 'san-pham',
  reviews: 'danh-gia',
};
const tabOf = (param: string | null): Tab =>
  param === 'san-pham' ? 'products' : param === 'danh-gia' ? 'reviews' : 'home';
/** Đường dẫn tới tab Sản phẩm kèm bộ lọc, dùng cho các nút "Xem tất cả" */
const productsLink = (extra: Record<string, string> = {}) =>
  `?${new URLSearchParams({ tab: 'san-pham', ...extra }).toString()}`;

const monthYear = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  month: 'numeric',
  year: 'numeric',
});

/** "6/2026" */
function joinedText(iso: string) {
  const parts = monthYear.formatToParts(new Date(iso));
  const m = parts.find((p) => p.type === 'month')?.value;
  const y = parts.find((p) => p.type === 'year')?.value;
  return `${m}/${y}`;
}

function Stat({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof IconPackage;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5 text-sm">
      <Icon className="size-[1.125rem] shrink-0 text-navy [stroke-width:1.75]" />
      <div className="min-w-0">
        <dt className="text-[13px] leading-4 text-ink/55">{label}</dt>
        <dd className="truncate font-semibold text-charcoal">{children}</dd>
      </div>
    </div>
  );
}

// ----- Ảnh bìa -----

/**
 * Ảnh bìa gian hàng (SHP-07), khung 4:1. Shop chưa đặt ảnh bìa (hoặc ảnh lỗi) thì dùng nền dự phòng: màu nhạt
 * của sàn và ảnh vài sản phẩm bán chạy của chính shop.
 */
function ShopCover({ shop }: { shop: PublicShop }) {
  const [broken, setBroken] = useState(false);
  if (shop.coverUrl && !broken) {
    return (
      <img
        src={shop.coverUrl}
        alt={`Ảnh bìa ${shop.name}`}
        className="aspect-[4/1] w-full bg-page object-cover"
        onError={() => setBroken(true)}
      />
    );
  }
  return <CoverFallback shop={shop} />;
}

function CoverFallback({ shop }: { shop: PublicShop }) {
  const best = useProductSearch(bestSelling(shop.id), !shop.suspended);
  const images = (best.data?.items ?? [])
    .map((p) => p.image)
    .filter((src): src is string => !!src)
    .slice(0, 4);
  return (
    <div
      aria-hidden
      className="relative aspect-[4/1] w-full overflow-hidden bg-gradient-to-r from-champagne-50 via-page to-card"
    >
      <span className="absolute -top-1/2 right-[-6%] aspect-square w-[60%] rounded-full bg-navy/[0.05]" />
      <span className="absolute -bottom-[70%] -left-[8%] aspect-square w-[26%] rounded-full border-2 border-navy/10" />
      <div className="absolute inset-y-[16%] right-[2%] flex w-[56%] items-center justify-end gap-[2%]">
        {images.map((src, i) => (
          <img
            key={i}
            src={src}
            alt=""
            loading="lazy"
            className="aspect-square h-full object-contain mix-blend-multiply"
          />
        ))}
      </div>
    </div>
  );
}

// ----- Phần đầu trang -----

function ShopHeader({ shop }: { shop: PublicShop }) {
  return (
    <ShopEngagement
      shop={shop}
      actions={<ChatWithShopButton shopId={shop.id} className="h-10 rounded-lg" />}
    >
      {({ followerCount, buttons }) => (
        <section className={cn(CARD, 'overflow-hidden')}>
          <ShopCover shop={shop} />
          <div className="grid gap-5 px-4 pb-5 md:px-6 md:pb-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-end">
            <div className="flex min-w-0 items-start gap-3 sm:gap-4">
              {/* Logo đè lên mép dưới ảnh bìa */}
              <ShopLogo
                url={shop.logoUrl}
                className="-mt-6 size-16 bg-card shadow-[0_6px_16px_-8px_rgba(15,26,61,0.35)] ring-4 ring-card sm:-mt-8 sm:size-20 md:-mt-12 md:size-28"
              />
              <div className="min-w-0 flex-1 pt-3">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h1 className="text-xl font-bold tracking-tight text-charcoal md:text-2xl">
                    {shop.name}
                  </h1>
                  {shop.suspended ? (
                    <span className="rounded-md bg-ink/10 px-2 py-0.5 text-xs font-medium text-ink/70">
                      Tạm ngừng bán
                    </span>
                  ) : (
                    <IconRosetteDiscountCheckFilled className="size-5 text-navy" />
                  )}
                  {shop.official && !shop.suspended && <OfficialBadge size="md" />}
                  <ReportButton targetType="SHOP" targetId={shop.id} shopId={shop.id} />
                </div>
                {shop.provinceName && (
                  <div className="mt-0.5 text-[13px] text-ink/55">
                    Gửi hàng từ {shop.provinceName}
                  </div>
                )}
                <FreeShipLine freeShip={shop.freeShip} className="mt-1" />
                <div className="mt-3">{buttons}</div>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-ink/[0.06] pt-4 lg:mt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
              {!shop.suspended && (
                <Stat icon={IconPackage} label="Sản phẩm">
                  {shop.productCount.toLocaleString('vi-VN')}
                </Stat>
              )}
              <Stat icon={IconStarFilled} label="Đánh giá">
                {shop.ratingAvg !== null && shop.ratingCount > 0
                  ? `${formatRating(shop.ratingAvg)} (${formatCount(shop.ratingCount)})`
                  : 'Chưa có'}
              </Stat>
              <Stat icon={IconUsers} label="Người theo dõi">
                {followerCount.toLocaleString('vi-VN')}
              </Stat>
              <Stat icon={IconCalendar} label="Tham gia">
                {joinedText(shop.joinedAt)}
              </Stat>
            </dl>
          </div>
        </section>
      )}
    </ShopEngagement>
  );
}

/** Thanh tab của gian hàng: Trang chủ shop, Sản phẩm, Đánh giá */
function ShopNav({ shop, tab, onTab }: { shop: PublicShop; tab: Tab; onTab: (t: Tab) => void }) {
  const tabs: Array<{ key: Tab; label: string; icon: typeof IconPackage; count?: number }> = [
    { key: 'home', label: 'Trang chủ shop', icon: IconBuildingStore },
    { key: 'products', label: 'Sản phẩm', icon: IconPackage, count: shop.productCount },
    { key: 'reviews', label: 'Đánh giá', icon: IconMessage2, count: shop.ratingCount },
  ];
  return (
    <div
      role="tablist"
      aria-label="Nội dung shop"
      className={cn(
        CARD,
        'flex gap-1 overflow-x-auto px-2 [scrollbar-width:none] md:px-3 [&::-webkit-scrollbar]:hidden',
      )}
    >
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={tab === t.key}
          onClick={() => onTab(t.key)}
          className={cn(
            'inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-3.5 text-sm whitespace-nowrap transition sm:px-4',
            tab === t.key
              ? 'border-navy font-semibold text-navy'
              : 'border-transparent text-ink/60 hover:text-navy',
          )}
        >
          <t.icon className="size-[1.125rem] [stroke-width:1.75]" />
          {t.label}
          {t.count !== undefined && (
            <span
              className={cn(
                'rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums',
                tab === t.key ? 'bg-champagne-50 text-navy' : 'bg-page text-ink/50',
              )}
            >
              {t.count.toLocaleString('vi-VN')}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

// ----- Tab Trang chủ shop -----

function ShopVouchers({ shopId }: { shopId: string }) {
  const q = useQuery({
    queryKey: ['shop-vouchers', shopId],
    queryFn: () => api<Voucher[]>(`${API.market}/shops/${shopId}/vouchers`),
  });
  // Không có voucher (hoặc lỗi tải): không hiện khối này, phần hàng bên dưới vẫn dùng được
  if (q.isError || (q.data && q.data.length === 0)) return null;
  return (
    <section className={cn(CARD, 'mt-4 p-5')}>
      <CardTitle>Mã giảm giá của shop</CardTitle>
      <div className="mt-3.5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {q.isPending
          ? Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-24 rounded-lg" />)
          : q.data.map((v) => <VoucherTicket key={v.id} voucher={v} />)}
      </div>
    </section>
  );
}

/** Nhóm hàng và danh mục shop đang bán, bấm là sang tab Sản phẩm đã lọc */
function ShopCategories({ shop }: { shop: PublicShop }) {
  return (
    <section className={cn(CARD, 'mt-4 p-5')}>
      <CardTitle>Danh mục của shop</CardTitle>
      <ChipRow className="mt-3.5">
        {shop.groups.map((g) => (
          <Link key={g.id} to={productsLink({ nhom: g.id })} className={chipClass(false)}>
            {g.name}
            <span className="text-xs font-normal text-ink/45 tabular-nums">{g.productCount}</span>
          </Link>
        ))}
        {shop.categories.map((c) => (
          <Link key={c.id} to={productsLink({ 'danh-muc': c.slug })} className={chipClass(false)}>
            {c.name}
            <span className="text-xs font-normal text-ink/45 tabular-nums">{c.productCount}</span>
          </Link>
        ))}
      </ChipRow>
    </section>
  );
}

/** Một hàng sản phẩm có tiêu đề và "Xem tất cả"; tải xong mà không có hàng thì ẩn */
function ShopRow({
  title,
  params,
  rows,
  more,
}: {
  title: string | null;
  params: ProductSearchParams;
  rows: 1 | 2;
  more: string;
}) {
  const q = useProductSearch(params);
  const items = (q.data?.items ?? []).slice(0, rows * ROW_SIZE);
  if (q.isError || (q.isSuccess && items.length === 0)) return null;
  return (
    <section className="mt-7">
      <SectionTitle title={title ?? ''} more={more} />
      <ProductRow items={items} loading={q.isPending} rows={rows} />
    </section>
  );
}

/** Một khối của trang shop (SHP-08) */
function ShopBlock({ shop, section: s }: { shop: PublicShop; section: PublicSection }) {
  switch (s.type) {
    case 'VOUCHERS':
      return <ShopVouchers shopId={shop.id} />;
    case 'CATEGORIES':
      return shop.categories.length + shop.groups.length > 1 ? (
        <ShopCategories shop={shop} />
      ) : null;
    case 'PRODUCTS': {
      const { productIds, groupId, pinned, categoryId, sort, rows = 1 } = s.config;
      if (productIds?.length) {
        if (!s.products?.length) return null;
        return (
          <section className="mt-7">
            {s.title && <SectionTitle title={s.title} />}
            <ProductRow items={s.products.slice(0, rows * ROW_SIZE)} loading={false} rows={rows} />
          </section>
        );
      }
      const category = shop.categories.find((c) => c.id === categoryId);
      const params: ProductSearchParams = {
        shopId: shop.id,
        groupId: groupId ?? undefined,
        pinned: pinned ? 'true' : undefined,
        categoryId: categoryId ?? undefined,
        // Nhóm và hàng ghim theo thứ tự shop xếp
        sort: groupId || pinned ? undefined : (sort ?? 'best_selling'),
        pageSize: rows * ROW_SIZE,
      };
      return (
        <ShopRow
          title={s.title}
          params={params}
          rows={rows}
          more={productsLink({
            ...(groupId ? { nhom: groupId } : {}),
            ...(category ? { 'danh-muc': category.slug } : {}),
            ...(!groupId && !pinned && sort && sort !== 'newest' ? { sort } : {}),
          })}
        />
      );
    }
    case 'IMAGES':
      return <ImagesBlock section={s} className="mt-7" />;
    case 'TEXT':
      return (
        <section className={cn(CARD, 'mt-7 p-5')}>
          {s.title && <CardTitle>{s.title}</CardTitle>}
          <div className={cn(s.title && 'mt-3')}>
            <RichText text={s.config.content ?? ''} />
          </div>
        </section>
      );
    default:
      return null;
  }
}

function ShopHome({ shop }: { shop: PublicShop }) {
  const sections = useQuery({
    queryKey: ['shop-sections', shop.id],
    queryFn: () => api<PublicSection[]>(`${API.market}/shops/${shop.id}/sections`),
  });
  if (sections.isPending) {
    return (
      <div className="mt-4 space-y-4">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }
  if (sections.isError) {
    return (
      <div className={cn(CARD, 'mt-4')}>
        <LoadError message={sections.error.message} onRetry={() => void sections.refetch()} />
      </div>
    );
  }
  return (
    <>
      {sections.data.map((s) => (
        <ShopBlock key={s.key} shop={shop} section={s} />
      ))}
      {shop.productCount === 0 && (
        <div className={cn(CARD, 'mt-4')}>
          <NoProducts filtered={false} onClear={() => {}} text="Shop chưa đăng sản phẩm nào." />
        </div>
      )}
      {shop.description && (
        <section className={cn(CARD, 'mt-7 p-5')}>
          <CardTitle>Giới thiệu shop</CardTitle>
          <p className="mt-3 text-sm leading-6 whitespace-pre-line text-ink/70">
            {shop.description}
          </p>
        </section>
      )}
    </>
  );
}

// ----- Tab Sản phẩm -----

/** Mọi sản phẩm của shop: lọc theo danh mục của shop (?danh-muc=slug), giá, sao; sắp xếp; phân trang */
function ShopProducts({ shop }: { shop: PublicShop }) {
  const browse = useBrowseState('newest');
  const { state } = browse;
  const group = shop.groups.find((g) => g.id === browse.params.get('nhom'));
  const active = group
    ? undefined
    : shop.categories.find((c) => c.slug === browse.params.get('danh-muc'));
  const products = useProductSearch({
    shopId: shop.id,
    groupId: group?.id,
    categoryId: active?.id,
    // Trong nhóm mà chưa chọn cách sắp xếp: theo thứ tự shop xếp
    sort: group && !state.sortExplicit ? undefined : state.sort,
    minPrice: state.minPrice,
    maxPrice: state.maxPrice,
    minRating: state.minRating,
    page: state.page,
  });
  const filtered = browse.hasPriceFilter || browse.hasRatingFilter;
  const sidebar = shop.categories.length + shop.groups.length > 1;
  const options = [
    {
      key: 'all',
      name: 'Tất cả sản phẩm',
      count: shop.productCount,
      on: !group && !active,
      pick: () => browse.update({ nhom: undefined, 'danh-muc': undefined }),
    },
    ...shop.groups.map((g) => ({
      key: g.id,
      name: g.name,
      count: g.productCount,
      on: g.id === group?.id,
      pick: () => browse.update({ nhom: g.id, 'danh-muc': undefined }),
    })),
    ...shop.categories.map((c) => ({
      key: c.id,
      name: c.name,
      count: c.productCount,
      on: c.id === active?.id,
      pick: () => browse.update({ nhom: undefined, 'danh-muc': c.slug }),
    })),
  ];

  return (
    <div
      className={cn(
        'mt-4',
        sidebar && 'lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start lg:gap-5',
      )}
    >
      {sidebar && (
        <nav aria-label="Danh mục của shop" className={cn(CARD, 'hidden p-2 lg:block')}>
          <div className="px-3 pt-2 pb-1.5 text-xs font-semibold tracking-wide text-ink/50 uppercase">
            Danh mục
          </div>
          <ul>
            {options.map((o) => {
              return (
                <li key={o.key}>
                  <button
                    type="button"
                    aria-current={o.on ? 'true' : undefined}
                    onClick={o.pick}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition',
                      o.on
                        ? 'bg-champagne-50 font-semibold text-navy'
                        : 'text-ink/75 hover:bg-page hover:text-navy',
                    )}
                  >
                    <span className="min-w-0 truncate">{o.name}</span>
                    <span className="shrink-0 text-xs text-ink/45 tabular-nums">{o.count}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      <div className="min-w-0">
        {sidebar && (
          <ChipRow className="mb-3 lg:hidden">
            {options.map((o) => (
              <button
                key={o.key}
                type="button"
                aria-pressed={o.on}
                className={chipClass(o.on, 'sm')}
                onClick={o.pick}
              >
                {o.name}
                <span className="text-xs font-normal text-ink/45 tabular-nums">{o.count}</span>
              </button>
            ))}
          </ChipRow>
        )}
        <CatalogBrowse
          sidebar={false}
          sort={state.sort}
          sorts={SORTS}
          onSort={browse.setSort}
          minPrice={state.minPrice}
          maxPrice={state.maxPrice}
          onPrice={browse.setPrice}
          minRating={state.minRating}
          onRating={browse.setRating}
          total={products.data?.total}
          onClearAll={() =>
            browse.update({ minPrice: undefined, maxPrice: undefined, minRating: undefined })
          }
          results={
            <ProductResults
              query={products}
              onPage={browse.setPage}
              gridClassName={sidebar ? 'xl:grid-cols-4' : undefined}
              skeletonCount={sidebar ? 8 : 10}
              empty={
                <NoProducts
                  filtered={filtered}
                  onClear={() =>
                    browse.update({
                      minPrice: undefined,
                      maxPrice: undefined,
                      minRating: undefined,
                    })
                  }
                  text={
                    filtered
                      ? 'Shop không có sản phẩm nào hợp bộ lọc giá và đánh giá này.'
                      : 'Shop chưa đăng sản phẩm nào. Bạn quay lại sau nhé.'
                  }
                />
              }
            />
          }
        />
      </div>
    </div>
  );
}

// ----- Trang -----

function ShopSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-12">
      <Skeleton className="my-3.5 h-5 w-40" />
      <Skeleton className="aspect-[4/1] w-full rounded-2xl" />
      <Skeleton className="mt-4 h-12 rounded-2xl" />
    </div>
  );
}

/** Trang gian hàng /shop/:shopId (CAT-04, VCH-01, SHP-07): ảnh bìa, tab Trang chủ shop / Sản phẩm / Đánh giá */
export function ShopPage() {
  const { shopId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = tabOf(params.get('tab'));
  // P7: mở từ link cộng tác viên (?aff=) thì ghi lượt bấm
  useAffiliateLanding(shopId ? { shopId } : null);
  const shop = useQuery({
    queryKey: ['public-shop', shopId],
    queryFn: () => api<PublicShop>(`${API.market}/shops/${shopId}`),
  });
  useTitle(shop.data?.name);

  // Đổi tab khi đang ở giữa trang (ví dụ bấm "Xem tất cả" ở cuối Trang chủ shop): đưa thanh tab lên đầu
  const navRef = useRef<HTMLDivElement>(null);
  const shownTab = useRef(tab);
  useEffect(() => {
    if (shownTab.current === tab) return;
    shownTab.current = tab;
    const nav = navRef.current;
    // Thanh đầu trang dính trên cùng (điện thoại cao hơn): thanh tab đã khuất sau nó thì cuộn lên
    if (nav && nav.getBoundingClientRect().top < STICKY_HEADER_PX) {
      nav.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [tab]);

  if (shop.isPending) return <ShopSkeleton />;
  if (shop.isError) {
    const e = shop.error;
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) {
      return (
        <NotFoundBlock
          icon={IconBuildingStore}
          title="Không tìm thấy shop"
          text="Shop này không có hoặc chưa được duyệt mở bán."
        />
      );
    }
    return (
      <div className="mx-auto max-w-7xl px-4 py-10">
        <div className={CARD}>
          <LoadError message={e.message} onRetry={() => void shop.refetch()} />
        </div>
      </div>
    );
  }

  const s = shop.data;
  // Đổi tab thì bỏ bộ lọc của tab cũ
  const openTab = (next: Tab) => {
    const p = TAB_PARAM[next];
    setParams(p ? { tab: p } : {}, { replace: true });
  };
  return (
    <div className="mx-auto max-w-7xl px-4 pb-12">
      <Breadcrumb items={[{ label: 'Gian hàng', to: '/gian-hang' }, { label: s.name }]} />
      <ShopHeader shop={s} />
      {!s.suspended && (
        <AffiliateLinkButton
          target={{ shopId: s.id }}
          shopId={s.id}
          className="mt-4 w-full sm:w-auto"
        />
      )}
      {s.suspended ? (
        <div className={cn(CARD, 'mt-4 flex flex-col items-center px-6 py-14 text-center')}>
          <span className="flex size-16 items-center justify-center rounded-full bg-champagne-50 text-navy">
            <IconPlayerPause className="size-7 [stroke-width:1.5]" />
          </span>
          <h2 className="mt-4 text-lg font-bold text-charcoal">Shop đang tạm ngừng bán</h2>
          <p className="mt-1 max-w-md text-sm text-ink/60">
            Sản phẩm của shop tạm thời không hiển thị. Bạn có thể xem hàng của các shop khác trong
            lúc chờ shop bán lại.
          </p>
        </div>
      ) : (
        <>
          <VacationNotice vacation={s.vacation} className="mt-4" />
          <div ref={navRef} className="mt-4 scroll-mt-32 md:scroll-mt-20">
            <ShopNav shop={s} tab={tab} onTab={openTab} />
          </div>
          {tab === 'home' && <ShopHome shop={s} />}
          {tab === 'products' && <ShopProducts shop={s} />}
          {tab === 'reviews' && <ReviewsSection source="shop" id={s.id} className="mt-4" />}
        </>
      )}
    </div>
  );
}
