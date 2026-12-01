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

## 7. Điểm Claude tự quyết khi code đợt 3 (chủ đồ án có thể đổi)

1. Chuyển dữ liệu cũ chạy **một lần** khi marketplace-service bản mới khởi động, trong một giao dịch: tạo 12 thương hiệu mặc định, đặt mẫu cho danh mục mẫu, chép khúc "Thông số nổi bật" sang cột `specs`, gắn thương hiệu theo tên. Chỉ điền chỗ trống; mô tả và ngày sửa của sản phẩm giữ nguyên. Thử trên bản sao dữ liệu dev (204 sản phẩm, trong đó 7 sản phẩm không phải đồ điện tử còn sót): 195 sản phẩm có thông số, 197 có thương hiệu, 0,5 giây.
2. Danh mục con chưa đặt mẫu hay mức giá thì theo danh mục cha; đặt riêng thì không gộp với cha.
3. Đổi tên một ô trong mẫu thì hàng cũ hiện tên mới ngay; bỏ ô khỏi mẫu thì thông số thành dòng riêng, không mất. Đổi danh sách giá trị không sửa hàng đã đăng, shop chỉ phải chọn lại khi sửa sản phẩm.
4. Mẫu mặc định chỉ cho lọc theo các ô có giá trị viết thống nhất trong dữ liệu (RAM, dung lượng, độ phân giải, tần số quét, CPU laptop, hệ điều hành đồng hồ, ổ cứng PC); kích thước màn hình viết nhiều kiểu nên chưa bật. Admin bật thêm được.
5. Trang danh mục cấp 1 chưa có mẫu riêng (Màn hình & PC) chỉ lọc theo hãng; vào danh mục con mới có lọc thông số.
6. Thương hiệu shop đề xuất dùng được ngay cho hàng của shop nhưng chưa hiện ra người mua cho tới khi duyệt. Từ chối thì gỡ khỏi sản phẩm; hàng vẫn bán.
7. Ẩn thương hiệu: hàng vẫn bán, sản phẩm đang gắn vẫn sửa được mà không phải đổi hãng.
8. Từ khóa tìm kiếm khớp cả tên thương hiệu của sản phẩm (tìm "sony" ra máy PlayStation không có chữ Sony trong tên).
9. Tên danh mục ở ô "Mua theo danh mục" hiện đủ tối đa 2 dòng, bỏ tên ngắn viết cứng "Đồng hồ".
10. Thương hiệu và thông số thuộc bộ quyền `MODERATION` như danh mục.

## 8. Điểm Claude tự quyết khi code đợt 4 (chủ đồ án có thể đổi)

1. Tạm nghỉ: hàng vẫn hiện và tìm được, chỉ không đặt được; đơn đã đặt vẫn phải giao. Tới ngày mở lại thì tự bán, không cần tắt tay.
2. Miễn phí ship: mức tối thiểu tính trên tiền hàng **sau voucher shop**; shop đặt được mức chịu tối đa mỗi đơn. Đơn rất nhỏ mà tiền còn lại sau phí sàn và hoa hồng không đủ trừ thì phần lẻ sàn chịu, tính vào trợ giá phí ship trong báo cáo. Trả hết cả đơn thì tiền shop về 0, không âm.
3. Giao thất bại, hủy đơn: shop không mất khoản này vì chưa ghi tiền; người mua được hoàn đúng tiền hàng.
4. Trả hàng làm tiền shop về 0 nhưng CTV còn hoa hồng của món không trả: đơn con vẫn chờ hoàn tất để chuyển hoa hồng cho CTV (trước đây sẽ đóng luôn).
5. Trang shop dùng 5 loại khối: mã giảm giá, danh mục, hàng sản phẩm (theo danh mục, hàng ghim, nhóm, tự chọn), ảnh, đoạn chữ. Ảnh chỉ dẫn tới trang trong sàn.
6. Ghim tối đa 20 sản phẩm; mỗi shop 30 nhóm, mỗi nhóm 200 sản phẩm.
7. Tăng giảm giá hàng loạt làm tròn tới nghìn đồng; giá gốc không còn lớn hơn giá bán thì bỏ. Giá Flash Sale đã đăng ký giữ nguyên, giá bán xuống thấp hơn thì Flash không áp.
8. File Excel tự viết (không thêm thư viện), đã đọc lại bằng exceljs để kiểm. Không ghi số điện thoại người nhận vào file.
9. Chat tự động: thứ tự ưu tiên câu hỏi thường gặp, rồi tạm nghỉ/ngoài giờ, rồi lời chào; chào lại sau 24 giờ, nhắc ngoài giờ lại sau 6 giờ. Nhãn tự động lưu trong cột `card` có sẵn, không thêm cột.
10. Nhãn "Chính hãng" trên ảnh trang sản phẩm trước đây hiện cho **mọi** sản phẩm, nay chỉ hiện khi shop có nhãn của sàn (SHP-05).

## 9. Điểm Claude tự quyết khi code đợt 5 (chủ đồ án có thể đổi)

1. Ảnh đại diện tải qua marketplace (nơi có kho ảnh), user-service chỉ nhận ảnh nằm trong thư mục `avatars/<mã người dùng>/` của kho ảnh sàn. Cỡ tối đa dùng chung mức của logo shop.
2. Ảnh trong đánh giá và chat lấy từ bản sao `buyer_profiles` (chủ đồ án duyệt bảng này thay cho 2 cột ảnh). Đánh giá giữ tên che bớt như lúc viết, chỉ ảnh là ảnh hiện tại; chat hiện cả tên và ảnh hiện tại. Người chưa từng đổi tên/ảnh thì hiện như cũ (chữ cái đầu).
3. Đổi email: tài khoản có mật khẩu phải nhập lại mật khẩu; tài khoản chỉ đăng nhập bằng Google thì không. Sai một mã chỉ báo ô đó, mã đúng vẫn dùng lại được; mỗi mã sai tối đa 5 lần như mã xác minh. Đổi xong thì thiết bị khác bị đăng xuất, email cũ nhận thư báo (che bớt email mới). Liên kết Google giữ nguyên.
4. Kho voucher: lưu được voucher đang chạy hoặc sắp diễn ra; hết hạn, hết lượt thì không lưu. Gõ mã ở checkout chỉ lưu mã có thật và còn hạn. Shop xóa voucher chưa bắt đầu thì voucher biến khỏi kho. Không giới hạn số voucher trong kho.
5. Ở checkout, mã chưa lưu mà đủ điều kiện có nút "Lưu và dùng" (áp ngay, máy chủ tự lưu); chưa đủ điều kiện thì chỉ có nút "Lưu" để dùng sau. Nút "Lưu" ở trang chủ, trang shop, trang sản phẩm, giỏ trước đây chỉ sao chép mã, nay lưu thật vào kho; chưa đăng nhập thì sang trang đăng nhập.
6. Mua lại: hiện ở đơn con đã xong việc (hoàn tất, đã hủy, đã hoàn hàng, giao thất bại, sự cố đã xử lý). Giỏ có sẵn món đó thì giữ số lớn hơn, không cộng dồn. Giỏ chỉ chọn sẵn các món vừa thêm để sang thanh toán ngay.
7. Lời nhắn cho shop gửi lúc bấm đặt hàng (không lưu ở bản xem trước); đặt lại cùng phiên không đổi lời nhắn đã lưu.
8. Tìm đơn: mã đơn tìm theo phần đầu, tên shop và tên sản phẩm tìm theo chữ có trong tên, không phân biệt dấu; kết hợp được với tab trạng thái.
9. Dữ liệu demo: chạy `seed:demo` thì kết thúc 10 mã cũ (giữ lại để đơn cũ vẫn xem được mã đã dùng) và tạo bộ mã mới: 5 voucher shop (TX300K, GH8, SV150K, PK20, MC250K), 4 voucher sàn đang chạy (HK80K, HK6, HKSHIP25, HKSHIP40), 1 voucher sàn sắp diễn ra (HKCUOITUAN, mở sau 2 ngày). Người mua demo có sẵn HK80K, HKSHIP25, TX300K, GH8 trong kho.
10. Mã chức năng mới: ACC-06 (ảnh đại diện), ACC-07 (đổi email), VCH-05 (kho voucher), ORD-06 (mua lại), ORD-07 (lời nhắn), ORD-08 (tìm đơn).

## 10. Đợt 6: chủ đồ án chốt thêm và điểm Claude tự quyết (chủ đồ án có thể đổi)

Chủ đồ án chốt 01/12/2026: duyệt thay đổi database (1 bảng mới `announcements`, còn lại là cột); đổi khung giờ Flash Sale thì cảnh báo rồi cho đổi; thông báo gửi nhóm chỉ trong app; cả 4 nhóm nhận (tất cả, người đã từng mua, người bán, cộng tác viên).

1. Gỡ sản phẩm và đánh giá đi qua approval-service như luật kiến trúc số 2: approval lưu quyết định, marketplace nhận sự kiện rồi áp. Admin là chủ shop, hoặc là người viết đánh giá, thì không tự xử lý.
2. Gỡ sản phẩm trực tiếp thì báo cáo đang chờ về sản phẩm đó coi như đã xử lý, cùng lý do.
3. Đánh giá bị gỡ: không hiện công khai và ở Kênh người bán, không tính sao; người viết vẫn thấy kèm lý do, không sửa được. Khôi phục thì cộng lại sao.
4. Danh sách lý do có 16 nhóm (hủy, trả hàng, báo cáo, từ chối, gỡ). Lý do khôi phục, ghi chú đối soát, điều chỉnh kho vẫn là gợi ý trong code vì không thuộc phạm vi đã chốt. Hộp chọn luôn có "Khác" để tự ghi.
5. Phiếu trả hàng và báo cáo lưu luôn chữ của lý do lúc gửi. Lý do đơn hủy vốn đã lưu bằng chữ.
6. Khung giờ Flash Sale mới áp từ ngày admin chọn, sớm nhất ngày mai, nên khung đang chạy không bao giờ bị bỏ. Mỗi lúc chỉ có một lần đổi đang chờ, đặt lần mới thì thay lần cũ. Số ngày shop đăng ký trước vẫn là cấu hình `FLASH_SALE_DAYS_AHEAD`.
7. Gỡ hàng Flash Sale theo cả sản phẩm trong một khung; đơn đã đặt giữ giá Flash; trả lại được khi khung chưa kết thúc.
8. Người nhận thông báo nhóm chốt lúc gửi; người đăng ký sau không nhận tin cũ. Thu hồi thì xóa cả ở người đã đọc. Gửi cả nhóm trong một giao dịch: lỗi thì không ai nhận.
9. Trang tổng quan thành trang đầu của Quản trị và Kênh người bán (trước đây nhảy thẳng vào trang đầu tiên của menu). Đơn tính theo ngày đặt, giờ Việt Nam, cùng cách tính với báo cáo vận hành.
10. Mã chức năng mới: MOD-02, MOD-03, ADM-07, FLS-04, FLS-05, MSG-03, RPT-03.
