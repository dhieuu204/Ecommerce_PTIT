# Quyết định Flash Sale và voucher Free Ship, chủ đồ án duyệt 26/11/2026

File này gồm những gì chốt cho hai tính năng khuyến mãi làm thêm sau P7. Các vòng trước nằm ở `02` đến `15`. Kế hoạch ban đầu xếp Flash Sale vào mục "Giữ trong lộ trình phát triển tiếp" (`docs/ke-hoach` mục 11); ngày 26/11/2026 chủ đồ án quyết định làm thật để thay phần giao diện mô phỏng trên trang chủ. API ở `docs/api/README.md`, bảng ở `docs/erd/README.md`.

| Mã | Chức năng | Ai dùng | Service | Tiêu chí hoàn thành |
| --- | --- | --- | --- | --- |
| FLS-01 | Shop đăng ký sản phẩm vào Flash Sale | Seller | M | Chọn khung giờ sắp tới, từng phân loại có giá Flash và số suất; hệ thống tự kiểm luật; sửa/hủy được trước giờ bắt đầu. |
| FLS-02 | Mua hàng giá Flash Sale | Buyer | M | Giỏ, đặt hàng tính đúng giá Flash trong khung; không bán quá số suất khi nhiều người đặt cùng lúc; mỗi người không mua quá giới hạn; hủy đơn trả lại suất. |
| FLS-03 | Khu Flash Sale ở trang chủ, trang sản phẩm, thẻ sản phẩm | Guest/Buyer | M, web | Đồng hồ đếm theo khung thật; giá, số suất đã bán lấy từ dữ liệu; khung sắp tới hiện trước sản phẩm sẽ mở bán. |
| VCH-04 | Voucher miễn phí vận chuyển của sàn | Admin `FINANCE`, Buyer | M, P | Admin tạo mã; người mua dùng thêm được 1 mã này ngoài 1 voucher sàn giảm giá; sàn chịu, không trừ tiền seller; hoàn tiền, đối soát COD, báo cáo tính đúng phần giảm. |

## 1. Quyết định của chủ đồ án (26/11/2026)

| # | Chủ đề | Quyết định |
| --- | --- | --- |
| 1 | Khung giờ Flash Sale | **Giờ cố định mỗi ngày**: 0h, 9h, 12h, 15h, 18h, 21h giờ Việt Nam (cấu hình). Mỗi khung kéo tới giờ bắt đầu của khung sau (khung 21h tới 0h hôm sau). Không có màn hình admin tạo khung. |
| 2 | Duyệt đăng ký | **Tự nhận nếu đạt luật**, không chờ admin duyệt. Sản phẩm vi phạm thì admin gỡ bằng chức năng kiểm duyệt có sẵn (sản phẩm bị gỡ thì không còn bán giá Flash). |
| 3 | Mua vượt suất | **Cả dòng về giá thường**: giá Flash chỉ áp khi toàn bộ số lượng của dòng nằm trong số suất còn lại và giới hạn mỗi người; vượt thì cả dòng tính giá thường, giỏ hàng ghi rõ lý do. |
| 4 | Voucher Free Ship | **1 mã cho cả đơn, sàn chịu**: admin `FINANCE` tạo voucher sàn loại "Miễn phí vận chuyển" (giảm phí ship tối đa X đồng, đơn tối thiểu Y). Mỗi đơn tổng dùng thêm được 1 mã này ngoài 1 voucher sàn giảm giá. Không trừ tiền seller. |

## 2. Flash Sale: luật nghiệp vụ

1. **Khung giờ.** Danh sách giờ bắt đầu nằm ở cấu hình `FLASH_SALE_HOURS` (mặc định `0,9,12,15,18,21`). Một khung được nhận diện bằng thời điểm bắt đầu (lưu UTC). Shop đăng ký được cho các khung bắt đầu trong `FLASH_SALE_DAYS_AHEAD` ngày tới (mặc định 3).
2. **Đăng ký** theo từng phân loại (biến thể) của sản phẩm đang bán, của shop đang hoạt động:
   - Giá Flash thấp hơn giá đang bán của phân loại ít nhất `flash_sale_min_discount_percent` % (bảng `settings`, mặc định 10%), làm tròn tới đồng.
   - Số suất từ 1 tới số còn bán được của phân loại lúc đăng ký (tồn trừ đang giữ). Số suất chỉ là trần bán giá Flash, không giữ riêng tồn kho: lúc đặt hàng vẫn kiểm tồn như bình thường.
   - Mỗi phân loại chỉ có một dòng trong một khung. Sửa giá, số suất, hoặc bỏ đăng ký chỉ được **trước giờ bắt đầu khung**; khung đã bắt đầu thì khóa.
3. **Giá Flash có hiệu lực** khi: đang trong khung, dòng đăng ký còn suất, sản phẩm và shop còn đang bán. Giá gốc gạch ngang hiện giá bán thường của phân loại.
4. **Giới hạn mỗi người** `flash_sale_per_user_limit` (bảng `settings`, mặc định 2) món cho một dòng đăng ký, tính cả các đơn trước chưa bị hủy.
5. **Mua vượt** (quyết định 3): dòng giỏ có số lượng lớn hơn suất còn lại hoặc vượt giới hạn mỗi người thì cả dòng tính giá thường, giỏ và trang đặt hàng ghi "Giá Flash Sale chỉ áp khi mua tối đa N sản phẩm".
6. **Đặt hàng.** Giá chụp vào dòng đơn như mọi giá khác (giá Flash là giá shop tự giảm nên **shop chịu**, phí sàn và hoa hồng CTV tính trên giá Flash). Trong cùng giao dịch đặt hàng, số suất đã bán tăng bằng một câu lệnh có điều kiện "còn đủ suất và khung còn chạy"; không đủ thì báo `CHECKOUT_CHANGED` để người mua xem lại (giống hết tồn). Khung kết thúc giữa lúc xem trước và lúc đặt thì giá đổi và người mua xem lại.
7. **Hủy đơn con** (người mua, shop, hết hạn thanh toán, admin) **trả lại suất** của các dòng giá Flash, giống trả tồn kho. Giao thất bại, trả hàng không trả lại suất (khung đã qua).
8. Voucher shop, voucher sàn vẫn áp lên tiền hàng đã tính giá Flash như bình thường.

## 3. Voucher Free Ship: luật nghiệp vụ

1. Loại giảm giá mới `SHIPPING` cho **voucher sàn** (`shop_id` trống). Seller không tạo được loại này. `value` là mức giảm phí ship tối đa (đồng), `min_order` tính trên tổng tiền hàng sau voucher shop (giống voucher sàn giảm giá). Các trường còn lại (hiệu lực, số lượt, mỗi người mấy lần) như voucher hiện có.
2. Mỗi đơn tổng: tối đa 1 voucher shop mỗi đơn con, 1 voucher sàn giảm giá, **và 1 mã Free Ship**. Không chọn thì hệ thống tự chọn mã giảm nhiều nhất (như voucher sàn).
3. **Mức giảm** = min(`value`, tổng phí ship của đơn). **Chia** cho các đơn con theo tỉ lệ phí ship từng đơn con, làm tròn xuống tới đồng, phần dư vào đơn con có phí lớn nhất (cùng cách chia voucher sàn). Không đơn con nào được giảm quá phí ship của chính nó.
4. **Sàn chịu**: tiền seller nhận không đổi; báo cáo tài chính có thêm dòng "Trợ giá phí vận chuyển".
5. **Hủy**: lượt dùng mã Free Ship trả lại khi **cả đơn tổng** bị hủy (giống voucher sàn); hết hạn thì không trả.
6. **Hoàn tiền**: hủy sau khi trả trước hoàn đúng số người mua đã trả (đã trừ phần giảm phí ship). Giao thất bại hoàn tiền hàng sau voucher, không hoàn phí ship chiều đi mà người mua đã thực trả. Đối soát COD lấy phí ship người mua thực trả (phí ship trừ phần giảm).

## 4. Bảng dữ liệu

Thêm **1 bảng** ở marketplace và vài cột; không thêm bảng ở service khác.

| Bảng/cột | Service | Nội dung |
| --- | --- | --- |
| `flash_sale_items` (mới) | M | id, shop_id, product_id, variant_id, start_at, end_at (khung), flash_price, quantity (số suất), sold (đã bán giá Flash), created_at, updated_at. Không trùng (variant_id, start_at). |
| `order_items.flash_sale_item_id` | M | Dòng đơn mua giá Flash (trống nếu giá thường), để kiểm giới hạn mỗi người và trả suất khi hủy. |
| `discount_type` thêm `SHIPPING` | M | Loại voucher miễn phí vận chuyển. |
| `orders.shipping_voucher_id`, `shipping_voucher_code`, `shipping_discount` | M | Mã Free Ship đã dùng và tổng phần giảm phí ship. |
| `shop_orders.shipping_discount` | M | Phần giảm phí ship chia cho đơn con; `total` = tiền hàng − voucher shop − voucher sàn + phí ship − giảm phí ship. |
| `seller_earnings.shipping_discount` | P | Chép từ sự kiện `order.placed`, cho báo cáo trợ giá; không ảnh hưởng tiền seller. |

## 5. API và sự kiện

| API | Ai gọi | Nội dung |
| --- | --- | --- |
| GET `/flash-sales/slots` | Mọi người | Khung đang chạy và các khung sắp tới (trong số ngày đăng ký được), kèm số sản phẩm mỗi khung. |
| GET `/flash-sales?startAt=` | Mọi người | Sản phẩm của một khung (mặc định khung đang chạy): thẻ sản phẩm kèm giá Flash thấp nhất, số suất, đã bán. |
| GET `/shops/me/flash-sales?startAt=` | Chủ shop | Các dòng đăng ký của shop trong khung. |
| PUT `/shops/me/flash-sales` | Chủ shop | Đăng ký hoặc sửa một sản phẩm trong một khung: `{ startAt, productId, variants: [{ variantId, flashPrice, quantity }] }`; phân loại không gửi lên thì bỏ đăng ký. Khung đã bắt đầu → 409 `FLASH_SALE_STARTED`. |
| DELETE `/shops/me/flash-sales/{productId}?startAt=` | Chủ shop | Bỏ cả sản phẩm khỏi khung (trước giờ bắt đầu). |
| GET `/products/{id}` | Mọi người | Thêm `flashSale`: khung đang chạy hoặc sắp tới gần nhất của sản phẩm, giá Flash từng phân loại, suất còn lại. |
| GET `/products`, giỏ hàng, `/checkout/preview` | | Thẻ sản phẩm thêm `flashPrice` khi đang chạy; dòng giỏ và dòng đặt hàng thêm thông tin giá Flash (đang áp hay lý do không áp). |
| `/checkout/preview` | Buyer | Thêm `shippingVoucherCode` (bỏ trống = tự chọn, `null` = không dùng); kết quả thêm `shippingVoucher`, `shippingVouchers`, `shippingDiscount` (cả đơn và từng đơn con). |

Sự kiện `order.placed`: mỗi đơn con thêm `shippingDiscount` (mặc định 0 để bản cũ vẫn đọc được).

## 6. Màn hình

- **Trang chủ:** khối Flash Sale lấy khung và sản phẩm thật; chữ "Flash Sale" tự dựng (bỏ ảnh mượn). Vé Free Ship trong dải mã giảm giá là mã thật.
- **Trang sản phẩm:** dải Flash Sale (giá Flash, đồng hồ, "Còn N suất") khi đang chạy; "Flash Sale lúc HH:MM" khi sắp tới.
- **Giỏ hàng, đặt hàng:** giá Flash có nhãn, lý do khi không áp; mục "Mã miễn phí vận chuyển", dòng "Giảm phí vận chuyển" trong tổng tiền.
- **Kênh người bán › Marketing › Flash Sale:** chọn khung, thêm sản phẩm, nhập giá Flash và số suất từng phân loại, xem đã bán.
- **Quản trị › Voucher sàn:** thêm loại "Miễn phí vận chuyển".

## 7. Điểm Claude tự chọn (chủ đồ án có thể đổi)

1. Mặc định: giảm tối thiểu 10%, mỗi người tối đa 2 món mỗi dòng đăng ký, đăng ký trước tối đa 3 ngày.
2. Thẻ sản phẩm ở trang tìm kiếm, danh mục hiện giá Flash khi đang chạy, nhưng lọc và sắp xếp theo giá vẫn dùng giá thường (giá Flash chỉ kéo dài vài giờ).
3. Dữ liệu demo: `pnpm seed:demo` đăng ký sẵn sản phẩm của vài shop vào các khung từ lúc chạy seed tới hết ngày hôm sau, và tạo 2 mã Free Ship.
