import { shopLocation } from './catalog.service';

describe('shopLocation: nơi gửi hàng trên thẻ sản phẩm', () => {
  it('lấy tỉnh/thành ở cuối địa chỉ lấy hàng', () => {
    expect(shopLocation('25 Kim Mã, Phường Kim Mã, Quận Ba Đình, Hà Nội')).toBe('Hà Nội');
    expect(shopLocation('30 Bạch Đằng, Phường Hải Châu I, Quận Hải Châu, Đà Nẵng')).toBe('Đà Nẵng');
  });

  it('Hồ Chí Minh ghi gọn "TP.HCM", bỏ tiền tố Thành phố/Tỉnh', () => {
    expect(shopLocation('120 Lê Lợi, Phường Bến Nghé, Quận 1, Hồ Chí Minh')).toBe('TP.HCM');
    expect(shopLocation('1 Lê Duẩn, Quận 1, Thành phố Hồ Chí Minh')).toBe('TP.HCM');
    expect(shopLocation('Số 2, Thị xã Từ Sơn, Tỉnh Bắc Ninh')).toBe('Bắc Ninh');
  });

  it('chưa có địa chỉ thì null', () => {
    expect(shopLocation(null)).toBeNull();
    expect(shopLocation('  ')).toBeNull();
  });
});
