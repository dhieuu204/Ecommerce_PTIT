#!/usr/bin/env node
/**
 * Dựng ảnh bìa gian hàng cho 14 shop demo (SHP-07): mỗi ảnh là một trang HTML (chữ Plus Jakarta Sans, màu
 * lấy theo logo shop, 4 sản phẩm shop đang bán chạy trong seed/images), chụp bằng Chrome chạy ngầm rồi chuyển
 * sang webp. Kết quả là services/marketplace-service/seed/images/shop-<mã>-cover.webp, `pnpm seed:demo` tải
 * lên làm ảnh bìa cho shop demo chưa có ảnh bìa.
 *
 *   node scripts/render-shop-covers.mjs
 *
 * Cần Chrome (đường dẫn mặc định của Windows, hoặc biến CHROME) và ffmpeg. Seller vẫn tự đổi ảnh bìa ở
 * Kênh người bán › Hồ sơ shop; muốn thay ảnh demo thì chỉ cần thay file webp cùng tên.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEED = join(ROOT, 'services', 'marketplace-service', 'seed', 'images');
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
/** Ảnh bìa tỉ lệ 4:1 như khung bìa ở trang shop */
const SIZE = [1600, 400];

/** Màu theo logo shop, dòng mặt hàng chính (theo mô tả shop) và 4 sản phẩm bán chạy của shop */
const SHOPS = {
  A: {
    name: 'Táo Xanh Mobile',
    color: '#4d7c0f',
    lines: 'iPhone · iPad · MacBook',
    products: ['iphone-17-pro-max-1', 'iphone-17-pro-1', 'iphone-air-1', 'ipad-a16-wifi-1'],
  },
  B: {
    name: 'Galaxy Hub',
    color: '#3730a3',
    lines: 'Điện thoại Android · Âm thanh',
    products: [
      'samsung-galaxy-s25-ultra-5g-1',
      'samsung-galaxy-z-fold7-5g-1',
      'samsung-galaxy-z-flip7-5g-1',
      'xiaomi-17t-pro-5g-1',
    ],
  },
  C: {
    name: 'Sao Việt Digital',
    color: '#1d4ed8',
    lines: 'Điện thoại · Máy tính bảng · Đồng hồ',
    products: [
      'iphone-17-pro-1',
      'samsung-galaxy-s25-ultra-5g-1',
      'samsung-galaxy-z-fold7-5g-2',
      'iphone-air-1',
    ],
  },
  D: {
    name: 'Phố Phụ Kiện',
    color: '#0f766e',
    lines: 'Sạc · Tai nghe · Loa · Chuột',
    products: [
      'sac-nhanh-type-c-pd-25w-samsung-ep-t2510n-1',
      'chuot-logitech-mx-master-3s-1',
      'bluetooth-jbl-go-4-1',
      'bluetooth-true-wireless-samsung-galaxy-buds3-fe--1',
    ],
  },
  E: {
    name: 'Laptop Bách Khoa',
    color: '#9a3412',
    lines: 'MacBook · iMac · Mac mini',
    products: [
      'macbook-neo-13-inch-a18-pro-1',
      'imac-24-inch-m4-10cpu-10gpu-16gb-256gb-1',
      'macbook-air-13-inch-m5-16gb-512gb-8gpu-30w-2',
      'mac-mini-m4-10cpu-10gpu-16gb-256gb-1',
    ],
  },
  F: {
    name: 'Gear Zone',
    color: '#1e293b',
    lines: 'Máy chơi game · Tay cầm · Màn hình',
    products: [
      'may-choi-game-nintendo-switch-2-1',
      'man-hinh-samsung-odyssey-oled-g6-27-inch-qhd-240hz-1',
      'tay-cam-sony-dualsense-1',
      'chuot-logitech-mx-master-3s-1',
    ],
  },
  G: {
    name: 'Âm Thanh Việt',
    color: '#6d28d9',
    lines: 'Tai nghe · Loa bluetooth',
    products: [
      'bluetooth-jbl-flip-7-1',
      'airpods-max-cong-usb-c-1',
      'bluetooth-jbl-charge-6-1',
      'tws-samsung-galaxy-buds3-pro-r630n-1',
    ],
  },
  H: {
    name: 'Máy Cũ Giá Tốt',
    color: '#15803d',
    lines: 'iPhone · Samsung · iPad cũ đẹp',
    products: [
      'iphone-17-pro-max-1',
      'samsung-galaxy-s25-ultra-5g-1',
      'ipad-a16-wifi-1',
      'samsung-galaxy-z-flip7-5g-1',
    ],
  },
  I: {
    name: 'Đồng Hồ Thông Minh 24h',
    color: '#be185d',
    lines: 'Apple Watch · Galaxy Watch',
    products: [
      'apple-watch-series-11-gps-42mm-vien-nhom-day-the-1',
      'samsung-galaxy-watch8-40mm-day-silicone-1',
      'samsung-galaxy-watch-ultra-lte-47mm-2025-day-sil-1',
      'airpods-4-chong-on-1',
    ],
  },
  J: {
    name: 'Di Động Miền Trung',
    color: '#b45309',
    lines: 'Samsung · Xiaomi · iPhone',
    products: [
      'samsung-galaxy-s25-ultra-5g-1',
      'samsung-galaxy-a17-1',
      'xiaomi-redmi-15c-1',
      'iphone-17-1',
    ],
  },
  K: {
    name: 'Minh Phát Mobile',
    color: '#0369a1',
    lines: 'Điện thoại · Máy tính bảng · Laptop',
    products: [
      'iphone-17-pro-1',
      'samsung-galaxy-s25-ultra-5g-1',
      'xiaomi-17t-pro-5g-1',
      'samsung-galaxy-a26-5g-1',
    ],
  },
  L: {
    name: 'Phương Nam Digital',
    color: '#9f1239',
    lines: 'Điện thoại · Máy tính bảng',
    products: [
      'iphone-17-pro-max-1',
      'iphone-air-1',
      'samsung-galaxy-s25-ultra-5g-1',
      'ipad-a16-wifi-1',
    ],
  },
  M: {
    name: 'Công Nghệ Thủ Đô',
    color: '#3f6212',
    lines: 'Điện thoại · iPad · Đồng hồ',
    products: [
      'iphone-17-1',
      'ipad-a16-wifi-1',
      'samsung-galaxy-s25-ultra-5g-1',
      'apple-watch-se-3-gps-40mm-vien-nhom-day-the-thao-1',
    ],
  },
  N: {
    name: 'Nhật Long Store',
    color: '#4338ca',
    lines: 'Điện thoại · Máy tính bảng',
    products: [
      'iphone-17-pro-max-1',
      'samsung-galaxy-s25-ultra-5g-2',
      'xiaomi-redmi-15c-1',
      'ipad-a16-wifi-1',
    ],
  },
};

const img = (file) => {
  const path = join(SEED, `${file}.webp`);
  if (!existsSync(path)) throw new Error(`Không thấy ảnh ${file}.webp trong seed/images`);
  return pathToFileURL(path).href;
};

/**
 * Nền màu nhạt của shop, chữ bên trái (chừa góc trái dưới cho logo đè lên ở trang shop), 4 sản phẩm bên
 * phải đặt chồng nhẹ lên nhau. Ảnh sản phẩm nền trắng nên dùng multiply để hòa vào nền.
 */
function cover({ name, color, lines, products }) {
  const slots = [
    'right:39%;top:22%;width:14%',
    'right:26.5%;top:15%;width:15%',
    'right:13.5%;top:19%;width:14.5%',
    'right:1.5%;top:22%;width:13.5%',
  ];
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}
html,body{width:100%;height:100%;overflow:hidden;font-family:'Plus Jakarta Sans',sans-serif;-webkit-font-smoothing:antialiased}
.b{position:relative;width:100%;height:100%;overflow:hidden;
  background:linear-gradient(100deg,color-mix(in srgb,${color} 14%,#fff) 0%,color-mix(in srgb,${color} 6%,#fff) 48%,#fff 100%)}
.ring{position:absolute;border-radius:50%;border:2px solid color-mix(in srgb,${color} 16%,transparent)}
.disc{position:absolute;border-radius:50%;background:color-mix(in srgb,${color} 9%,transparent)}
.text{position:absolute;left:5.5%;top:50%;transform:translateY(-62%);width:36%;color:color-mix(in srgb,${color} 82%,#111)}
.name{font-size:56px;font-weight:800;line-height:1.08;letter-spacing:-.02em}
.bar{width:72px;height:6px;border-radius:3px;background:${color};margin:22px 0 18px}
.lines{font-size:25px;font-weight:600;opacity:.8}
.prod{position:absolute;aspect-ratio:1;object-fit:contain;mix-blend-mode:multiply}
</style></head><body>
<div class="b">
  <div class="disc" style="right:-6%;top:-55%;width:62%;aspect-ratio:1"></div>
  <div class="ring" style="right:30%;top:-40%;width:30%;aspect-ratio:1"></div>
  <div class="ring" style="left:-8%;bottom:-70%;width:26%;aspect-ratio:1"></div>
  ${products.map((p, i) => `<img class="prod" src="${img(p)}" style="${slots[i]}">`).join('')}
  <div class="text">
    <div class="name">${name}</div>
    <div class="bar"></div>
    <div class="lines">${lines}</div>
  </div>
</div></body></html>`;
}

const only = process.argv.slice(2).map((c) => c.toUpperCase());
const tmp = join(tmpdir(), `hk-covers-${Date.now()}`);
mkdirSync(tmp, { recursive: true });
try {
  for (const [code, shop] of Object.entries(SHOPS)) {
    if (only.length && !only.includes(code)) continue;
    const base = `shop-${code.toLowerCase()}-cover`;
    const html = join(tmp, `${base}.html`);
    const png = join(tmp, `${base}.png`);
    writeFileSync(html, cover(shop));
    execFileSync(CHROME, [
      '--headless=new',
      '--log-level=3',
      '--disable-gpu',
      '--hide-scrollbars',
      '--allow-file-access-from-files',
      `--window-size=${SIZE[0]},${SIZE[1]}`,
      '--virtual-time-budget=6000',
      `--screenshot=${png}`,
      pathToFileURL(html).href,
    ]);
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      png,
      '-c:v',
      'libwebp',
      '-quality',
      '84',
      join(SEED, `${base}.webp`),
    ]);
    console.log(`  ${base}.webp`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log('Đã dựng ảnh bìa shop demo vào services/marketplace-service/seed/images.');
