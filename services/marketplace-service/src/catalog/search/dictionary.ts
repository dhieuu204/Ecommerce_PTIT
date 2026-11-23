/**
 * Từ điển của bộ tìm kiếm (SRC-02, docs/phan-tich/15-quyet-dinh-tim-kiem.md). Mọi từ viết chữ thường, không dấu.
 * Hàng mới có cách gọi lạ thì bổ sung ở đây.
 */

/** Một nhóm từ khóa: khớp một trong các cách viết, mỗi cách viết gồm một hoặc vài từ phải có đủ */
export type Alternatives = string[][];

const alt = (...ways: string[]): Alternatives => ways.map((w) => w.split(' '));

const APPLE = alt('apple', 'iphone', 'ipad', 'macbook', 'airpods', 'imac', 'mac');

/** Cách gọi khác → các nhóm từ khóa thật. Cụm dài được ưu tiên hơn cụm ngắn */
const ALIAS_ENTRIES: Array<[string[], Alternatives[]]> = [
  [['ss', 'samsum'], [alt('samsung')]],
  [['apple', 'nha tao'], [APPLE]],
  [
    ['pm', 'prm'],
    [alt('pro'), alt('max')],
  ],
  [['mba'], [alt('macbook'), alt('air')]],
  [['dt', 'dien thoai', 'smartphone', 'phone'], [alt('dien thoai')]],
  [['dong ho', 'dong ho thong minh', 'smartwatch'], [alt('dong ho', 'watch')]],
  [['laptop', 'lap top', 'may tinh xach tay', 'notebook'], [alt('laptop', 'macbook')]],
  [['may tinh bang', 'tablet'], [alt('may tinh bang', 'ipad', 'tab')]],
  [['tai nghe', 'earphone', 'headphone', 'earbuds'], [alt('tai nghe', 'airpods', 'buds')]],
  [['sac', 'cu sac', 'cuc sac', 'charger', 'adapter'], [alt('sac')]],
  [['sac du phong', 'pin du phong', 'pin sac du phong', 'powerbank', 'pdp'], [alt('du phong')]],
  [['op', 'op lung', 'case', 'bao da'], [alt('op')]],
  [['chuot', 'mouse'], [alt('chuot')]],
  [['ban phim', 'keyboard'], [alt('ban phim')]],
  [['man hinh', 'monitor', 'display'], [alt('man hinh')]],
  [['loa', 'speaker'], [alt('loa')]],
  [['tay cam', 'gamepad', 'controller'], [alt('tay cam')]],
  [['may choi game', 'console'], [alt('may choi game')]],
  [['playstation', 'play station'], [alt('playstation')]],
  [['ps5'], [alt('playstation'), alt('5')]],
];

export const ALIASES = new Map<string, Alternatives[]>(
  ALIAS_ENTRIES.flatMap(([keys, groups]) => keys.map((k) => [k, groups] as const)),
);
export const MAX_ALIAS_WORDS = 4;

/** Từ không mang nghĩa tìm kiếm; câu chỉ toàn các từ này thì vẫn giữ lại để tìm */
export const STOP_WORDS = new Set([
  'mua',
  'ban',
  'can',
  'tim',
  'cho',
  'gia',
  're',
  'tot',
  'chinh',
  'hang',
  'may',
  'o',
  'va',
  'voi',
  'nao',
  'dau',
  'loai',
  'con',
  'san',
  'pham',
  'sp',
  'do',
]);

/** Các cụm chỉ tình trạng hàng */
export const CONDITION_PHRASES = new Map<string, 'new' | 'used'>([
  ['cu', 'used'],
  ['like new', 'used'],
  ['likenew', 'used'],
  ['2nd', 'used'],
  ['second hand', 'used'],
  ['da qua su dung', 'used'],
  ['moi', 'new'],
  ['new', 'new'],
  ['nguyen seal', 'new'],
]);

export interface ColorEntry {
  key: string;
  label: string;
  /** Từ trong tên phân loại */
  words: string[];
}

const COLOR_LIST: Array<[string[], ColorEntry]> = [
  [['den', 'black'], { key: 'den', label: 'đen', words: ['den'] }],
  [['trang', 'white'], { key: 'trang', label: 'trắng', words: ['trang'] }],
  [['bac', 'silver'], { key: 'bac', label: 'bạc', words: ['bac'] }],
  [['vang', 'gold'], { key: 'vang', label: 'vàng', words: ['vang'] }],
  [['xanh', 'blue', 'green'], { key: 'xanh', label: 'xanh', words: ['xanh'] }],
  [['do', 'red'], { key: 'do', label: 'đỏ', words: ['do'] }],
  [['hong', 'pink'], { key: 'hong', label: 'hồng', words: ['hong'] }],
  [['tim', 'purple'], { key: 'tim', label: 'tím', words: ['tim'] }],
  [['cam', 'orange'], { key: 'cam', label: 'cam', words: ['cam'] }],
  [['xam', 'gray', 'grey'], { key: 'xam', label: 'xám', words: ['xam'] }],
  [['be'], { key: 'be', label: 'be', words: ['be'] }],
  [['kem'], { key: 'kem', label: 'kem', words: ['kem'] }],
  [['titan'], { key: 'titan', label: 'titan', words: ['titan'] }],
];
export const COLORS = new Map<string, ColorEntry>(
  COLOR_LIST.flatMap(([keys, entry]) => keys.map((k) => [k, entry] as const)),
);

/** Số dung lượng hay gõ không kèm "GB" */
export const BARE_STORAGE = new Set(['64', '128', '256', '512']);

/** Từ cho biết khách đang tìm phụ kiện chứ không tìm máy */
export const ACCESSORY_WORDS = new Set([
  'op',
  'case',
  'bao',
  'sac',
  'cap',
  'dan',
  'phu',
  'charger',
  'adapter',
  'powerbank',
  'pdp',
  'tay',
  'gamepad',
  'controller',
]);

export interface BrandEntry {
  key: string;
  label: string;
  words: string[];
}

/** Xét theo thứ tự: hãng phụ kiện đứng trước để "Ốp NOMAD cho iPhone" tính là NOMAD */
export const BRANDS: BrandEntry[] = [
  { key: 'nomad', label: 'NOMAD', words: ['nomad'] },
  { key: 'anker', label: 'Anker', words: ['anker'] },
  { key: 'logitech', label: 'Logitech', words: ['logitech'] },
  { key: 'jbl', label: 'JBL', words: ['jbl'] },
  {
    key: 'apple',
    label: 'Apple',
    words: ['apple', 'iphone', 'ipad', 'macbook', 'airpods', 'imac', 'mac'],
  },
  { key: 'samsung', label: 'Samsung', words: ['samsung', 'galaxy'] },
  { key: 'xiaomi', label: 'Xiaomi', words: ['xiaomi', 'redmi', 'poco'] },
  { key: 'oppo', label: 'OPPO', words: ['oppo'] },
  { key: 'asus', label: 'Asus', words: ['asus', 'vivobook', 'zenbook'] },
  { key: 'lg', label: 'LG', words: ['lg', 'ultragear'] },
  { key: 'sony', label: 'Sony', words: ['sony', 'playstation', 'dualsense', 'xperia'] },
  { key: 'nintendo', label: 'Nintendo', words: ['nintendo'] },
];
