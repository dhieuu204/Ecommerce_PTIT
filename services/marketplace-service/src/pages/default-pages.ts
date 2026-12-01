/**
 * Các trang tạo sẵn lúc chạy lần đầu để admin sửa trên web (ADM-05). Nội dung theo các quyết định đã chốt
 * (docs/phan-tich/02, 12, 14, 17). Số trong {{…}} web thay bằng cấu hình đang dùng (apps/web/src/lib/rich-text.ts).
 */

/** Trang mà form đăng ký và mở shop bắt đồng ý */
export const REQUIRED_SLUGS = ['dieu-khoan-su-dung', 'chinh-sach-bao-mat', 'quy-dinh-nguoi-ban'];

export const DEFAULT_PAGES: Array<{ slug: string; title: string; content: string }> = [
  {
    slug: 'gioi-thieu',
    title: 'Giới thiệu',
    content: `{{ten_san}} là sàn thương mại điện tử nhiều shop, chuyên đồ điện tử: điện thoại, máy tính bảng, laptop, màn hình và PC, gaming, đồng hồ, âm thanh, phụ kiện.

## Mua hàng
- Một giỏ hàng, đặt nhiều shop cùng lúc; mỗi shop giao một kiện riêng.
- Thanh toán qua VNPay hoặc trả tiền khi nhận hàng.
- Giao hàng qua Giao Hàng Nhanh (GHN).

## Bán hàng
Mỗi tài khoản mở được một shop. Hồ sơ shop được duyệt trước khi bán. Xem [Quy định người bán](/trang/quy-dinh-nguoi-ban).`,
  },
  {
    slug: 'dieu-khoan-su-dung',
    title: 'Điều khoản sử dụng',
    content: `## 1. Tài khoản
- Đăng ký bằng email và xác minh bằng mã gửi về email, hoặc đăng nhập bằng Google.
- Bạn giữ bí mật mật khẩu. Nhập sai nhiều lần liên tiếp thì tài khoản bị khóa đăng nhập tạm thời.
- Sàn có thể khóa tài khoản vi phạm và ghi rõ lý do.

## 2. Đặt hàng
- Giá, phí vận chuyển và voucher được chốt ở bước xác nhận đơn.
- Đơn trả trước cần thanh toán trong {{han_thanh_toan}}, quá hạn thì đơn tự hủy.
- Đơn có giá trị lớn có thể được sàn kiểm tra trước khi shop xử lý, tối đa {{han_kiem_tra_don}}. Quá hạn thì đơn tự hủy và hoàn tiền nếu đã trả.
- Shop xác nhận đơn trong {{han_xac_nhan}} và bàn giao cho đơn vị vận chuyển trong {{han_ban_giao}}. Quá hạn thì đơn tự hủy và hoàn tiền nếu đã trả.

## 3. Hủy đơn
- Trước khi shop xác nhận: người mua hủy ngay.
- Sau khi shop xác nhận và trước khi bàn giao: người mua gửi yêu cầu, shop đồng ý thì đơn được hủy.

## 4. Trả hàng
Xem [Trả hàng và hoàn tiền](/trang/tra-hang-hoan-tien).

## 5. Nội dung người dùng đăng
Đánh giá, tin nhắn, sản phẩm không được chứa thông tin sai sự thật, xúc phạm, hàng cấm hoặc hàng giả. Sàn có thể gỡ nội dung vi phạm.

## 6. Thay đổi điều khoản
Nội dung mới có hiệu lực từ khi đăng ở trang này. Đơn đã đặt giữ các điều kiện lúc đặt.`,
  },
  {
    slug: 'chinh-sach-bao-mat',
    title: 'Chính sách bảo mật',
    content: `## Thông tin sàn lưu
- Tài khoản: email, họ tên, số điện thoại, ngày sinh và giới tính nếu bạn điền. Mật khẩu được lưu dạng đã mã hóa một chiều.
- Địa chỉ nhận hàng, đơn hàng, đánh giá, tin nhắn với shop.
- Người bán: thông tin shop, địa chỉ lấy hàng, tài khoản ngân hàng nhận tiền.

## Sàn dùng thông tin để
- Xử lý đơn hàng, thanh toán, giao hàng, trả hàng và hoàn tiền.
- Gửi mã xác minh và thông báo về đơn hàng.
- Xử lý khiếu nại và vi phạm.

## Chia sẻ với bên khác
- **Shop bạn mua**: tên, số điện thoại, địa chỉ nhận hàng của đơn đó.
- **Giao Hàng Nhanh (GHN)**: thông tin cần để giao hàng.
- **VNPay**: thông tin giao dịch. Sàn không lưu thông tin thẻ của bạn.
- **Google**: khi bạn chọn đăng nhập bằng Google.
- **Trợ lý AI (Google Gemini)**: câu hỏi của bạn; khi bạn hỏi về đơn hàng, chỉ gửi mã đơn, tên món, trạng thái và mốc thời gian, không gửi tên, số điện thoại, địa chỉ, số tiền.

## Quyền của bạn
Bạn xem và sửa thông tin ở [Tài khoản của tôi](/tai-khoan/ho-so). Thông tin trong đơn đã đặt được giữ để đối chiếu.`,
  },
  {
    slug: 'thanh-toan',
    title: 'Thanh toán',
    content: `## Trả trước qua VNPay
- Thanh toán trong {{han_thanh_toan}} kể từ khi đặt, quá hạn thì đơn tự hủy.
- Đơn bị hủy sau khi đã trả thì được hoàn đủ số tiền đã trả cho phần bị hủy.

## Trả tiền khi nhận hàng (COD)
Chỉ chọn được khi **mọi shop** trong đơn đều nhận COD. Bạn trả tiền cho từng kiện hàng.

## Voucher
- Mỗi shop trong đơn dùng tối đa một voucher của shop đó.
- Cả đơn dùng tối đa một voucher của sàn và một mã miễn phí vận chuyển.`,
  },
  {
    slug: 'van-chuyen',
    title: 'Vận chuyển',
    content: `- Hàng được giao qua Giao Hàng Nhanh (GHN), mỗi shop một kiện.
- Phí vận chuyển tính theo khối lượng và địa chỉ, hiện ở bước xác nhận đơn.
- Shop xác nhận trong {{han_xac_nhan}}, bàn giao cho GHN trong {{han_ban_giao}}.
- Theo dõi hành trình ở [Đơn mua](/tai-khoan/don-mua).
- Giao không thành công nhiều lần thì kiện được trả về shop. Đơn trả trước được hoàn tiền hàng, không hoàn phí vận chuyển chiều đi.`,
  },
  {
    slug: 'tra-hang-hoan-tien',
    title: 'Trả hàng và hoàn tiền',
    content: `## Thời hạn
Gửi yêu cầu trong {{han_tra_hang}} kể từ khi đơn được giao. Bấm "Đã nhận hàng" thì đơn hoàn tất và không gửi yêu cầu được nữa.

## Lý do được chấp nhận
- Hàng lỗi, không hoạt động
- Hư hỏng, bể vỡ
- Giao sai mẫu, màu, phiên bản
- Thiếu hàng, thiếu phụ kiện
- Không đúng mô tả
- Hàng giả, hàng nhái

Yêu cầu cần có ảnh bằng chứng.

## Các bước
1. Shop trả lời trong {{han_shop_tra_loi}}; quá hạn thì yêu cầu tự được chấp nhận.
2. Nếu cần gửi hàng về, bạn giao cho đơn vị vận chuyển trong {{han_gui_tra}}.
3. Shop kiểm hàng trong {{han_kiem_hang}} kể từ khi nhận; quá hạn thì sàn hoàn tiền.
4. Shop từ chối thì bạn khiếu nại trong {{han_khieu_nai}} để sàn phân xử.

## Hoàn tiền
Đơn trả trước được hoàn về tài khoản đã thanh toán qua VNPay. Đơn COD được chuyển khoản vào tài khoản ngân hàng bạn điền trong yêu cầu.`,
  },
  {
    slug: 'quy-dinh-nguoi-ban',
    title: 'Quy định người bán',
    content: `## Mở shop
- Mỗi tài khoản mở một shop, hồ sơ được duyệt trước khi bán.
- Đổi tên shop hoặc tài khoản ngân hàng cần duyệt lại.

## Phí
- Phí sàn {{phi_san}} trên tiền hàng sau voucher của shop, chỉ tính cho đơn hoàn tất.
- Voucher của shop do shop chịu, voucher của sàn do sàn chịu.

## Xử lý đơn
- Xác nhận đơn trong {{han_xac_nhan}}, bàn giao cho đơn vị vận chuyển trong {{han_ban_giao}}. Quá hạn thì đơn tự hủy.
- Trả lời yêu cầu trả hàng trong {{han_shop_tra_loi}}, kiểm hàng trả trong {{han_kiem_hang}}.

## Tiền bán hàng
- Tiền vào số dư rút được khi đơn hoàn tất, không còn yêu cầu trả hàng và tiền đã về sàn.
- Rút tối thiểu {{rut_toi_thieu}} mỗi lần, mỗi lúc một yêu cầu, không thu phí rút. Yêu cầu rút được duyệt trước khi chuyển khoản.

## Không được bán
Hàng giả, hàng nhái, hàng cấm, hàng không đúng mô tả. Vi phạm thì sản phẩm bị gỡ, shop có thể bị đình chỉ.`,
  },
];
