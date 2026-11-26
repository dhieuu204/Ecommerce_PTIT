#!/usr/bin/env node
/**
 * Sinh sơ đồ ERD đầy đủ (tầng 2) của cả hệ thống từ 4 file schema Prisma, để sơ đồ luôn khớp code:
 *   node scripts/gen-erd-day-du.mjs   → docs/so-do/plantuml/19-erd-day-du.puml (cả 4 database) và
 *                                        19a–19d (từng database, để chiếu slide cho dễ đọc)
 * Rồi xuất ảnh như mọi sơ đồ PlantUML khác (docs/so-do/plantuml/README.md).
 *
 * Mỗi bảng chỉ ghi khóa chính, khóa ngoại và cột nối sang database khác (để sơ đồ đọc được); cột đầy đủ xem
 * schema.prisma. Bỏ 4 bảng kỹ thuật lặp lại ở mỗi database (outbox_events, inbox_events, audit_logs, settings).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'docs', 'so-do', 'plantuml');
const TECHNICAL = new Set(['outbox_events', 'inbox_events', 'audit_logs', 'settings']);

const SERVICES = [
  { dir: 'user-service', db: 'user_db', label: 'Tài khoản', file: '19a-erd-user-db' },
  { dir: 'marketplace-service', db: 'market_db', label: 'Sàn', file: '19b-erd-market-db' },
  { dir: 'payment-service', db: 'payment_db', label: 'Thanh toán', file: '19c-erd-payment-db' },
  { dir: 'approval-service', db: 'approval_db', label: 'Duyệt', file: '19d-erd-approval-db' },
];

/** Tên tiếng Việt và nhóm của từng bảng (nhóm để xếp các bảng liên quan gần nhau) */
const TABLES = {
  users: ['Người dùng', 'Tài khoản'],
  addresses: ['Sổ địa chỉ', 'Tài khoản'],
  sessions: ['Phiên đăng nhập', 'Tài khoản'],
  verification_codes: ['Mã xác minh email', 'Tài khoản'],
  shops: ['Shop', 'Shop'],
  shop_applications: ['Hồ sơ mở shop', 'Shop'],
  shop_follows: ['Theo dõi shop', 'Shop'],
  categories: ['Danh mục', 'Hàng hóa'],
  products: ['Sản phẩm', 'Hàng hóa'],
  product_variants: ['Phân loại (SKU)', 'Hàng hóa'],
  product_images: ['Ảnh sản phẩm', 'Hàng hóa'],
  stock_history: ['Lịch sử tồn kho', 'Hàng hóa'],
  product_likes: ['Thả tim', 'Hàng hóa'],
  cart_items: ['Giỏ hàng', 'Giỏ và voucher'],
  vouchers: ['Voucher', 'Giỏ và voucher'],
  voucher_usages: ['Lượt dùng voucher', 'Giỏ và voucher'],
  checkouts: ['Lượt đặt hàng', 'Đặt hàng'],
  orders: ['Đơn tổng', 'Đặt hàng'],
  shop_orders: ['Đơn của từng shop', 'Đặt hàng'],
  order_items: ['Món trong đơn', 'Đặt hàng'],
  order_history: ['Lịch sử đơn', 'Đặt hàng'],
  shipments: ['Vận đơn', 'Vận chuyển'],
  shipment_history: ['Lịch sử vận đơn', 'Vận chuyển'],
  provinces: ['Tỉnh/thành', 'Vận chuyển'],
  districts: ['Quận/huyện', 'Vận chuyển'],
  wards: ['Phường/xã', 'Vận chuyển'],
  returns: ['Yêu cầu trả hàng', 'Trả hàng'],
  return_items: ['Món trả', 'Trả hàng'],
  reviews: ['Đánh giá', 'Tương tác'],
  conversations: ['Cuộc trò chuyện', 'Tương tác'],
  messages: ['Tin nhắn', 'Tương tác'],
  notifications: ['Thông báo', 'Tương tác'],
  affiliates: ['Cộng tác viên', 'Cộng tác viên'],
  affiliate_clicks: ['Lượt bấm link', 'Cộng tác viên'],
  payments: ['Giao dịch VNPay', 'Thanh toán'],
  refunds: ['Hoàn tiền', 'Thanh toán'],
  seller_earnings: ['Tiền shop theo đơn', 'Ví và rút tiền'],
  wallets: ['Ví (shop, CTV)', 'Ví và rút tiền'],
  wallet_transactions: ['Biến động ví', 'Ví và rút tiền'],
  withdrawals: ['Yêu cầu rút tiền', 'Ví và rút tiền'],
  cod_reconciliations: ['Đợt đối soát COD', 'Đối soát'],
  cod_reconciliation_items: ['Dòng đối soát COD', 'Đối soát'],
  shop_approvals: ['Duyệt hồ sơ shop', 'Duyệt'],
  affiliate_approvals: ['Duyệt cộng tác viên', 'Duyệt'],
  order_checks: ['Kiểm tra đơn lớn', 'Duyệt'],
  disputes: ['Tranh chấp', 'Duyệt'],
  violations: ['Báo cáo vi phạm', 'Duyệt'],
  withdrawal_approvals: ['Duyệt rút tiền', 'Duyệt'],
};

/** Cột chứa mã của bảng ở database khác (không có khóa ngoại): tên cột Prisma → bảng đích */
const CROSS = {
  userId: 'users',
  buyerId: 'users',
  ownerId: 'users',
  sellerId: 'users',
  reporterId: 'users',
  shopId: 'shops',
  productId: 'products',
  orderId: 'orders',
  shopOrderId: 'shop_orders',
  returnId: 'returns',
  affiliateId: 'affiliates',
  withdrawalId: 'withdrawals',
  provinceId: 'provinces',
  districtId: 'districts',
};

const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

function parse(service) {
  const text = readFileSync(join(ROOT, 'services', service.dir, 'prisma', 'schema.prisma'), 'utf8');
  const models = [];
  for (const m of text.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    const [, name, body] = m;
    const table = /@@map\("(\w+)"\)/.exec(body)?.[1] ?? snake(name);
    const lines = body.split(/\r?\n/).map((l) => l.trim());
    const fields = [];
    const blockUnique = new Set();
    let compositeId = null;
    for (const l of lines) {
      let b = /^@@(unique|id)\(\[([\w, ]+)\]/.exec(l);
      if (b) {
        const cols = b[2].split(',').map((s) => s.trim());
        if (cols.length === 1) blockUnique.add(cols[0]);
        else if (b[1] === 'id') compositeId = cols;
        continue;
      }
      b = /^(\w+)\s+(\w+)(\[\])?(\?)?\s*(.*)$/.exec(l);
      if (!b || l.startsWith('//')) continue;
      const [, fname, type, list, optional, rest] = b;
      fields.push({
        name: fname,
        type,
        list: !!list,
        optional: !!optional,
        column: /@map\("(\w+)"\)/.exec(rest)?.[1] ?? snake(fname),
        id: /@id\b/.test(rest),
        unique: /@unique\b/.test(rest),
        relation: /@relation\([^)]*fields:\s*\[(\w+)\]/.exec(rest)?.[1] ?? null,
      });
    }
    models.push({ name, table, fields, blockUnique, compositeId });
  }
  return models;
}

const all = SERVICES.map((s) => ({
  ...s,
  models: parse(s).filter((m) => !TECHNICAL.has(m.table)),
}));
const tableOfModel = new Map(all.flatMap((s) => s.models.map((m) => [m.name, m.table])));
const dbOfTable = new Map(all.flatMap((s) => s.models.map((m) => [m.table, s.db])));

function render(file, services, title) {
  const out = [];
  const links = [];
  const p = (s = '') => out.push(s);

  p(`@startuml ${file}`);
  p(
    "' ERD đầy đủ (tầng 2): 48 bảng nghiệp vụ của 4 database. SINH TỰ ĐỘNG từ schema.prisma, đừng sửa tay:",
  );
  p("'   node scripts/gen-erd-day-du.mjs");
  p('skinparam defaultFontName "DejaVu Sans"');
  p('skinparam shadowing false');
  p('skinparam dpi 130');
  p('skinparam packageStyle rectangle');
  p('skinparam linetype ortho');
  p('skinparam nodesep 30');
  p('skinparam ranksep 55');
  p('skinparam ArrowColor #172554');
  p('skinparam package {\n  BorderColor #C8A96B\n  FontColor #172554\n  FontStyle bold\n}');
  p(
    'skinparam class {\n  BackgroundColor #FFFFFF\n  BorderColor #172554\n  HeaderBackgroundColor #F6F0E3\n  FontColor #172554\n  AttributeFontColor #1F2937\n  AttributeFontSize 11\n  FontSize 13\n}',
  );
  p(
    'skinparam legend {\n  BackgroundColor #FFFFFF\n  BorderColor #C8A96B\n  FontColor #1F2937\n  FontSize 12\n}',
  );
  p('hide circle');
  p('hide empty methods');
  p('');
  p(`title ${title}`);
  p('');

  let count = 0;
  for (const s of services) {
    p(`package "${s.db} · ${s.label} (${s.models.length} bảng)" {`);
    const groups = [...new Set(s.models.map((m) => TABLES[m.table]?.[1] ?? 'Khác'))];
    for (const g of groups) {
      const inGroup = s.models.filter((m) => (TABLES[m.table]?.[1] ?? 'Khác') === g);
      const indent = groups.length > 1 ? '    ' : '  ';
      if (groups.length > 1) p(`  package "${g}" {`);
      for (const m of inGroup) {
        count += 1;
        const vi = TABLES[m.table]?.[0] ?? '';
        p(`${indent}entity "${m.table}${vi ? `\\n${vi}` : ''}" as ${m.table} {`);
        if (m.compositeId) {
          const cols = m.compositeId.map(
            (c) => m.fields.find((f) => f.name === c)?.column ?? snake(c),
          );
          p(`${indent}  * (${cols.join(', ')}) <<PK>>`);
        }
        for (const f of m.fields.filter((x) => x.id)) p(`${indent}  * ${f.column} <<PK>>`);
        p(`${indent}  --`);
        const fkCols = new Set();
        for (const rel of m.fields.filter((x) => x.relation)) {
          const fk = m.fields.find((x) => x.name === rel.relation);
          if (!fk) continue;
          fkCols.add(fk.name);
          p(`${indent}  ${fk.column} <<FK>>`);
          const parent = tableOfModel.get(rel.type);
          const unique = fk.unique || m.blockUnique.has(fk.name);
          const parentSide = fk.optional ? '|o' : '||';
          const childSide = unique ? 'o|' : 'o{';
          links.push(`${parent} ${parentSide}--${childSide} ${m.table}`);
        }
        for (const f of m.fields) {
          const target = CROSS[f.name];
          if (!target || fkCols.has(f.name) || f.relation || f.list) continue;
          if (dbOfTable.get(target) === s.db) continue;
          if (!dbOfTable.has(target)) continue;
          p(`${indent}  ${f.column} → ${target}`);
        }
        p(`${indent}}`);
      }
      if (groups.length > 1) p('  }');
    }
    p('}');
    p('');
  }
  for (const l of [...new Set(links)]) p(l);
  p('');
  p('legend bottom left');
  p('  <b>Đọc sơ đồ</b>');
  p(
    '  ||  đúng một     |o  không hoặc một (khóa ngoại cho phép trống)     o|  không hoặc một     o{  không hoặc nhiều',
  );
  p(
    '  Đường nối: khóa ngoại trong cùng database.  Cột ghi "→ bảng": mã của bảng ở database khác, không có khóa ngoại',
  );
  p(
    '  (mỗi service chỉ đọc ghi database của mình, lấy dữ liệu của service khác qua REST hoặc sự kiện).',
  );
  p(
    '  Mỗi bảng chỉ ghi khóa chính, khóa ngoại, cột nối; cột đầy đủ xem schema.prisma của từng service.',
  );
  p(
    '  Mỗi database còn 3–4 bảng kỹ thuật không vẽ: outbox_events, inbox_events, audit_logs, settings.',
  );
  p('endlegend');
  p('@enduml');

  writeFileSync(join(OUT_DIR, `${file}.puml`), `${out.join('\n')}\n`);
  console.log(`Đã ghi ${file}.puml: ${count} bảng, ${new Set(links).size} quan hệ khóa ngoại.`);
}

const total = all.reduce((n, s) => n + s.models.length, 0);
render('19-erd-day-du', all, `Sơ đồ dữ liệu đầy đủ: ${total} bảng nghiệp vụ của 4 database`);
for (const s of all) {
  render(s.file, [s], `${s.db} · ${s.label}: ${s.models.length} bảng nghiệp vụ`);
}
