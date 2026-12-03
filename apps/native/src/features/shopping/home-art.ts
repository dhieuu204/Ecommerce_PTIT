/**
 * Ảnh dùng ở trang chủ và tab Danh mục, chép từ apps/web/public/home (cùng bộ ảnh với web, đóng gói sẵn trong app
 * nên hiện ngay, không phải tải). Đổi ảnh ở web thì chép lại vào apps/native/assets/home.
 */
/** Ảnh đóng gói trong app: require() trả một số định danh tài nguyên */
type Asset = number;

/** Ảnh sản phẩm đại diện cho từng danh mục cấp 1 (theo slug), giống CATEGORY_ART của web */
export const CATEGORY_ART: Record<string, Asset> = {
  'dien-thoai': require('@/assets/home/iphone-17-pro-max.webp'),
  'may-tinh-bang': require('@/assets/home/ipad-air-m4.webp'),
  laptop: require('@/assets/home/macbook-air-m5.webp'),
  'man-hinh-pc': require('@/assets/home/imac-24-m4.webp'),
  gaming: require('@/assets/home/ps5-pro.webp'),
  'dong-ho-thong-minh': require('@/assets/home/apple-watch-s11.webp'),
  'am-thanh': require('@/assets/home/airpods-pro-3.webp'),
  'phu-kien': require('@/assets/home/sac-du-phong-anker.webp'),
};

/** Tên ngắn cho ô danh mục hẹp (giống CATEGORY_SHORT_NAME của web) */
export const CATEGORY_SHORT_NAME: Record<string, string> = {
  'dong-ho-thong-minh': 'Đồng hồ',
  'man-hinh-pc': 'Màn hình & PC',
};

/** Banner trang chủ (giống SLIDES trong apps/web/src/components/home/home-hero.tsx), tỉ lệ 1680:792 */
export const HERO_BANNERS: Array<{ image: Asset; title: string; slug: string }> = [
  {
    image: require('@/assets/home/banners/hero-dien-thoai.webp'),
    title: 'iPhone, Galaxy chính hãng: giá tốt mỗi ngày từ các shop đã được sàn kiểm duyệt',
    slug: 'dien-thoai',
  },
  {
    image: require('@/assets/home/banners/hero-laptop.webp'),
    title: 'Mỏng nhẹ, mạnh mẽ: MacBook, iPad và laptop Windows, giao tận nơi qua GHN',
    slug: 'laptop',
  },
  {
    image: require('@/assets/home/banners/hero-am-thanh.webp'),
    title: 'Nghe thật hay, đeo thật chất: tai nghe, đồng hồ thông minh từ các shop uy tín',
    slug: 'am-thanh',
  },
  {
    image: require('@/assets/home/banners/hero-phu-kien.webp'),
    title: 'Phụ kiện chính hãng: sạc nhanh, ốp lưng, pin dự phòng từ nhiều shop',
    slug: 'phu-kien',
  },
];
export const HERO_RATIO = 1680 / 792;
