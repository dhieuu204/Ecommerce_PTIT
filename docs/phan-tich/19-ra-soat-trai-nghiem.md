# Rà soát trải nghiệm người dùng (02/12/2026)

Claude đóng vai người mua, người bán, admin, đi các trang chính trên bản chạy ở máy (máy tính 1440px, điện thoại 390px), đối chiếu với Shopee, Lazada, Tiki, Thế Giới Di Động, và rà code tìm chỗ viết cứng, chỗ hạn chế người dùng. Không có lỗi JavaScript, không trang nào tràn ngang. File này là danh sách sẽ sửa.

Trạng thái: chủ đồ án chốt 4 câu ngày 02/12/2026 (ghi ở từng mục). **Đã sửa ngày 03/12/2026** mọi mục cần sửa, xem bảng ở mục 6.

## 1. Người dùng dễ hiểu sai (sửa trước)

| Mã | Chỗ | Vấn đề | Cách sửa |
| --- | --- | --- | --- |
| UX-01 | Trang sản phẩm | Đang Flash Sale: giá lớn 26.580.000đ, ô phân loại đang chọn ghi 34.990.000đ. Không biết trả giá nào. Shopee chỉ có một giá theo phân loại đang chọn. | Ô phân loại có giá Flash thì ghi giá Flash (giá thường gạch ngang); giá lớn luôn khớp ô đang chọn. |
| UX-02 | Thanh danh mục trên điện thoại | Nút ☰ "Tất cả" luôn tô cam, cạnh danh mục đang xem cũng tô cam: trông như đang chọn hai mục. | Nút ☰ màu trung tính, chỉ cam khi bảng danh mục đang mở. |
| UX-03 | Nút Trợ lý nổi trên điện thoại | Che nút "Lưu" voucher ở trang chủ, nút "Yêu thích" ở trang sản phẩm. | Nút tròn nhỏ, đặt trên thanh mua hàng; ẩn khi cuộn xuống, hiện lại khi cuộn lên. |

## 2. Bố cục chưa bằng sàn lớn

| Mã | Chỗ | Vấn đề | Cách sửa |
| --- | --- | --- | --- |
| UX-04 | Danh mục, tìm kiếm, "Tất cả sản phẩm" của trang shop | Máy tính: 5–6 hàng bộ lọc trước khi thấy sản phẩm đầu tiên. Điện thoại: màn hình đầu toàn bộ lọc. | Máy tính: bộ lọc thành **cột trái**, sản phẩm hiện ngay bên phải (Shopee, Lazada, Tiki). Điện thoại: hàng sắp xếp + nút **"Lọc (n)"** mở bảng trượt, có "Đặt lại" và "Áp dụng". Đường dẫn lọc giữ nguyên. |
| UX-05 | Trang chủ trên điện thoại | Dài khoảng 9 màn hình; mã giảm giá xếp dọc từng thẻ to; 2 banner phụ nhỏ, chữ trong ảnh không đọc được. | Mã giảm giá cuộn ngang một hàng; ẩn 2 banner phụ trên điện thoại (chỉ banner trượt). |
| UX-06 | Danh mục, tìm kiếm | Hàng đầu danh mục Điện thoại có 5 thẻ "iPhone 17 Pro Max" của 5 shop. | **Chốt: giữ mỗi shop một thẻ** như Shopee; so giá vẫn ở trang sản phẩm. Không sửa. |
| UX-07 | Trang tìm kiếm | Dòng "Đã hiểu: Apple" khó hiểu; hàng chip danh mục rớt riêng "Phụ kiện" xuống dòng. | Đổi thành chip "Hãng: Apple ×" (bấm × để bỏ); chip danh mục cuộn ngang một hàng. |
| UX-08 | Mọi trang trừ sản phẩm, danh mục, tìm kiếm, shop, trang nội dung | Tiêu đề tab đều là "HK Shop - Sàn thương mại điện tử". | Mỗi trang có tiêu đề riêng: "Giỏ hàng \| HK Shop", "Đơn hàng \| Kênh người bán", "Tổng quan \| Quản trị"… |
| UX-09 | Header | Chuông ghi 49, số lớn trông rối. | Trên 99 ghi "99+"; số nhỏ giữ nguyên như Shopee. |
| UX-10 | Chân trang | "Quên mật khẩu" nằm trong cột "Hỗ trợ khách hàng" trông lạc chỗ. | Bỏ link này (đã có ở trang đăng nhập). |
| UX-11 | Trang đặt hàng | Có đủ thanh danh mục và chân trang. | **Chốt: giữ như hiện tại.** Không sửa. |
| UX-12 | Kênh người bán › Đơn hàng | Chỉ tìm được theo mã đơn. Shopee tìm cả tên người mua, tên sản phẩm, mã vận đơn. | Ô tìm nhận cả tên người mua, tên sản phẩm (không phân biệt dấu), mã vận đơn GHN. Chữ "Shop: Galaxy Hub" ở đầu trang thành link mở trang shop trên sàn. |

## 3. Còn viết cứng

| Mã | Chỗ | Vấn đề | Cách sửa |
| --- | --- | --- | --- |
| HC-01 | Trợ lý AI | Tên "Trợ lý HK" cố định; admin đổi tên sàn thì trợ lý vẫn tên cũ. | **Chốt: admin tự đặt** tên trợ lý ở Quản trị › Trợ lý AI, mặc định "Trợ lý HK". |
| HC-02 | Trợ lý AI | 7 câu hỏi gợi ý ("Điện thoại dưới 10 triệu chụp ảnh đẹp"…) viết trong code. | Admin sửa danh sách câu gợi ý ở Quản trị › Trợ lý AI; code giữ làm mặc định. |
| HC-03 | Quản trị › Banner | Chữ "dùng ảnh HK Shop có sẵn" sai khi đổi tên sàn. | Ghi "dùng ảnh có sẵn". |

Giữ nguyên, không tính là viết cứng:

- Giới hạn kỹ thuật và bảo mật: mật khẩu 8–72 ký tự, tối đa 20 sản phẩm ghim, 30 nhóm hàng, xuất tối đa 5.000 đơn, báo cáo tối đa 366 ngày.
- Đã chốt trong tài liệu 18: trả lời tự động chào lại sau 24 giờ, nhắc ngoài giờ sau 6 giờ.
- Logo VNPay, COD, GHN ở chân trang: là đối tác thật đang nối.

## 4. Hạn chế người dùng

| Mã | Hạn chế | Đề xuất |
| --- | --- | --- |
| LIM-01 | Người bán tìm đơn chỉ theo mã (xem UX-12). | Sửa theo UX-12. |
| LIM-02 | Phải đăng nhập mới thêm giỏ. | Giữ: Shopee cũng vậy, và đã chốt không làm (tài liệu 18 mục 13). |
| LIM-03 | Người dùng không tự xóa được tài khoản. Shopee, Lazada có; Nghị định 13/2023 về bảo vệ dữ liệu cá nhân cho người dùng quyền yêu cầu xóa dữ liệu. | **Chốt: để vào "Hướng mở rộng"** của báo cáo (chạm cả 4 service, rủi ro gần ngày bảo vệ). Không sửa. |
| LIM-04 | Không có chỗ liên hệ sàn ngoài chân trang, mà chân trang hiện chưa có liên hệ nào. | Không sửa code: chủ đồ án nhập hotline, email ở Quản trị › Thông tin sàn (cả bản máy và bản công khai). |

## 5. Ghi nhận, không sửa

- Điểm mạnh nên nhấn khi bảo vệ: so giá giữa các shop ở trang sản phẩm, trợ lý AI, bộ lọc theo thông số, nhãn Chính hãng, trang tổng quan cho admin và người bán.
- Trang đặt hàng tính đúng tiền (tiền hàng − voucher shop − voucher sàn + phí ship − giảm ship), chi tiết đơn có mốc giao hàng rõ, Kênh người bán và Quản trị dùng được trên điện thoại.
- Chưa đi: chat hai chiều, trả hàng, rút tiền, đăng sản phẩm trọn vòng (đã có trong sheet test 6 đợt).

## 6. Kết quả sửa (03/12/2026)

| Mã | Kết quả |
| --- | --- |
| UX-01 | Ô phân loại hiện giá Flash (giá thường gạch ngang) khi phân loại đó đang Flash Sale, khớp giá lớn. |
| UX-02 | Nút ☰ trên điện thoại màu trung tính, chỉ cam khi bảng danh mục mở. |
| UX-03 | Điện thoại: cuộn xuống thì nút Trợ lý lùi ra mép, cuộn lên thì hiện lại. |
| UX-04 | Danh mục, tìm kiếm: cột "Bộ lọc" bên trái (dính khi cuộn, có "Xóa tất cả"), thanh "Sắp xếp theo" trên đầu danh sách. Trang shop: bộ lọc nằm ngang vì đã có cột danh mục. Điện thoại, máy tính bảng: nút "Lọc (n)" mở bảng trượt, có "Đặt lại" và "Xem n sản phẩm". |
| UX-05 | Mã giảm giá cuộn ngang một hàng trên điện thoại; ẩn 2 banner phụ trên điện thoại. |
| UX-07 | Bỏ dòng "Đã hiểu"; chip danh mục ở trang tìm kiếm cuộn ngang một hàng. |
| UX-08 | Mọi trang có tiêu đề tab riêng (đặt chung ở đầu trang Kênh người bán, Quản trị, đăng nhập; từng trang ở khu Tài khoản và mua hàng). |
| UX-09 | Không cần sửa: số trên chuông đã ghi "99+" khi quá 99. |
| UX-10 | Chân trang mặc định thay "Quên mật khẩu" bằng "Kho voucher". Sàn đã lưu chân trang riêng thì admin tự sửa ở Thông tin sàn. |
| UX-12 | Người bán tìm đơn theo mã đơn, mã vận đơn GHN, tên người mua, người nhận, sản phẩm (có test). "Shop: …" ở đầu Kênh người bán mở trang shop trên sàn. |
| HC-01, HC-02 | Quản trị › Trợ lý AI có ô "Tên trợ lý" và 2 danh sách câu gợi ý, lưu trong site_contents (khóa `assistant`, không thêm bảng); khung trợ lý, trang tìm kiếm và lời dặn cho mô hình dùng theo (có test). |
| HC-03 | Đổi chữ ở trang Banner thành "dùng ảnh có sẵn". |

Kiểm tra: marketplace 622 test, web 23 test, lint, typecheck, build đều qua; xem lại bằng trình duyệt ở 1440px và 390px, không có lỗi JavaScript, không tràn ngang.
