#!/usr/bin/env node
/**
 * Đánh giá bộ tìm kiếm (mục 4.4.1 báo cáo, Bảng 4.9 và 4.10): chạy 15 truy vấn kiểu người mua thật hay gõ qua API
 * công khai GET /products?q=, tự chấm theo hai tiêu chí và đo thời gian phản hồi phía người gọi.
 *
 *   node scripts/eval-search.mjs                                   # marketplace-service ở máy local (cổng 3002)
 *   node scripts/eval-search.mjs --base https://hktech.space       # production, chỉ đọc
 *   node scripts/eval-search.mjs --base https://hktech.space --rounds 5 --gap 300
 *
 * Tiêu chí:
 *  1. Sản phẩm mong đợi nằm trong 5 kết quả đầu (tiêu chí riêng của từng truy vấn).
 *  2. Không bị phụ kiện đứng trên máy (chỉ xét truy vấn tìm máy): phụ kiện đầu tiên trong 5 kết quả (nếu có) phải
 *     đứng sau kết quả khớp đầu tiên.
 * Thời gian: mỗi truy vấn gọi `--rounds` lần (mặc định 5), tính trung bình và p95 trên mọi lần gọi; là thời gian
 * phía máy chạy script (gồm mạng, Cloudflare khi gọi production).
 * Kết quả ghi ra services/marketplace-service/eval-results/search-<thời điểm>.md (thư mục không commit).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
};
const BASE = arg('base', 'http://localhost:3002').replace(/\/$/, '');
const ROUNDS = Number(arg('rounds', 5));
const GAP_MS = Number(arg('gap', 300));
const API = `${BASE}/api/market/v1`;
const TOP = 5;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const has = (re) => (p) => re.test(p.name);

/** Bộ truy vấn = Bảng 4.9 của báo cáo. device: truy vấn tìm máy (xét tiêu chí phụ kiện) */
const CASES = [
  {
    group: 'Tên đầy đủ',
    q: 'iPhone 17 Pro Max',
    expect: 'Các tin bán iPhone 17 Pro Max của nhiều gian hàng đứng đầu',
    device: true,
    pass: (r) =>
      r.top[0] &&
      has(/iphone 17 pro max/i)(r.top[0]) &&
      new Set(r.top.filter(has(/iphone 17 pro max/i)).map((p) => p.shop.id)).size >= 2,
  },
  {
    group: 'Không dấu',
    q: 'dien thoai samsung',
    expect: 'Điện thoại Samsung, không lẫn phụ kiện',
    device: true,
    match: (p, c) => /samsung/i.test(p.name) && c.root === 'dien-thoai',
  },
  {
    group: 'Viết liền',
    q: 'iphone17',
    expect: 'iPhone 17',
    device: true,
    match: has(/iphone 17/i),
  },
  {
    group: 'Viết liền',
    q: 's25ultra',
    expect: 'Galaxy S25 Ultra',
    device: true,
    match: has(/s25 ultra/i),
  },
  { group: 'Viết tắt', q: 'ss a26', expect: 'Galaxy A26', device: true, match: has(/galaxy a26/i) },
  {
    group: 'Viết tắt',
    q: 'ip 17 pm',
    expect: 'iPhone 17 Pro Max',
    device: true,
    match: has(/iphone 17 pro max/i),
  },
  {
    group: 'Viết tắt',
    q: 'mba m5',
    expect: 'MacBook Air 13 M5',
    device: true,
    match: has(/macbook air.*m5/i),
  },
  {
    group: 'Sai chính tả',
    q: 'iphnoe 17',
    expect: 'iPhone 17, kèm thông báo đã sửa từ khóa',
    device: true,
    match: has(/iphone 17/i),
    extra: (r) => !!r.corrected,
  },
  {
    group: 'Sai chính tả',
    q: 'samsng s25',
    expect: 'Galaxy S25, kèm thông báo đã sửa từ khóa',
    device: true,
    match: has(/galaxy s25/i),
    extra: (r) => !!r.corrected,
  },
  {
    group: 'Kèm dung lượng',
    q: 'iphone 17 256gb',
    expect: 'iPhone 17 có phân loại 256 GB',
    device: true,
    match: has(/iphone 17/i),
    extra: (r) => r.understood.some((u) => /256/.test(u.label)),
  },
  {
    group: 'Kèm khoảng giá',
    q: 'điện thoại dưới 10 triệu',
    expect: 'Điện thoại có giá không quá 10 triệu',
    device: true,
    pass: (r) =>
      r.top.length > 0 &&
      r.top.every((p) => r.cat(p).root === 'dien-thoai' && p.minPrice <= 10_000_000),
  },
  {
    group: 'Phân biệt máy và phụ kiện',
    q: 'iphone 17',
    expect: 'Máy đứng trước ốp lưng, củ sạc',
    device: true,
    match: has(/iphone 17/i),
    extra: (r) => r.top[0] && !r.cat(r.top[0]).accessory,
  },
  {
    group: 'Tìm phụ kiện',
    q: 'ốp iphone 17',
    expect: 'Ốp lưng đứng đầu',
    device: false,
    pass: (r) => r.top[0] && r.cat(r.top[0]).accessory && /ốp/i.test(r.top[0].name),
  },
  {
    group: 'Theo loại hàng',
    q: 'tai nghe',
    expect: 'AirPods 4 và các tai nghe khác',
    device: true,
    match: has(/airpods 4/i),
  },
  {
    group: 'Không có hàng phù hợp',
    q: 'nokia 3310',
    expect: 'Nới điều kiện hoặc báo không có sản phẩm phù hợp, không trả kết quả sai',
    device: false,
    pass: (r) => r.total === 0 || (!!r.relaxed && !r.top.some(has(/nokia/i))),
  },
];

async function getJson(url) {
  const t = performance.now();
  const res = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'hkshop-eval-search' },
  });
  const ms = performance.now() - t;
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return { body: await res.json(), ms };
}

const categoryCache = new Map();
async function categoryOf(id) {
  if (!categoryCache.has(id)) {
    const { body } = await getJson(`${API}/products/${id}`);
    const slug = body.category?.slug ?? '';
    const root = body.category?.parent?.slug ?? slug;
    categoryCache.set(id, {
      slug,
      root,
      name: body.category?.name ?? '',
      accessory: slug === 'phu-kien' || slug === 'phu-kien-gaming' || root === 'phu-kien',
    });
  }
  return categoryCache.get(id);
}

async function main() {
  console.log(`Đánh giá tìm kiếm trên ${BASE}: ${CASES.length} truy vấn × ${ROUNDS} lần\n`);
  const times = [];
  const rows = [];
  for (const c of CASES) {
    let last;
    for (let k = 0; k < ROUNDS; k++) {
      const { body, ms } = await getJson(
        `${API}/products?q=${encodeURIComponent(c.q)}&pageSize=${TOP}`,
      );
      times.push(ms);
      last = { body, ms };
      await sleep(GAP_MS);
    }
    const top = last.body.items.slice(0, TOP);
    for (const p of top) await categoryOf(p.id);
    const r = {
      top,
      total: last.body.total,
      corrected: last.body.search?.corrected ?? null,
      relaxed: last.body.search?.relaxed ?? null,
      understood: last.body.search?.understood ?? [],
      cat: (p) => categoryCache.get(p.id),
    };
    const firstMatch = c.match ? top.findIndex((p) => c.match(p, r.cat(p))) : top.length ? 0 : -1;
    let found = c.pass ? !!c.pass(r) : firstMatch >= 0;
    if (found && c.extra) found = !!c.extra(r);
    let accessoryOk = null;
    if (c.device) {
      const firstAcc = top.findIndex((p) => r.cat(p).accessory);
      accessoryOk = firstAcc < 0 || (firstMatch >= 0 && firstAcc > firstMatch);
    }
    rows.push({ c, r, found, accessoryOk });
    console.log(
      `${found ? 'ĐẠT  ' : 'TRƯỢT'} ${accessoryOk === false ? '(phụ kiện trên máy) ' : ''}${c.q}`,
    );
    top.forEach((p, i) =>
      console.log(
        `        ${i + 1}. ${p.name} | ${p.shop.name} | ${r.cat(p).name} | ${p.minPrice.toLocaleString('vi-VN')}đ`,
      ),
    );
    if (r.corrected) console.log(`        sửa thành: ${r.corrected}`);
    if (r.relaxed) console.log(`        ${r.relaxed}`);
  }

  const sorted = [...times].sort((a, b) => a - b);
  const avg = Math.round(times.reduce((s, x) => s + x, 0) / times.length);
  const p95 = Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]);
  const nFound = rows.filter((x) => x.found).length;
  const devices = rows.filter((x) => x.accessoryOk !== null);
  const nAcc = devices.filter((x) => x.accessoryOk).length;
  const summary = [
    `Sản phẩm mong đợi trong 5 kết quả đầu: ${nFound}/${rows.length}`,
    `Không bị phụ kiện đứng trên máy: ${nAcc}/${devices.length}`,
    `Thời gian phản hồi trung bình ${avg} ms, p95 ${p95} ms (${times.length} lần gọi)`,
  ];
  console.log(`\n${summary.join('\n')}`);

  const at = new Date();
  const stamp = at.toISOString().replace(/[-:T]/g, '').slice(0, 12);
  const md = [
    `# Đánh giá tìm kiếm`,
    '',
    `Chạy lúc ${at.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} trên ${BASE}, mỗi truy vấn ${ROUNDS} lần.`,
    '',
    ...summary.map((s) => `- ${s}`),
    '',
    '| Nhóm | Truy vấn | Mong đợi | Đạt | Phụ kiện không đứng trên máy | 5 kết quả đầu |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows.map(
      ({ c, r, found, accessoryOk }) =>
        `| ${c.group} | ${c.q} | ${c.expect} | ${found ? 'Đạt' : 'Trượt'} | ${accessoryOk === null ? '–' : accessoryOk ? 'Đạt' : 'Trượt'} | ${
          r.top
            .map((p, i) => `${i + 1}. ${p.name} (${p.shop.name}, ${r.cat(p).name})`)
            .join('<br>') || '(không có)'
        }${r.corrected ? `<br>Sửa thành: ${r.corrected}` : ''}${r.relaxed ? `<br>${r.relaxed}` : ''} |`,
    ),
    '',
  ].join('\n');
  const dir = join(
    dirname(fileURLToPath(import.meta.url)),
    '..',
    'services',
    'marketplace-service',
    'eval-results',
  );
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `search-${stamp}.md`);
  writeFileSync(file, md);
  console.log(`\nĐã ghi ${file}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
