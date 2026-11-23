/**
 * Hàng của 12 shop demo C–N: mỗi shop bán lại một phần sản phẩm trong seed/demo-products.json (cùng ảnh chính
 * hãng như người bán trên sàn thật), với tên gọi, giá, phân loại, tồn và số đã bán riêng. Nhờ vậy một món hot
 * như iPhone 17 Pro Max có nhiều shop cùng bán, người xem so được giá và lượt bán giữa các shop. HERO_KEYS là
 * các mẫu chủ lực để trình diễn: mỗi mẫu có 7–9 shop bán.
 * Số ngẫu nhiên sinh từ hạt giống cố định nên chạy lại ra cùng kết quả.
 */

export interface DemoProduct {
  key: string;
  /** Mã shop trong DEMO_SHOPS (A, B, C...) */
  shop: string;
  category: string;
  name: string;
  description: string;
  weight: number;
  soldCount: number;
  option1Name: string | null;
  option2Name: string | null;
  variants: Array<{
    option1Value: string;
    option2Value: string;
    price: number;
    originalPrice: number | null;
    stock: number;
  }>;
  images: Array<{ file: string; option1Value: string | null }>;
}

/** Bộ sinh số ngẫu nhiên có hạt giống (mulberry32), trả về số trong [0, 1) */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Số nguyên ngẫu nhiên trong [min, max] */
export const randInt = (rnd: () => number, min: number, max: number) =>
  min + Math.floor(rnd() * (max - min + 1));

/** Giá kiểu cửa hàng: tròn tới 100.000 rồi trừ 10.000 (34.590.000), hàng rẻ tròn tới 10.000 hoặc 1.000 */
export function storePrice(x: number): number {
  if (x >= 5_000_000) return Math.round(x / 100_000) * 100_000 - 10_000;
  if (x >= 1_000_000) return Math.round(x / 10_000) * 10_000 - 10_000;
  return Math.max(10_000, Math.round(x / 1_000) * 1_000 - 1_000);
}

const APPLE_CATEGORIES = new Set(['iPhone', 'MacBook', 'iPad', 'Apple Watch']);
const isApple = (p: DemoProduct) =>
  APPLE_CATEGORIES.has(p.category) || /Apple|AirPods|iMac|Mac mini/.test(p.name);

interface ShopPlan {
  /** Khóa sản phẩm gốc trong demo-products.json */
  keys: string[];
  /** Giá so với giá gốc (hệ số nhỏ nhất, lớn nhất) */
  price: [number, number];
  /** Số đã bán so với sản phẩm gốc */
  sold: [number, number];
  title: (p: DemoProduct) => string;
  /** Hàng cũ: ít phân loại, tồn 1–3, không có giá gạch */
  used?: boolean;
  /** Hay chạy khuyến mãi: thêm giá gạch cho sản phẩm chưa có */
  sale?: boolean;
}

/** Mẫu chủ lực để demo tìm kiếm: 4 shop đa ngành K–N đều bán đủ */
const HERO_KEYS = [
  'iphone-17-pro-max',
  'iphone-17',
  'samsung-galaxy-s25-ultra-5g',
  'samsung-galaxy-a26-5g',
  'ipad-a16-wifi',
  'macbook-air-13-inch-m5-16gb-512gb-8gpu-30w',
  'airpods-4-chong-on',
  'apple-watch-se-3-gps-40mm-vien-nhom-day-the-thao',
];

const PLANS: Record<string, ShopPlan> = {
  // Sao Việt Digital: đại lý lớn, đủ loại, giá sát hãng
  C: {
    keys: [
      'iphone-17-pro-max',
      'iphone-17-pro',
      'iphone-17',
      'iphone-air',
      'iphone-16',
      'samsung-galaxy-s25-ultra-5g',
      'samsung-galaxy-z-flip7-5g',
      'samsung-galaxy-z-fold7-5g',
      'samsung-galaxy-a26-5g',
      'xiaomi-17t-pro-5g',
      'oppo-a6-pro-5g',
      'ipad-a16-wifi',
      'ipad-air-m4-11-inch-wifi',
      'samsung-galaxy-tab-s10-fe-wifi',
      'apple-watch-series-11-gps-42mm-vien-nhom-day-the',
      'samsung-galaxy-watch8-40mm-day-silicone',
      'airpods-4-chong-on',
      'tws-samsung-galaxy-buds3-pro-r630n',
    ],
    price: [0.97, 1.01],
    sold: [0.35, 0.8],
    title: (p) => (isApple(p) ? `[Chính hãng VN/A] ${p.name}` : `${p.name} - Hàng chính hãng`),
  },
  // Phố Phụ Kiện: phụ kiện, giá mềm, hay giảm giá
  D: {
    keys: [
      'sac-nhanh-type-c-pd-25w-samsung-ep-t2510n',
      'sac-nhanh-apple-dynamic-40w-60w-mgtu4',
      'pin-sac-du-phong-10000mah-type-c-pd-qc-3-0-45w-a',
      'op-lung-magnetic-iphone-18-pro-max-17-pro-max-no',
      'chuot-apple-magic-mouse-usb-c',
      'chuot-logitech-mx-master-3s',
      'tay-cam-sony-dualsense',
      'bluetooth-jbl-go-4',
      'bluetooth-jbl-flip-7',
      'bluetooth-true-wireless-samsung-galaxy-buds3-fe-',
      'airpods-4-chong-on',
      'bluetooth-apple-airpods-pro-3-trang-mfhp4',
    ],
    price: [0.9, 0.97],
    sold: [0.6, 1.4],
    title: (p) => `${p.name} - Chính hãng, đổi mới 30 ngày`,
    sale: true,
  },
  // Laptop Bách Khoa: máy tính, màn hình
  E: {
    keys: [
      'macbook-air-13-inch-m5-16gb-512gb-8gpu-30w',
      'macbook-air-15-inch-m5-16gb-512gb-35w',
      'macbook-neo-13-inch-a18-pro',
      'asus-vivobook-14-x1404va-eb260w-core-5-120u-16gb',
      'asus-tuf-gaming-a15-fa506ncq-hn005w-r7-170-16gb-',
      'asus-zenbook-s-14-ux5406sa-pv140ws-ultra-7-258v-',
      'mac-mini-m4-10cpu-10gpu-16gb-256gb',
      'imac-24-inch-m4-10cpu-10gpu-16gb-256gb',
      'man-hinh-samsung-odyssey-oled-g6-27-inch-qhd-240hz',
      'man-hinh-lg-ultragear-oled-27gx790a-qhd-480hz',
      'chuot-logitech-mx-master-3s',
      'chuot-apple-magic-mouse-usb-c',
      'ipad-pro-m5-11-inch-wifi',
    ],
    price: [0.96, 1.0],
    sold: [0.5, 1.2],
    title: (p) => `${p.name} - Nguyên seal, bảo hành chính hãng`,
  },
  // Gear Zone: đồ chơi game
  F: {
    keys: [
      'may-choi-game-sony-playstation-5-pro',
      'may-choi-game-nintendo-switch-2',
      'tay-cam-sony-dualsense',
      'man-hinh-samsung-odyssey-oled-g6-27-inch-qhd-240hz',
      'man-hinh-lg-ultragear-oled-27gx790a-qhd-480hz',
      'asus-tuf-gaming-a15-fa506ncq-hn005w-r7-170-16gb-',
      'chuot-logitech-mx-master-3s',
      'xiaomi-poco-x8-pro-5g',
      'bluetooth-jbl-charge-6',
      'bluetooth-jbl-flip-7',
    ],
    price: [0.95, 1.02],
    sold: [0.4, 1.1],
    title: (p) => `${p.name} | Bảo hành 12 tháng`,
    sale: true,
  },
  // Âm Thanh Việt: tai nghe, loa
  G: {
    keys: [
      'airpods-max-cong-usb-c',
      'airpods-4-chong-on',
      'bluetooth-apple-airpods-pro-3-trang-mfhp4',
      'tws-samsung-galaxy-buds3-pro-r630n',
      'bluetooth-true-wireless-samsung-galaxy-buds3-fe-',
      'bluetooth-jbl-flip-7',
      'bluetooth-jbl-charge-6',
      'bluetooth-jbl-go-4',
    ],
    price: [0.93, 0.99],
    sold: [0.5, 1.3],
    title: (p) => p.name,
  },
  // Máy Cũ Giá Tốt: hàng đã qua sử dụng, rẻ hơn 15–28%
  H: {
    keys: [
      'iphone-15',
      'iphone-16',
      'iphone-16-plus',
      'iphone-17-pro',
      'iphone-17-pro-max',
      'samsung-galaxy-s25-ultra-5g',
      'samsung-galaxy-s25-5g',
      'samsung-galaxy-z-flip7-5g',
      'xiaomi-17-5g',
      'ipad-a16-wifi',
      'ipad-air-m4-11-inch-wifi',
      'macbook-air-13-inch-m5-16gb-512gb-8gpu-30w',
      'apple-watch-se-3-gps-40mm-vien-nhom-day-the-thao',
    ],
    price: [0.72, 0.85],
    sold: [0.15, 0.4],
    title: (p) => `${p.name} cũ đẹp 99%`,
    used: true,
  },
  // Đồng Hồ Thông Minh 24h: đồng hồ, tai nghe
  I: {
    keys: [
      'apple-watch-series-11-gps-42mm-vien-nhom-day-the',
      'apple-watch-se-3-gps-40mm-vien-nhom-day-the-thao',
      'apple-watch-series-11-gps-cellular-46mm-vien-tit',
      'samsung-galaxy-watch8-40mm-day-silicone',
      'samsung-galaxy-watch-ultra-lte-47mm-2025-day-sil',
      'airpods-4-chong-on',
      'bluetooth-true-wireless-samsung-galaxy-buds3-fe-',
    ],
    price: [0.95, 1.0],
    sold: [0.3, 0.9],
    title: (p) => `${p.name} - Chính hãng`,
  },
  // Di Động Miền Trung: điện thoại phổ thông, giá tốt
  J: {
    keys: [
      'samsung-galaxy-a17',
      'samsung-galaxy-a26-5g',
      'samsung-galaxy-s25-5g',
      'xiaomi-redmi-15c',
      'xiaomi-poco-x8-pro-5g',
      'xiaomi-17-5g',
      'oppo-a6',
      'oppo-a6-pro-5g',
      'iphone-15',
      'iphone-16',
      'samsung-galaxy-tab-a11-wifi',
      'iphone-17-pro-max',
      'iphone-17',
      'samsung-galaxy-s25-ultra-5g',
    ],
    price: [0.94, 0.99],
    sold: [0.3, 0.9],
    title: (p) => p.name,
  },
  // Minh Phát Mobile: đa ngành, Hà Nội
  K: {
    keys: [...HERO_KEYS, 'iphone-17-pro', 'samsung-galaxy-s25-5g', 'xiaomi-17t-pro-5g'],
    price: [0.96, 1.0],
    sold: [0.2, 0.6],
    title: (p) => `${p.name} - Hàng mới nguyên seal`,
  },
  // Phương Nam Digital: đa ngành, TP.HCM
  L: {
    keys: [...HERO_KEYS, 'iphone-air', 'samsung-galaxy-z-flip7-5g', 'bluetooth-jbl-flip-7'],
    price: [0.97, 1.02],
    sold: [0.25, 0.7],
    title: (p) => `${p.name} chính hãng`,
    sale: true,
  },
  // Công Nghệ Thủ Đô: đa ngành, Hà Nội
  M: {
    keys: [
      ...HERO_KEYS,
      'macbook-neo-13-inch-a18-pro',
      'ipad-air-m4-11-inch-wifi',
      'bluetooth-apple-airpods-pro-3-trang-mfhp4',
    ],
    price: [0.95, 0.99],
    sold: [0.2, 0.65],
    title: (p) => `${p.name} | Bảo hành 12 tháng`,
  },
  // Nhật Long Store: đa ngành, Đà Nẵng, giá mềm
  N: {
    keys: [
      ...HERO_KEYS,
      'oppo-a6-pro-5g',
      'xiaomi-redmi-15c',
      'bluetooth-true-wireless-samsung-galaxy-buds3-fe-',
    ],
    price: [0.94, 0.98],
    sold: [0.15, 0.5],
    title: (p) => `[Hàng mới 100%] ${p.name}`,
  },
};

const USED_NOTE =
  'Máy cũ đẹp 97–99%, đã kiểm tra 30 bước. Pin từ 88% trở lên, bảo hành 6 tháng tại shop, 1 đổi 1 trong 15 ngày nếu lỗi phần cứng.\n\n';

/** Sinh danh sách sản phẩm của các shop C–J từ sản phẩm gốc của shop A, B */
export function deriveListings(base: DemoProduct[]): DemoProduct[] {
  const byKey = new Map(base.map((p) => [p.key, p]));
  const out: DemoProduct[] = [];
  for (const [shop, plan] of Object.entries(PLANS)) {
    for (const key of plan.keys) {
      const src = byKey.get(key);
      if (!src) throw new Error(`demo-listings: không thấy sản phẩm gốc "${key}"`);
      const rnd = seededRandom(`${shop}:${key}`);
      const factor = plan.price[0] + rnd() * (plan.price[1] - plan.price[0]);

      // Không shop nào bày đủ mọi phân loại: hàng cũ giữ tối đa 3, hàng mới bỏ bớt khi có nhiều hơn 3
      let variants = src.variants;
      if (plan.used) {
        variants = [...variants].sort(() => rnd() - 0.5).slice(0, Math.min(3, variants.length));
        variants = src.variants.filter((v) => variants.includes(v));
      } else if (variants.length > 3) {
        const kept = variants.filter(() => rnd() < 0.75);
        variants = kept.length >= 2 ? kept : variants.slice(0, 2);
      }
      const option1 = new Set(variants.map((v) => v.option1Value));
      const images = src.images.filter(
        (i) => i.option1Value === null || option1.has(i.option1Value),
      );
      if (!images.length) continue;

      const title = plan.title(src);
      out.push({
        ...src,
        key: `${shop.toLowerCase()}-${key}`,
        shop,
        name: title.length <= 120 ? title : src.name,
        description: (plan.used ? USED_NOTE + src.description : src.description).slice(0, 5000),
        soldCount:
          Math.round(src.soldCount * (plan.sold[0] + rnd() * (plan.sold[1] - plan.sold[0]))) +
          randInt(rnd, 3, 40),
        variants: variants.map((v) => {
          const price = storePrice(v.price * factor);
          let originalPrice: number | null = null;
          if (!plan.used) {
            if (v.originalPrice) originalPrice = storePrice(v.originalPrice * factor);
            else if (plan.sale && rnd() < 0.6)
              originalPrice = storePrice(price * (1.1 + rnd() * 0.15));
          }
          return {
            ...v,
            price,
            originalPrice: originalPrice && originalPrice > price ? originalPrice : null,
            stock: plan.used ? randInt(rnd, 1, 3) : randInt(rnd, 5, 60),
          };
        }),
        images,
      });
    }
  }
  return out;
}
