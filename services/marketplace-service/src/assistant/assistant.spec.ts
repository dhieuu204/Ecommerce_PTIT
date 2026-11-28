import {
  descriptionExcerpt,
  asksAboutOrders,
  finalizeAnswer,
  looksUngrounded,
  parseSpecs,
  refsIn,
  vnDayStart,
} from './assistant.text';
import { RefBook } from './assistant.tools';

describe('Trợ lý AI: xử lý câu trả lời (AI-01)', () => {
  it('tách khối gợi ý, giữ mã ngắn hợp lệ, bỏ mã mô hình tự bịa', () => {
    const raw =
      'Mình gợi ý:\n1. Galaxy A55 [[P1]] pin trâu\n2. Máy lạ [[P7]]\n\n\n[[goi-y: So sánh 2 máy | Rẻ hơn không? | So sánh 2 máy]]';
    const out = finalizeAnswer(raw, new Set(['P1', 'P2']));
    expect(out.text).toBe('Mình gợi ý:\n1. Galaxy A55 [[P1]] pin trâu\n2. Máy lạ');
    expect(out.refs).toEqual(['P1']);
    expect(out.suggestions).toEqual(['So sánh 2 máy', 'Rẻ hơn không?']);
  });

  it('chấp nhận "gợi ý" có dấu, bỏ câu gợi ý quá dài, tối đa 3 câu', () => {
    const long = 'x'.repeat(61);
    const out = finalizeAnswer(`OK [[gợi ý: a | ${long} | b | c | d]]`, new Set());
    expect(out.text).toBe('OK');
    expect(out.suggestions).toEqual(['a', 'b', 'c']);
  });

  it('mã đơn D1 và mã sản phẩm, theo thứ tự xuất hiện, không trùng', () => {
    expect(refsIn('[[D1]] rồi [[P2]] và [[D1]] [[X9]]')).toEqual(['D1', 'P2']);
  });

  it('đọc thông số "Thông số nổi bật" và rút gọn mô tả bỏ phần thông số', () => {
    const d =
      'Máy mỏng nhẹ, pin tốt cho cả ngày dùng.\n\nThông số nổi bật:\n- Chip: Snapdragon 8 Gen 3\n- Pin: 5.000 mAh\n- Ghi chú không có dấu hai chấm\n';
    expect(parseSpecs(d)).toEqual([
      { label: 'Chip', value: 'Snapdragon 8 Gen 3' },
      { label: 'Pin', value: '5.000 mAh' },
    ]);
    expect(descriptionExcerpt(d)).toBe('Máy mỏng nhẹ, pin tốt cho cả ngày dùng.');
    expect(descriptionExcerpt('a b c d e f', 7)).toBe('a b c…');
  });

  it('0 giờ hôm nay theo giờ Việt Nam', () => {
    // 28/11 01:30 giờ VN = 27/11 18:30 UTC → 0 giờ 28/11 VN = 27/11 17:00 UTC
    expect(vnDayStart(new Date('2026-11-27T18:30:00Z')).toISOString()).toBe(
      '2026-11-27T17:00:00.000Z',
    );
    // 27/11 16:59 UTC vẫn là 27/11 giờ VN
    expect(vnDayStart(new Date('2026-11-27T16:59:00Z')).toISOString()).toBe(
      '2026-11-26T17:00:00.000Z',
    );
  });
});

describe('Trợ lý AI: câu trả lời chưa tra dữ liệu', () => {
  const known = new Set(['P1']);
  it('liệt kê sản phẩm in đậm mà chưa gọi công cụ nào → phải tra lại', () => {
    const text =
      'Bạn xem 2 máy này nhé:\n1. **Xiaomi POCO X6 Pro**: chip mạnh\n2. **Redmi Note 13**: pin trâu';
    expect(looksUngrounded(text, [], known)).toBe(true);
    expect(looksUngrounded('- **Lenovo Tab M11**: màn 11 inch', [], known)).toBe(true);
    // Đã tra sàn rồi thì danh sách là dữ liệu thật
    expect(looksUngrounded(text, ['search_products'], known)).toBe(false);
  });

  it('nhắc mã ngắn không có thật → phải tra lại, kể cả khi đã gọi công cụ', () => {
    expect(looksUngrounded('Bạn bấm vào đơn [[D1]] nhé', [], known)).toBe(true);
    expect(looksUngrounded('Máy [[P9]] rẻ hơn', ['search_products'], known)).toBe(true);
    expect(looksUngrounded('Máy [[P1]] vẫn hợp nhất', [], known)).toBe(false);
  });

  it('chào hỏi, hỏi lại, giải thích kiến thức chung không bị coi là bịa', () => {
    expect(looksUngrounded('Chào bạn! Bạn đang tìm gì để mình tìm giúp?', [], known)).toBe(false);
    expect(looksUngrounded('Bạn định dùng laptop để làm gì, tầm 15 hay 25 triệu?', [], known)).toBe(
      false,
    );
    expect(looksUngrounded('5G là mạng di động mới, **nhanh hơn 4G** nhiều.', [], known)).toBe(
      false,
    );
  });
});

describe('Trợ lý AI: nhận ra câu hỏi về đơn hàng', () => {
  it('hỏi, than phiền về đơn và giao hàng', () => {
    for (const q of [
      'đơn mình giao chậm quá, bực ghê',
      'Đơn 2611ABC tới đâu rồi',
      'hàng giao lâu thế',
      'mình chưa nhận được hàng',
      'bao giờ giao tới vậy shop',
      'hủy giúp mình đơn gần nhất',
    ]) {
      expect(asksAboutOrders(q)).toBe(true);
    }
  });
  it('chữ "đơn" theo nghĩa khác thì không', () => {
    for (const q of [
      'máy này dùng có đơn giản không',
      'đơn vị đo là gì',
      'mua đơn lẻ được không',
      'điện thoại pin trâu',
    ]) {
      expect(asksAboutOrders(q)).toBe(false);
    }
  });
});

describe('Trợ lý AI: sổ mã ngắn', () => {
  it('cùng sản phẩm dùng lại mã cũ; sản phẩm và đơn đánh số riêng; mã lạ không đổi ra sản phẩm', () => {
    const book = new RefBook();
    expect(book.product('a', 'Máy A')).toBe('P1');
    expect(book.product('b', 'Máy B')).toBe('P2');
    expect(book.product('a', 'Máy A')).toBe('P1');
    expect(book.order('o1', '2611AAA-1')).toBe('D1');
    expect(book.productId(' p2 ')).toBe('b');
    expect(book.productId('D1')).toBeUndefined();
    expect(book.productId('P9')).toBeUndefined();
    expect(book.productId(42)).toBeUndefined();
    // Mở lại từ dữ liệu đã lưu: đánh số tiếp
    const again = new RefBook({ ...book.entries });
    expect(again.product('c', 'Máy C')).toBe('P3');
  });
});
