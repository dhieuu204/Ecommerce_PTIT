import type { PriceRange, SpecField } from '../catalog/specs';

/** Giá trị tạo sẵn cho danh mục mẫu (theo slug); admin sửa được hết trên web (CAT-06) */
export interface CategoryDefaults {
  imageUrl?: string;
  specTemplate?: SpecField[];
  priceRanges?: PriceRange[];
}

const f = (key: string, label: string, filterable = false): SpecField => ({
  key,
  label,
  filterable,
});

/** Triệu đồng → mức giá lọc nhanh: [1, 5, 15] thành dưới 1, 1–5, 5–15, trên 15 triệu */
function ranges(...millions: number[]): PriceRange[] {
  const m = millions.map((x) => x * 1_000_000);
  return [
    { max: m[0]! },
    ...m.slice(1).map((max, i) => ({ min: m[i]!, max })),
    { min: m[m.length - 1]! },
  ];
}

const SCREEN = [f('screen_size', 'Kích thước màn hình'), f('screen_tech', 'Công nghệ màn hình')];
const MOBILE: SpecField[] = [
  ...SCREEN,
  f('cpu', 'Chip xử lý (CPU)'),
  f('gpu', 'Chip đồ họa (GPU)'),
  f('ram', 'RAM', true),
  f('storage', 'Dung lượng lưu trữ', true),
  f('camera', 'Độ phân giải camera sau'),
  f('battery', 'Dung lượng pin'),
  f('charging', 'Hỗ trợ sạc tối đa'),
  f('connect', 'Kết nối'),
];

export const CATEGORY_DEFAULTS: Record<string, CategoryDefaults> = {
  'dien-thoai': {
    imageUrl: '/home/iphone-17-pro-max.webp',
    specTemplate: MOBILE,
    priceRanges: ranges(5, 10, 20, 30),
  },
  'may-tinh-bang': {
    imageUrl: '/home/ipad-air-m4.webp',
    specTemplate: MOBILE,
    priceRanges: ranges(5, 10, 20),
  },
  laptop: {
    imageUrl: '/home/macbook-air-m5.webp',
    specTemplate: [
      ...SCREEN,
      f('cpu', 'Công nghệ CPU', true),
      f('ram', 'RAM', true),
      f('drive', 'Ổ cứng'),
      f('os', 'Hệ điều hành'),
      f('connect', 'Kết nối'),
      f('audio', 'Công nghệ âm thanh'),
    ],
    priceRanges: ranges(15, 20, 30),
  },
  'man-hinh-pc': {
    imageUrl: '/home/imac-24-m4.webp',
    priceRanges: ranges(1, 5, 15, 30),
  },
  'man-hinh': {
    specTemplate: [
      ...SCREEN,
      f('resolution', 'Độ phân giải', true),
      f('refresh_rate', 'Tần số quét', true),
      f('response_time', 'Thời gian phản hồi'),
      f('ports', 'Cổng kết nối'),
    ],
  },
  pc: {
    specTemplate: [
      f('cpu', 'Chip xử lý (CPU)'),
      f('gpu', 'Chip đồ họa (GPU)'),
      f('ram', 'RAM', true),
      f('drive', 'Ổ cứng', true),
      f('ports', 'Cổng kết nối'),
      f('connect', 'Kết nối'),
      f('size', 'Kích thước'),
    ],
  },
  'chuot-ban-phim': {
    specTemplate: [
      f('connect', 'Kết nối'),
      f('sensor', 'Cảm biến'),
      f('battery', 'Pin'),
      f('compatible', 'Tương thích'),
    ],
  },
  gaming: {
    imageUrl: '/home/ps5-pro.webp',
    specTemplate: [
      f('cpu', 'Chip xử lý (CPU)'),
      f('gpu', 'Chip đồ họa (GPU)'),
      f('drive', 'Ổ cứng'),
      f('resolution', 'Độ phân giải'),
      f('connect', 'Kết nối'),
      f('battery', 'Pin'),
      f('compatible', 'Tương thích'),
    ],
    priceRanges: ranges(2, 10, 15),
  },
  'dong-ho-thong-minh': {
    imageUrl: '/home/apple-watch-s11.webp',
    specTemplate: [
      ...SCREEN,
      f('cpu', 'Chip xử lý (CPU)'),
      f('os', 'Hệ điều hành', true),
      f('battery', 'Dung lượng pin'),
      f('waterproof', 'Tiêu chuẩn chống nước, chống bụi'),
      f('connect', 'Kết nối'),
      f('weight', 'Khối lượng'),
    ],
    priceRanges: ranges(5, 10, 15),
  },
  'am-thanh': {
    imageUrl: '/home/airpods-pro-3.webp',
    specTemplate: [
      f('audio', 'Công nghệ âm thanh'),
      f('connect', 'Kết nối'),
      f('case_battery', 'Thời gian sử dụng hộp sạc'),
      f('power', 'Nguồn'),
      f('compatible', 'Tương thích'),
      f('weight', 'Khối lượng'),
    ],
    priceRanges: ranges(1, 3, 6),
  },
  'phu-kien': {
    imageUrl: '/home/sac-du-phong-anker.webp',
    specTemplate: [
      f('charging', 'Hỗ trợ sạc tối đa'),
      f('output', 'Nguồn ra'),
      f('input', 'Nguồn vào'),
      f('battery', 'Dung lượng pin'),
      f('size', 'Kích thước'),
      f('weight', 'Khối lượng'),
    ],
    priceRanges: ranges(0.3, 0.5, 1),
  },
};
