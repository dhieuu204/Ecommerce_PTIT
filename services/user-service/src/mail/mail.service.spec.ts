import { senderName, withSenderName } from './mail.service';

describe('withSenderName', () => {
  it('thay tên hiển thị, giữ nguyên địa chỉ', () => {
    expect(withSenderName('HK Shop <no-reply@hktech.space>', 'Sàn Mới')).toBe(
      '"Sàn Mới" <no-reply@hktech.space>',
    );
    expect(withSenderName('no-reply@hktech.space', 'Sàn Mới')).toBe(
      '"Sàn Mới" <no-reply@hktech.space>',
    );
  });

  it('không lấy được tên sàn thì giữ MAIL_FROM', () => {
    expect(withSenderName('HK Shop <a@b.vn>', null)).toBe('HK Shop <a@b.vn>');
  });

  it('tên có ký tự lạ không chen được địa chỉ hay dòng mới vào tiêu đề mail', () => {
    expect(withSenderName('X <a@b.vn>', 'Ke "xau" <e@x.vn>\r\nBcc: z@z.vn')).toBe(
      '"Ke xau e@x.vnBcc: z@z.vn" <a@b.vn>',
    );
  });
});

describe('senderName', () => {
  it('lấy tên hiển thị trong MAIL_FROM, không có thì dùng HK Shop', () => {
    expect(senderName('HK Shop <no-reply@hktech.space>')).toBe('HK Shop');
    expect(senderName('"Sàn A" <a@b.vn>')).toBe('Sàn A');
    expect(senderName('a@b.vn')).toBe('HK Shop');
  });
});
