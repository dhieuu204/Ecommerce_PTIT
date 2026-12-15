import { AuditLogController, AuditLogQuery } from './audit-log.controller';
import { auditIds, auditKey, type AuditTargetNamer } from './audit-names';
import type { AuditLogRow, AuditReadDb } from './db-types';

const SHOP = '0b5c5f3e-8f0a-4d7a-9a51-2f0f4f7f9a01';
const USER = '6f1d2c3b-1a2b-4c5d-8e9f-0a1b2c3d4e5f';

function row(targetType: string, targetId: string): AuditLogRow {
  return {
    id: `${targetType}-${targetId}`,
    actorId: 'admin-1',
    actorName: 'Bình',
    action: 'TEST',
    targetType,
    targetId,
    reason: null,
    before: null,
    after: null,
    createdAt: new Date('2026-12-15T00:00:00Z'),
  };
}

function db(items: AuditLogRow[]): AuditReadDb {
  return {
    auditLog: {
      findMany: jest.fn().mockResolvedValue(items),
      count: jest.fn().mockResolvedValue(items.length),
    },
  };
}

const query = Object.assign(new AuditLogQuery(), { page: 1, pageSize: 20 });

describe('GET /admin/audit-logs: tên đối tượng (QT-25)', () => {
  it('gắn tên do service tra được; đối tượng không tra được thì targetName = null', async () => {
    const items = [row('SHOP', SHOP), row('FLASH_SALE', 'hours')];
    const namer: AuditTargetNamer = {
      names: jest.fn().mockResolvedValue(new Map([[auditKey('SHOP', SHOP), 'Táo Xanh']])),
    };
    const page = await new AuditLogController(db(items), namer).list(query);
    expect(page.items.map((r) => r.targetName)).toEqual(['Táo Xanh', null]);
    expect(page.total).toBe(2);
    expect(namer.names).toHaveBeenCalledWith(items);
  });

  it('tra tên lỗi thì vẫn trả nhật ký, chỉ thiếu tên', async () => {
    const namer: AuditTargetNamer = {
      names: jest.fn().mockRejectedValue(new Error('mất kết nối')),
    };
    const page = await new AuditLogController(db([row('SHOP', SHOP)]), namer).list(query);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]!.targetName).toBeNull();
  });

  it('service không khai báo lớp tra tên: targetName = null', async () => {
    const page = await new AuditLogController(db([row('USER', USER)])).list(query);
    expect(page.items[0]!.targetName).toBeNull();
  });
});

describe('auditIds', () => {
  it('chỉ lấy mã dạng UUID của đúng loại, không trùng', () => {
    const targets = [
      row('SHOP', SHOP),
      row('SHOP', SHOP),
      row('SHOP', 'không-phải-uuid'),
      row('USER', USER),
      row('PAGE_SECTION', 'home'),
    ];
    expect(auditIds(targets, 'SHOP')).toEqual([SHOP]);
    expect(auditIds(targets, 'USER')).toEqual([USER]);
    expect(auditIds(targets, 'PAGE_SECTION')).toEqual([]);
  });
});
