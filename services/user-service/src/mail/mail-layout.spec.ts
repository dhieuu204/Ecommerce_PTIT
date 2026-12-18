import { renderMail } from './mail-layout';

const site = { name: 'HK Shop', hotline: '0986868686', email: 'hotro@hkshop.vn' };

describe('renderMail', () => {
  it('có tên sàn, lời chào theo tên, ô mã, chữ ký và liên hệ ở cả bản chữ lẫn HTML', () => {
    const { text, html } = renderMail(
      {
        title: 'Xác minh địa chỉ email',
        name: 'An',
        lines: ['Nhập mã dưới đây:'],
        code: '123456',
        after: ['Mã có hiệu lực trong 10 phút.'],
        note: 'Nếu bạn không đăng ký, hãy bỏ qua email này.',
      },
      site,
    );
    for (const s of [
      'Xin chào An,',
      '123456',
      'Đội ngũ HK Shop',
      'gọi 0986868686',
      'hotro@hkshop.vn',
    ]) {
      expect(text).toContain(s);
      expect(html).toContain(s);
    }
    expect(html).toContain('Xác minh địa chỉ email');
  });

  it('nội dung có ký tự HTML được thoát; không có nút thì không có thẻ a', () => {
    const { html } = renderMail({ title: 'T', lines: ['<b>sai</b> & "khác"'] }, site);
    expect(html).toContain('&#60;b&#62;sai&#60;/b&#62; &#38; &#34;khác&#34;');
    expect(html).not.toContain('<a ');
  });

  it('chưa điền liên hệ thì không có dòng hỗ trợ; không có tên thì chào chung', () => {
    const { text } = renderMail(
      { title: 'T', lines: ['x'], button: { label: 'Mở', url: 'https://hktech.space/a' } },
      { name: 'HK Shop', hotline: null, email: null },
    );
    expect(text).toContain('Xin chào,');
    expect(text).toContain('Mở: https://hktech.space/a');
    expect(text).not.toContain('Cần hỗ trợ');
  });
});
