# Quyết định: sàn để người dùng tự quyết, không viết cứng trong code

Chủ đồ án chốt ngày 01/12/2026 qua bảng câu hỏi, sau khi bản công khai `hktech.space` lộ việc banner, nội dung và một số con số viết cứng trong code. Nguyên tắc: **nội dung và cách vận hành do admin, người bán, người mua đặt trên web**; code chỉ giữ giá trị mặc định khi chưa ai đặt.

## 1. Nội dung sàn (admin)

| # | Chủ đề | Chốt |
| --- | --- | --- |
| 1 | Trang chủ | **Tự dựng bằng khối**: thêm, bớt, xếp thứ tự, ẩn/hiện; mỗi khối đặt tiêu đề, chọn danh mục hoặc tự chọn sản phẩm, shop, ảnh. |
| 2 | Trang nội dung | Admin **tạo trang tùy ý**, soạn đơn giản (tiêu đề, danh sách, đậm, link), có xem trước, không thêm thư viện. Con số chính sách chèn tự động từ cấu hình. |
| 3 | Thông tin sàn | Admin sửa: liên hệ; cột và link chân trang; tên sàn và logo; màu chủ đạo. |
| 4 | Danh mục | Ảnh riêng; mẫu thông số theo danh mục; bộ lọc theo thông số; khoảng giá lọc nhanh. |
| 5 | Thương hiệu | Admin quản lý, người bán đề xuất, admin duyệt. Thay cách đoán hãng từ tên. |

## 2. Người bán

| # | Chủ đề | Chốt |
| --- | --- | --- |
| 6 | Thông số kỹ thuật | Theo mẫu danh mục, thêm được dòng riêng. Hàng cũ chuyển từ khúc "Thông số nổi bật" trong mô tả (sao lưu trước). |
| 7 | Trang shop | Tự dựng bằng khối, nhóm hàng riêng của shop, ghim sản phẩm nổi bật. |
| 8 | Cách bán | Tạm nghỉ bán; tự miễn phí ship; thao tác hàng loạt và xuất Excel; trả lời chat tự động. |
| 9 | Tự miễn phí ship | Người mua được giảm, **shop chịu**: trừ vào tiền shop nhận của đơn con khi ghi sổ, không lấy từ ví sẵn có, tối đa bằng tiền hàng nên không âm. Phí sàn tính như cũ. Mã miễn phí vận chuyển của sàn áp lên phần phí còn lại. Trả hàng: shop không được hoàn phần đã chịu. |

## 3. Người mua

| # | Chủ đề | Chốt |
| --- | --- | --- |
| 10 | Tài khoản | Ảnh đại diện; đổi email (xác minh cả email cũ và mới). |
| 11 | Đơn hàng | Lời nhắn cho từng shop; mua lại; tìm trong đơn; lưu voucher. |
| 12 | Kho voucher | **Phải lưu mới dùng được** (thay quyết định P3 số 9 "không có bước lưu"); gõ mã lúc thanh toán thì tự lưu. |
| 13 | Xem hàng | Không làm thêm: giỏ khi chưa đăng nhập, đã xem gần đây, so sánh, chia sẻ, hỏi đáp. |

## 4. Admin

| # | Chủ đề | Chốt |
| --- | --- | --- |
| 14 | Kiểm duyệt | Quản lý mọi sản phẩm và đánh giá, gỡ/khôi phục kèm lý do, không phải chờ báo cáo. |
| 15 | Danh sách lý do | Admin thêm bớt lý do hủy, trả hàng, báo cáo, từ chối. Lý do trả hàng vẫn thuộc nhóm lỗi hàng hoặc lỗi shop (P5). |
| 16 | Vận hành | Trang tổng quan cho admin và seller; admin đặt khung giờ, gỡ hàng Flash Sale; gửi thông báo cho nhóm người dùng. Không làm vai trò admin tự đặt. |

## 5. Thứ tự làm

| Đợt | Nội dung |
| --- | --- |
| 1 | Lỗi khi lên production (A1–A12, B4, B5) |
| 2 | Thông tin sàn, trang nội dung, trang chủ dạng khối |
| 3 | Danh mục, thông số, thương hiệu |
| 4 | Người bán (mục 7–9) |
| 5 | Người mua (mục 10–12) |
| 6 | Admin (mục 14–16) |

Đã cho phép: sửa `packages/nest-common`; thêm bảng và cột (trình danh sách bảng đầu mỗi đợt); tắt tài liệu API trên production (`SWAGGER_ENABLED=true` để mở); commit từng đợt ở nhánh riêng. **Đẩy `main` hỏi từng lần.** Chặn theo IP (A6) làm cùng Cloudflare.

Kiểm thử: mỗi đợt có test tự động riêng. **Sheet test cho người test viết một lần sau khi code xong cả 6 đợt** (chủ đồ án chốt 01/12/2026), gồm cả phần production (đợt 1) và banner (ADM-03).

## 6. Điểm Claude tự quyết khi code đợt 2 (chủ đồ án có thể đổi)

1. Bố cục mặc định của trang chủ tính theo danh mục: khu nổi bật là 2 danh mục cấp 1 đứng đầu (trước đây gắn cứng điện thoại và laptop). Muốn khác thì bấm Bắt đầu tùy chỉnh.
2. Các trang nội dung mặc định (7 trang) tạo một lần khi marketplace chạy lần đầu, nội dung theo các quyết định đã chốt; admin xóa thì không tự về.
3. Logo vẽ sẵn có chữ HK nên chỉ hiện khi sàn còn tên "HK Shop"; đổi tên mà chưa tải logo thì hiện chữ tên sàn.
4. Màu chủ đạo: web tự tính các sắc đậm nhạt; màu vàng của sao và màu xanh Free Ship giữ nguyên.
5. Nhãn "Mới ra mắt" ở sản phẩm tiêu điểm đổi thành "Mới đăng bán", vì sàn chỉ biết ngày đăng.
6. Vị trí banner `LAPTOP` thành ảnh mặc định cho khối Ô quảng cáo kèm sản phẩm khi khối chưa có ảnh riêng.
7. Test web chạy bằng bộ test có sẵn của Node (`pnpm --filter @san/web test`), không thêm thư viện.
