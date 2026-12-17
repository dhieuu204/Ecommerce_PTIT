# Quyết định: bộ tìm kiếm riêng (SRC-02)

Chủ đồ án chốt **mức Đầy đủ** ngày 21/11/2026. Trước đó, thử 21 kiểu gõ thực tế thì 14 kiểu ra 0 sản phẩm (sai chính tả, viết liền, viết tắt, tìm theo dung lượng, màu) và ốp lưng đứng trên điện thoại.

## 1. Phạm vi

| Có làm | Không làm |
| --- | --- |
| Chuẩn hóa từ khóa, từ đồng nghĩa, viết tắt | Học từ hành vi (ghi lượt tìm, lượt bấm) |
| Sửa lỗi chính tả, cho phép tìm đúng chữ đã gõ | Elasticsearch hay công cụ tìm kiếm riêng |
| Nhận ý định: hãng (bảng thương hiệu CAT-05 từ 01/12/2026), dung lượng, màu, giá, mới/cũ | Hiểu câu tự nhiên bằng AI |
| Phân biệt máy và phụ kiện | Thêm bảng dữ liệu mới |
| Chấm điểm nhiều yếu tố | |
| Bộ lọc có số đếm: hãng, nơi bán, tình trạng, còn hàng, shop chính hãng | |
| Nới điều kiện khi không có kết quả | |
| Gợi ý khi gõ: sản phẩm, shop, danh mục, tìm gần đây | |

## 2. Các bước xử lý

1. **Chuẩn hóa:** chữ thường, bỏ dấu, tách từ viết liền (`iphone17` → `iphone 17`, `s25ultra` → `s25 ultra`).
2. **Hiểu ý:** tách giá, dung lượng, màu, mới/cũ ra khỏi từ khóa; đổi từ đồng nghĩa (`ss` → Samsung, `pm` → Pro Max); bỏ từ thừa (`mua`, `giá rẻ`).
3. **Tìm:** PostgreSQL full-text trên tên sản phẩm và tên danh mục.
4. **Sửa lỗi:** chỉ khi không có kết quả, thay từ không có trong dữ liệu bằng từ gần nhất: trước hết từ chỉ khác ở chỗ đảo 2 ký tự liền nhau (`iphnoe` → `iphone`, thêm 05/12/2026 vì `pg_trgm` chấm kiểu gõ này chỉ khoảng 0,27), không có thì từ giống nhất theo `pg_trgm` (độ giống từ 0,4, độ dài lệch tối đa 2 ký tự).
5. **Nới điều kiện:** vẫn không có thì bỏ dung lượng, màu, giá hoặc chỉ cần khớp một phần từ khóa, và báo rõ cho khách.
6. **Chấm điểm, lọc, phân trang.**

## 3. Công thức chấm điểm (thang 100)

| Yếu tố | Điểm | Cách tính |
| --- | --- | --- |
| Khớp từ khóa | 50 | Từ khóa phủ được bao nhiêu phần tên sản phẩm: `iphone 17` khớp "iPhone 17" cao hơn "iPhone 17 Pro Max" |
| Đúng loại hàng | 20 | Không tìm phụ kiện thì phụ kiện 0 điểm; hàng cũ 15 điểm nếu khách không hỏi hàng cũ |
| Còn hàng | 10 | Còn hàng 10, hết hàng 0 |
| Lượt bán | 10 | Theo thang log so với sản phẩm bán chạy nhất trong kết quả |
| Sao sản phẩm | 5 | Sao / 5; chưa có đánh giá tính 3 sao |
| Uy tín shop | 5 | Shop có nhãn "Chính hãng" (SHP-05) đủ 5 điểm; shop khác: sao shop / 5, chưa có đánh giá tính 3 sao |

Câu tìm chung chung (không tin nào khớp trọn tên một mẫu, độ khớp dưới 0,9, ví dụ "tai nghe", "laptop"): sau khi chấm điểm, mỗi mẫu máy lấy tin điểm cao nhất lên trước, các tin cùng mẫu của gian hàng khác xếp sau (thêm 17/12/2026). Lý do: một mẫu bán chạy được nhiều gian hàng cùng bán từng chiếm cả 6 vị trí đầu của "tai nghe", đẩy AirPods 4 xuống thứ 7. Câu tìm đúng một mẫu ("iphone 17 pro max") giữ nguyên để các tin của mẫu đó đứng đầu; hàng sai loại vẫn ở cuối.

## 4. Quyết định kỹ thuật

- **Không thêm bảng, chỉ 1 migration** bật `pg_trgm` (tiện ích có sẵn của PostgreSQL). Dung lượng và màu đọc từ bảng phân loại đang có.
- Từ điển đồng nghĩa nằm trong code (`services/marketplace-service/src/catalog/search/dictionary.ts`). Hàng mới có cách gọi lạ thì bổ sung ở đây.
- Giữ nguyên `GET /products`, chỉ thêm tham số lọc và trường `search`. Trang danh mục, trang shop không có từ khóa chạy như cũ.
- Mỗi lượt tìm chấm tối đa 1.000 sản phẩm khớp nhất. Mức này đủ cho quy mô đồ án; sàn lớn hơn cần chấm điểm ngay trong SQL.
- Tên shop không tính vào kết quả sản phẩm; shop khớp từ khóa hiện ở "Shop liên quan" và ô gợi ý.
- Lịch sử tìm gần đây chỉ lưu trên trình duyệt của người dùng, không gửi về máy chủ.

## 5. Giới hạn

Bộ tìm kiếm hiểu theo luật, không hiểu nghĩa: câu như "điện thoại chụp ảnh đẹp cho mẹ" chưa xử lý được. Sửa lỗi chính tả chỉ áp dụng cho từ từ 4 ký tự trở lên.
