import { DEMO_PASSWORD } from '@san/shared';
import { resolveDemoPassword } from './demo-password';

describe('resolveDemoPassword', () => {
  it('máy dev không đặt gì thì dùng mật khẩu demo chung', () => {
    expect(resolveDemoPassword({})).toBe(DEMO_PASSWORD);
    expect(resolveDemoPassword({ DEMO_PASSWORD: '  ' })).toBe(DEMO_PASSWORD);
  });

  it('có DEMO_PASSWORD thì dùng mật khẩu đó', () => {
    expect(resolveDemoPassword({ NODE_ENV: 'production', DEMO_PASSWORD: 'mat-khau-rieng' })).toBe(
      'mat-khau-rieng',
    );
  });

  it('production thiếu mật khẩu riêng, hoặc đặt lại đúng mật khẩu công khai, thì dừng', () => {
    expect(() => resolveDemoPassword({ NODE_ENV: 'production' })).toThrow('DEMO_PASSWORD');
    expect(() => resolveDemoPassword({ NODE_ENV: 'production', DEMO_PASSWORD: '' })).toThrow();
    expect(() => resolveDemoPassword({ NODE_ENV: 'production', DEMO_PASSWORD })).toThrow();
  });

  it('mật khẩu ngắn hơn 8 ký tự thì dừng', () => {
    expect(() => resolveDemoPassword({ DEMO_PASSWORD: 'ngan' })).toThrow('8 ký tự');
  });
});
