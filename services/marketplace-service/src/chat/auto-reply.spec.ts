import { autoReplyOf, inHours, pickAutoReply, type AutoContext } from './auto-reply';

const open = { onVacation: false, vacationNote: null, vacationUntil: null };
/** 14:00 giờ Việt Nam */
const now = new Date('2026-12-01T07:00:00Z');
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
const ctx = (over: Partial<AutoContext> = {}): AutoContext => ({
  text: 'chào shop',
  now,
  lastShopMessageAt: null,
  lastAwayAt: null,
  ...over,
});
const config = autoReplyOf({
  welcome: 'Chào bạn',
  away: { text: 'Ngoài giờ', from: '22:00', to: '08:00' },
  faqs: [{ question: 'Bao lâu nhận được hàng?', answer: '2-3 ngày' }],
});

describe('trả lời chat tự động (SHP-11)', () => {
  it('chào khi khách nhắn lần đầu, không chào lại trong 24 giờ', () => {
    expect(pickAutoReply(config, open, ctx())).toEqual({ kind: 'welcome', text: 'Chào bạn' });
    expect(pickAutoReply(config, open, ctx({ lastShopMessageAt: ago(23) }))).toBeNull();
    expect(pickAutoReply(config, open, ctx({ lastShopMessageAt: ago(25) }))?.kind).toBe('welcome');
    expect(pickAutoReply({ ...config, welcome: null }, open, ctx())).toBeNull();
  });

  it('câu hỏi thường gặp: gõ có dấu hay không, hoa hay thường đều được, luôn trả lời', () => {
    for (const text of ['Bao lâu nhận được hàng?', 'bao lau nhan duoc hang']) {
      expect(pickAutoReply(config, open, ctx({ text, lastShopMessageAt: ago(0) }))).toEqual({
        kind: 'faq',
        text: '2-3 ngày',
      });
    }
    const other = ctx({ text: 'bao lâu', lastShopMessageAt: ago(0) });
    expect(pickAutoReply(config, open, other)).toBeNull();
    // Tin ảnh và câu hỏi chỉ có ký hiệu không khớp nhầm
    const odd = { ...config, welcome: null, faqs: [{ question: '???', answer: 'x' }] };
    expect(pickAutoReply(odd, open, ctx({ text: '!!!' }))).toBeNull();
    expect(pickAutoReply(config, open, ctx({ text: null, lastShopMessageAt: ago(1) }))).toBeNull();
  });

  it('ngoài giờ thay lời chào, không nhắc lại trong 6 giờ', () => {
    const night = new Date('2026-12-01T16:00:00Z'); // 23:00
    const at = (over: Partial<AutoContext> = {}) => ctx({ now: night, ...over });
    expect(pickAutoReply(config, open, at())).toEqual({ kind: 'away', text: 'Ngoài giờ' });
    const recent = new Date(night.getTime() - 5 * 3_600_000);
    expect(pickAutoReply(config, open, at({ lastAwayAt: recent }))).toBeNull();
    const old = new Date(night.getTime() - 7 * 3_600_000);
    expect(pickAutoReply(config, open, at({ lastAwayAt: old }))?.kind).toBe('away');
  });

  it('shop tạm nghỉ: dùng lời nhắn tạm nghỉ, kể cả khi không đặt giờ làm việc', () => {
    const shop = { onVacation: true, vacationNote: 'Nghỉ tới 5/12', vacationUntil: null };
    const none = autoReplyOf({});
    expect(pickAutoReply(none, shop, ctx())).toEqual({ kind: 'away', text: 'Nghỉ tới 5/12' });
    expect(pickAutoReply(none, { ...shop, vacationNote: null }, ctx())?.text).toContain('tạm nghỉ');
    expect(pickAutoReply(none, open, ctx())).toBeNull();
  });

  it('khoảng giờ trong ngày và qua đêm', () => {
    expect(inHours(now, '13:00', '14:00')).toBe(false);
    expect(inHours(now, '14:00', '15:00')).toBe(true);
    expect(inHours(now, '22:00', '08:00')).toBe(false);
    expect(inHours(new Date('2026-12-01T00:59:00Z'), '22:00', '08:00')).toBe(true); // 07:59
    expect(inHours(new Date('2026-12-01T01:00:00Z'), '22:00', '08:00')).toBe(false); // 08:00
  });
});
