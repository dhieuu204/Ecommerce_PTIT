# Bảng dữ liệu (ERD)

Cách làm đã chốt: **khung cả dự án + chi tiết theo phase**. File này là khung của cả 4 service (P1–P6): tên bảng, phase làm bảng đó, các cột chính và quan hệ. Tổng cộng 75 bảng (đếm ngày 10/12/2026, sau đợt dọn database), trong đó 12 bảng kỹ thuật (3 bảng giống nhau ở mỗi service) và 3 bảng cấu hình `settings`. Chi tiết đủ cột chỉ viết cho phase sắp code:

| Phase | Chi tiết đủ cột ở đâu |
| --- | --- |
| P1 | `services/*/prisma/schema.prisma` và migration đầu tiên `prisma/migrations/*_p1_init` của mỗi service |
| P2 | `schema.prisma` + migration `*_p2_catalog_cart_voucher` (marketplace), `*_p2_violations` (approval) |
| P3 | Cột ghi ở các bảng P3 dưới đây; `schema.prisma` + migration `*_p3_orders` (marketplace), `*_p3_payments` (payment), `*_p3_order_checks` (approval) |
| P4 | Cột ghi ở các bảng P4 dưới đây; migration `*_p4_shipping` (marketplace), `*_p4_wallet_reconciliation` (payment) |
| P5 | Cột ghi ở các bảng P5 dưới đây; migration `*_p5_returns` (marketplace), `*_p5_returns_withdrawals` (payment), `*_p5_disputes_withdrawals` (approval) |
| P6 | Cột ghi ở các bảng P6 dưới đây; migration `*_p6_engagement_chat` (marketplace), `*_p6_reports` (approval) |

Sơ đồ (mở file `.excalidraw` trên excalidraw.com để sửa, `.png` để xem): `docs/so-do/09-erd-u-user-service`, `10-erd-m-marketplace-service`, `11-erd-p-payment-service`, `12-erd-a-approval-service`.

## Quy ước

- Mỗi service chỉ có bảng trong database của mình. Cột ghi `↗U`, `↗M`, `↗P`, `↗A` là **mã của service khác**: chỉ lưu mã (và bản chụp thông tin cần hiển thị), không có khóa ngoại, không join chéo database.
- Cột ghi `→ bảng` là khóa ngoại trong cùng database.
- Khóa chính UUID. Tiền là số nguyên đồng. Thời gian `timestamptz` lưu UTC.
- Tên bảng và cột `snake_case` (Prisma dùng `@@map`, `@map`), model Prisma `PascalCase`.
- Dữ liệu đơn hàng, tiền, đánh giá giữ **bản chụp** (giá, tên sản phẩm, địa chỉ, phí) tại thời điểm tạo; sửa sản phẩm hay địa chỉ sau đó không làm đổi đơn cũ.
- Không xóa cứng dữ liệu nghiệp vụ: sản phẩm thì ẩn, tiền thì ghi bút toán điều chỉnh.
- Ràng buộc Prisma chưa khai được (ví dụ "mỗi người một địa chỉ mặc định") viết tay thêm vào cuối file migration, kèm chú thích.
- Mỗi service có 3 bảng kỹ thuật giống nhau: `audit_logs` (nhật ký admin), `outbox_events` (sự kiện chờ gửi), `inbox_events` (sự kiện đã nhận).
- Giữ ít bảng: bảng con nhỏ gộp thành cột (ví dụ ảnh đánh giá là một cột danh sách ảnh), chỉ tách bảng khi cần nhiều dòng có thông tin riêng.
- Không lưu giá trị tính được từ bảng khác trong cùng database (ví dụ tổng tiền các đơn con, số dòng đối soát). Chỉ giữ khi có lý do và ghi lý do trong chú thích: bản chụp lúc phát sinh, bản sao dữ liệu của service khác, số tiền dùng để kiểm soát hoàn tiền/hoa hồng, số đếm lưu sẵn để sắp xếp và lọc nhanh.
- Đối tượng con có cấu trúc cố định (tài khoản ngân hàng, số dư ví) lưu thành nhiều cột, không dùng JSON. JSON chỉ dùng cho bản chụp hồ sơ hoặc cấu hình không truy vấn theo từng phần.

## Thêm hoặc sửa bảng

1. Sửa `services/<service>/prisma/schema.prisma`.
2. Chạy `pnpm --filter @san/<service> prisma:migrate` (cần `pnpm infra:up`), đặt tên migration rõ nghĩa, ví dụ `add_products`.
3. Commit cả `schema.prisma` và thư mục migration mới trong cùng Pull Request. Không sửa migration đã vào `main`.
4. Cập nhật bảng ở file này nếu khác khung.

## U: user-service (user_db)

Sơ đồ: `docs/so-do/09-erd-u-user-service`

### Tài khoản

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `users` | P1 | id<br>email (không trùng), password_hash<br>google_id (không trùng)<br>full_name, phone, birthday, gender<br>avatar_url (ACC-06), pending_email (email mới chờ xác minh, ACC-07)<br>muted_email_groups: nhóm email đã tắt (tài liệu 26)<br>status: UNVERIFIED \| ACTIVE \| LOCKED<br>permissions: bộ quyền admin<br>failed_logins, login_locked_until: không còn dùng (BM-02), bỏ ở migration sau | Tài khoản và bộ quyền admin |
| `verification_codes` | P1 | id<br>user_id → users<br>purpose: VERIFY_EMAIL \| RESET_PASSWORD \| CHANGE_EMAIL_OLD \| CHANGE_EMAIL_NEW<br>code_hash, expires_at, attempts, used_at | Mã 6 số gửi qua email |
| `login_failures` | BM-02 | user_id → users, ip (khóa chính ghép)<br>fails: số lần sai liên tiếp<br>locked_until | Đăng nhập sai theo tài khoản + IP: sai 5 lần khóa 15 phút riêng IP đó |
| `sessions` | P1 | id<br>user_id → users<br>token_hash, expires_at, revoked_at<br>device | Phiên đăng nhập (refresh token) |
| `addresses` | P1 | id<br>user_id → users<br>receiver_name, phone<br>province_id, district_id, ward_code<br>street, is_default | Sổ địa chỉ, tối đa 10 |

## M: marketplace-service (market_db)

Sơ đồ: `docs/so-do/10-erd-m-marketplace-service`

### Địa chỉ hành chính

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `provinces` | P1 | id (mã GHN)<br>name | Tỉnh/thành, lấy từ GHN |
| `districts` | P1 | id (mã GHN)<br>province_id → provinces<br>name | Quận/huyện |
| `wards` | P1 | code (mã GHN)<br>district_id → districts<br>name | Phường/xã |

### Shop

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `shops` | P1 | id<br>owner_id ↗U (1 tài khoản 1 shop)<br>status: PENDING \| REJECTED \| ACTIVE \| SUSPENDED<br>name, description, logo_url, cover_url (SHP-07), phone<br>địa chỉ lấy hàng<br>tài khoản ngân hàng<br>suspend_reason, moderated_at (P2) | Thông tin shop đang dùng<br>official, official_at (SHP-05: nhãn "Chính hãng" do admin gắn, lần gắn/gỡ gần nhất) |
| `shop_applications` | P1 | id<br>shop_id → shops<br>version, type: REGISTER \| CHANGE<br>status: PENDING \| APPROVED \| REJECTED<br>data (hồ sơ đã nộp)<br>reject_reason | Hồ sơ mở shop / đổi thông tin |

### Sản phẩm (P2)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `categories` | P2 | id<br>parent_id → categories (2 cấp)<br>name, slug, icon, sort, hidden | Danh mục |
| `products` | P2 | id<br>shop_id → shops<br>category_id → categories<br>name, description<br>status: ACTIVE \| HIDDEN \| REMOVED (P6, bị gỡ do vi phạm)<br>option1_name, option2_name (Màu, Size)<br>weight, min_price, max_price, sold_count<br>search_vector (từ khóa không dấu, PostgreSQL tự tính)<br>rating_count, rating_total, removed_reason, moderated_at (P6) | Sản phẩm. Đăng là bán ngay nên không có nháp; sản phẩm bị gỡ do vi phạm thêm ở P6 |
| `product_variants` | P2 | id<br>product_id → products<br>option1_value, option2_value<br>price, original_price, stock, reserved<br>sort, active | Biến thể (SKU): giá và tồn riêng. Bỏ biến thể thì `active = false`, không xóa |
| `product_images` | P2 | id<br>product_id → products<br>url, sort<br>option1_value? (ảnh theo màu) | Ảnh, tối đa 9 + 1 ảnh/màu |
| `stock_history` | P2 | id<br>variant_id → product_variants<br>change (+/-), stock_after, reason<br>created_by<br>order_id? → orders (P3: bán, hủy đơn) | Lịch sử nhập/điều chỉnh tồn. Giữ/nhả giữ tồn chỉ đổi `reserved`, không ghi lịch sử |

### Giỏ hàng, voucher

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `cart_items` | P2 | user_id ↗U<br>variant_id → product_variants<br>quantity, selected | Giỏ hàng |
| `vouchers` | P2 | id<br>shop_id? → shops (trống = voucher sàn)<br>code, name, discount_type: AMOUNT \| PERCENT<br>value, max_discount<br>min_order, start_at, end_at<br>quantity, per_user_limit, used_count<br>created_by | Voucher shop và sàn |
| `voucher_usages` | P3 | id<br>voucher_id → vouchers<br>user_id ↗U<br>order_id → orders<br>shop_order_id? → shop_orders (trống = voucher sàn)<br>amount (số tiền đã giảm)<br>returned_at (trả lượt khi hủy) | Lượt dùng voucher. Giới hạn mỗi người đếm các dòng chưa trả |

| `saved_vouchers` | Sau P7 | user_id ↗U, voucher_id → vouchers (khóa chính 2 cột; voucher bị xóa thì xóa theo)<br>created_at | Kho voucher của người mua (VCH-05). Checkout chỉ tự áp voucher đã lưu. Thay quyết định P3 số 9 "không có bước lưu". |

### Đơn hàng (P3)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `checkouts` | P3 | id (= mã phiên `checkoutId`)<br>buyer_id ↗U<br>selection (dòng giỏ, địa chỉ, mã voucher đã chọn)<br>preview (bản xem trước: giá, voucher, phí ship, địa chỉ)<br>total, expires_at<br>order_id? → orders (không trùng) | Bước xem trước, chống đặt trùng |
| `orders` | P3 | id, code (ngày + 6 ký tự, không trùng)<br>buyer_id ↗U, buyer_name, buyer_email<br>payment_method: VNPAY (COD ở P4)<br>receiver_name, receiver_phone<br>province_id, district_id, ward_code, address (chép lại)<br>platform_voucher_id? → vouchers, platform_voucher_code<br>shipping_voucher_id? → vouchers, shipping_voucher_code<br>total (số phải thanh toán; tiền hàng, phí ship, các khoản giảm của cả đơn tính bằng tổng các đơn con)<br>payment_status: UNPAID \| PAID \| COD<br>check_status (enum `OrderCheckResult`): PENDING \| PASSED \| REJECTED<br>pay_before, hold_until (hết giữ tồn), paid_at | Đơn tổng (1 lần đặt). Trạng thái chung tính từ đơn con, không lưu |
| `shop_orders` | P3 | id, code (mã đơn tổng -1, -2)<br>order_id → orders<br>shop_id → shops, shop_name (chép lại)<br>status: PENDING \| TO_CONFIRM \| CONFIRMED \| CANCEL_REQUESTED \| CANCELLED<br>subtotal, shop_voucher_id? → vouchers, shop_voucher_code, shop_discount, platform_discount<br>shipping_fee, shipping_fee_source: GHN \| FALLBACK \| FIXED, total<br>platform_fee_rate, platform_fee, seller_amount (từ payment khi đã trả)<br>confirm_before, confirmed_at<br>cancelled_by: BUYER \| SELLER \| ADMIN \| SYSTEM, cancel_reason, cancelled_at<br>cancel_request_reason, cancel_requested_at (có giá trị = đã dùng lượt xin hủy)<br>refund_status (enum `RefundProgress`): NONE \| PROCESSING \| NEEDS_MANUAL \| SUCCEEDED \| MANUAL_DONE, refund_updated_at<br>completed_at (P4); tiền thu hộ không lưu: đơn COD thu đúng total<br>affiliate_id? → affiliates, affiliate_click_id? → affiliate_clicks, commission (P7) | Đơn của từng shop |
| `order_items` | P3 | id<br>shop_order_id → shop_orders<br>product_id → products, variant_id → product_variants<br>product_name, variant_name, image (chép lại)<br>price, original_price, quantity, weight<br>discount (phần voucher shop + sàn chia cho dòng này)<br>returned_quantity (P5) | Dòng hàng trong đơn |
| `order_history` | P3 | id<br>shop_order_id → shop_orders<br>from_status?, to_status<br>actor_type: BUYER \| SELLER \| ADMIN \| SYSTEM, actor_id?, actor_name?<br>note (lý do), created_at | Lịch sử trạng thái đơn con |
| `settings` | P3 | key, version (khóa chính 2 cột)<br>value (số nguyên)<br>effective_from<br>created_by ↗U, created_by_name, reason | Cấu hình có phiên bản (hạn thanh toán, giữ tồn, hạn xác nhận, phí ship cố định). Giống nhau ở marketplace, payment, approval |

### Giao hàng (P4)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `shipments` | P4 | id<br>shop_order_id → shop_orders, type: DELIVERY (RETURN ở P5); mỗi đơn con một vận đơn mỗi loại<br>carrier: GHN \| MOCK<br>client_code (mã đơn con gửi GHN, không trùng), ghn_code (không trùng)<br>status: CREATING \| UNKNOWN \| CREATE_FAILED \| READY_TO_PICK \| PICKED \| DELIVERED \| RETURNING \| RETURNED \| CANCELLED \| LOST<br>cod_amount, weight, fee (phí GHN), failed_attempts<br>picked_at, delivered_at, returned_at, last_event_at, last_error | Vận đơn GHN (hoặc MÔ PHỎNG) |
| `shipment_history` | P4 | id<br>shipment_id → shipments<br>ghn_status (mã GHN gốc), status (đã quy đổi)<br>source: GHN \| MOCK, event_key (không trùng: bỏ tin lặp)<br>note, happened_at | Các mốc GHN báo về |

Bảng P3 đổi ở P4: `shops` thêm `cod_enabled`; `orders.payment_method` thêm `COD`, `payment_status` thêm `COD`, `pay_before`/`hold_until` để trống với đơn COD; `shop_orders` thêm trạng thái `SHIPPING`, `DELIVERED`, `COMPLETED`, `RETURNING`, `RETURNED`, `FAILED`, `INCIDENT`, `INCIDENT_RESOLVED` và cột `cod_amount`, `handover_before`, `picked_at`, `delivered_at`, `complete_before`, `completed_at`, `returned_at`, `return_close_before`, `incident_note`.

### Trả hàng (P5)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `returns` | P5 | id, code (mã đơn con + `-TH`, không trùng; cũng là mã gửi GHN của vận đơn trả)<br>shop_order_id → shop_orders (không trùng: mỗi đơn con 1 yêu cầu), order_id → orders, shop_id → shops<br>buyer_id ↗U<br>status: REQUESTED \| REJECTED \| DISPUTED \| SHIPPING_BACK \| RECEIVED \| REFUNDING \| REFUNDED \| CLOSED \| CANCELLED<br>reason (mã lý do admin đặt, ADM-07), reason_label (chữ lúc gửi)<br>description, images (khóa ảnh MinIO riêng tư)<br>refund_amount (hoàn tối đa), seller_base (tiền hàng sau voucher shop của món trả)<br>refund_without_return<br>bank_name, bank_account_number, bank_account_name (đơn COD)<br>seller_note, seller_images (lời shop khi từ chối/kiểm hàng)<br>dispute_note, dispute_images, dispute_stage: REQUEST_REJECTED \| GOODS_PROBLEM<br>deadline (hạn của bước đang chờ)<br>decided_refund, platform_covers (sàn chịu khi kiện trả thất lạc)<br>refund_status (enum `RefundProgress`), refund_updated_at (nhận từ payment)<br>history (các bước đã qua, dạng danh sách)<br>request_key (Idempotency-Key, không trùng), resolved_at | Yêu cầu trả hàng (STATE-03) |
| `return_items` | P5 | id<br>return_id → returns, order_item_id → order_items (cặp không trùng)<br>quantity<br>refund_amount (người mua đã trả cho số món này)<br>seller_base (tiền hàng sau voucher shop của số món này)<br>restocked (shop chọn nhập lại kho) | Món trả, số lượng, tiền |

Bảng cũ đổi ở P5: `order_items` thêm `returned_quantity` (số món đã được hoàn đủ tiền); `shipments.type` dùng thêm `RETURN` (vận đơn trả hàng, `client_code` = mã yêu cầu).

### Đánh giá, theo dõi (P6)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `reviews` | P6 | id<br>order_item_id → order_items (không trùng: mỗi dòng hàng 1 đánh giá; phân loại đã mua lấy từ dòng hàng), shop_order_id → shop_orders<br>product_id → products, shop_id → shops, buyer_id ↗U, buyer_name<br>rating 1–5 (ràng buộc trong database), content (≤ 1000, được trống), images (≤ 5 đường dẫn công khai)<br>edited (đã dùng lượt sửa)<br>seller_reply, seller_replied_at | Đánh giá sản phẩm (ENG-01, ENG-02) |
| `shop_follows` | P6 | user_id ↗U, shop_id → shops (cặp là khóa chính) | Theo dõi shop (ENG-03) |
| `product_likes` | P6 | user_id ↗U, product_id → products (cặp là khóa chính) | Thả tim sản phẩm (ENG-03) |

Bảng cũ đổi ở P6: `products` thêm `rating_count`, `rating_total` (sao trung bình = tổng / số, tính khi đọc), trạng thái `REMOVED` (bị gỡ do vi phạm), `removed_reason`, `moderated_at`; `shops` thêm `rating_count`, `rating_total` (sao shop = trung bình sao mọi sản phẩm).

### Chat, thông báo (P6)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `conversations` | P6 | id<br>buyer_id ↗U, buyer_name, shop_id → shops (cặp buyer + shop không trùng)<br>last_message_at, last_message_preview<br>buyer_unread, shop_unread (số tin chưa đọc của mỗi bên, không âm) | Cuộc trò chuyện người mua – shop (MSG-01) |
| `messages` | P6 | id<br>conversation_id → conversations<br>sender_id ↗U, sender_role: BUYER \| SHOP<br>type: TEXT \| IMAGE \| PRODUCT \| ORDER<br>content (chữ, khóa ảnh riêng tư, mã sản phẩm hoặc mã đơn con), card (bản chụp thẻ sản phẩm/đơn)<br>client_key (chống gửi lặp, không trùng theo cuộc trò chuyện) | Tin nhắn, chỉ thêm |
| `notifications` | P6 | id<br>user_id ↗U<br>type (ví dụ ORDER_DELIVERED), area (BUYER \| SELLER \| AFFILIATE: khu hiện chuông, tài liệu 28), title, content, link<br>read_at | Thông báo trong app (MSG-02); loại quan trọng còn gửi email qua user-service |

### Cộng tác viên (P7)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `affiliates` | P7 | id<br>user_id ↗U (không trùng: mỗi tài khoản 1 hồ sơ)<br>code (mã CTV 8 ký tự, không trùng, có khi được duyệt)<br>status: PENDING \| REJECTED \| ACTIVE \| SUSPENDED, version (tăng mỗi lần nộp lại)<br>display_name, channels (1–3 đường dẫn), phone<br>bank_name, bank_account_number, bank_account_name<br>reject_reason, suspend_reason, request_key (Idempotency-Key, không trùng)<br>moderated_at (bỏ quyết định khóa/mở cũ tới sau), approved_at | Cộng tác viên (AFF-01) |
| `affiliate_clicks` | P7 | id<br>affiliate_id → affiliates, shop_id → shops, product_id? → products (trống với link shop)<br>user_id? ↗U (người bấm đang đăng nhập)<br>created_at, expires_at | Lượt bấm link tiếp thị (AFF-03) |

### Flash Sale (sau P7)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `flash_sale_items` | Sau P7 | id<br>shop_id → shops, product_id → products, variant_id → product_variants<br>start_at, end_at (khung giờ; cặp variant_id + start_at không trùng)<br>flash_price, quantity (số suất), sold (đã bán giá Flash) | Phân loại shop đăng ký bán giá Flash trong một khung (FLS-01) |

Bảng cũ đổi: `order_items` thêm `flash_sale_item_id` → flash_sale_items (dòng mua giá Flash, FLS-02).

### Trợ lý AI (sau P7)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `assistant_chats` | Sau P7 | id, user_id<br>messages (JSON: các lượt hỏi đáp, mã ngắn đã nhắc, câu gợi ý, đánh giá hữu ích, model, công cụ, thời gian)<br>refs (JSON: mã ngắn P1/D1 → mã sản phẩm/đơn)<br>message_count, token_count<br>busy_until (khóa khi đang trả lời)<br>created_at, updated_at | Cuộc trò chuyện với trợ lý AI tư vấn mua hàng (AI-01..05). Tin nhắn gộp vào cột JSON thay vì bảng con. |

### Banner trang chủ (sau P7)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `banners` | Sau P7 | id<br>slot (HERO, SIDE, LAPTOP)<br>image_url, alt, link<br>sort, hidden<br>created_at | Banner trang chủ do admin đổi (ADM-03). Vị trí chưa có banner thì web dùng ảnh HK Shop có sẵn. |

### Nội dung sàn (sau P7)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `page_sections` | Sau P7 | id<br>shop_id → shops (trống = trang chủ)<br>type, title, config (JSON theo loại khối)<br>sort, hidden, created_at | Khối của trang dạng khối (ADM-04). Chưa có khối nào = bố cục mặc định. |
| `pages` | Sau P7 | id, slug (không trùng), title, content, hidden<br>created_at, updated_at | Trang nội dung admin soạn (ADM-05). |
| `site_contents` | Sau P7 | key, value (JSON), updated_at | Thông tin sàn đã đặt: brand, contact, footer, theme (ADM-06); `default_pages`, `catalog_specs` đánh dấu việc chỉ làm một lần (tạo trang mặc định, chuyển thông số và thương hiệu). |
| `brands` | Sau P7 | id, name<br>slug (không trùng)<br>keywords, logo_url, sort<br>status (ACTIVE, PENDING, HIDDEN)<br>proposed_by_shop_id → shops, reject_reason<br>created_at | Thương hiệu (CAT-05): admin quản lý, shop đề xuất, admin duyệt. |

Công cụ quản trị: bảng `announcements` (id, audience: ALL \| BUYERS \| SELLERS \| AFFILIATES, title, content, link, recipient_count, recalled_at, created_by, created_by_name, request_key không trùng, created_at) là lịch sử thông báo gửi nhóm (MSG-03); `notifications` thêm `announcement_id` → announcements (cặp announcement_id + user_id không trùng); `reviews` thêm `removed`, `removed_reason`, `moderated_at` (MOD-03); `flash_sale_items` thêm `removed_at`, `removed_reason` (FLS-05). `site_contents` thêm khóa `reasons` (danh sách lý do, ADM-07) và `flash_sale_hours` (khung giờ, FLS-04). approval_db: `violations.target_type` thêm REVIEW, thêm `report_reason_label`.

Công cụ người mua: bảng `buyer_profiles` (user_id ↗U khóa chính, name, avatar_url, version, updated_at) là bản sao tên và ảnh hiện tại nhận qua sự kiện `user.profile_updated`, để hiện ảnh trong đánh giá và chat (ACC-06); `shop_orders` thêm `buyer_note` (lời nhắn cho shop, ORD-07).

Công cụ người bán (SHP-08..11): bảng `shop_groups` (id, shop_id → shops, name, product_ids, sort, hidden, created_at) là nhóm hàng riêng của shop; `page_sections.shop_id` dùng cho trang shop; `shops` thêm `on_vacation`, `vacation_note`, `vacation_until`, `free_ship_min_order`, `free_ship_max`, `auto_reply` (JSON), `low_stock_threshold` (ngưỡng báo sắp hết hàng, tài liệu 26); `products` thêm `pinned_at`; `shop_orders` và `seller_earnings` (payment_db) thêm `shop_shipping_discount`.

Thương hiệu và thông số (CAT-05, CAT-06): `products` thêm `brand_id` → brands, `specs` (JSON `[{ key?, label, value }]`, có chỉ mục GIN để lọc); `categories` thêm `image_url`, `spec_template` (JSON `[{ key, label, options?, filterable }]`), `price_ranges` (JSON `[{ min?, max? }]`).

Voucher Free Ship (VCH-04): `vouchers.discount_type` thêm `SHIPPING` (chỉ voucher sàn, `value` = giảm phí ship tối đa); `orders` thêm `shipping_voucher_id`, `shipping_voucher_code`, `shipping_discount`; `shop_orders` thêm `shipping_discount`.

Bảng cũ đổi ở P7: `products` thêm `commission_rate` (phần vạn, trống = không bật); `order_items` thêm `commission_rate`, `commission` (chụp lúc đặt); `shop_orders` thêm `affiliate_id` → affiliates, `affiliate_click_id`, `commission`.

## P: payment-service (payment_db)

Sơ đồ: `docs/so-do/11-erd-p-payment-service`

### Thu tiền, hoàn tiền (P3)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `payments` | P3 | id<br>order_id ↗M, attempt (1..3, không trùng theo đơn)<br>ref (= `vnp_TxnRef`, không trùng), request_key (Idempotency-Key, không trùng)<br>gateway: VNPAY | MOCK<br>amount, pay_url, client_ip<br>\| MOCK<br>amount, pay_url<br>status: PENDING \| SUCCEEDED \| FAILED \| UNKNOWN<br>applied (tiền được áp vào đơn; false = trả muộn/trùng, phải hoàn)<br>transaction_no, bank_code, paid_at<br>gateway_response, checked_at | Mỗi lần thanh toán VNPay |
| `refunds` | P3 | id<br>payment_id → payments<br>order_id ↗M, shop_order_id? ↗M (không trùng; trống = hoàn cả khoản trả muộn/trùng)<br>amount, reason: CANCELLED \| LATE_PAYMENT \| DUPLICATE_PAYMENT<br>status: PENDING \| FAILED \| UNKNOWN \| NEEDS_MANUAL \| SUCCEEDED \| MANUAL_DONE<br>tries, next_try_at, request_id (mã lệnh hoàn gần nhất), last_error, gateway_response<br>transfer_code, receipt_key, manual_note, manual_by ↗U (hoàn tay)<br>completed_at<br>return_id? ↗M (P5) | Hoàn tiền |
| `settings` | P3 | Như `settings` của marketplace | Phí sàn (500 = 5%), số lần thanh toán, số lần thử hoàn |

### Tiền seller (P3–P5)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `seller_earnings` | P3 | id<br>order_id ↗M, order_code<br>shop_order_id ↗M (không trùng), shop_order_code<br>shop_id ↗M, buyer_id ↗U<br>subtotal, shop_discount, platform_discount, shipping_fee, shipping_discount (VCH-04, sàn chịu)<br>buyer_paid (số buyer trả cho đơn con)<br>platform_fee_rate (500 = 5%, chụp lúc nhận đơn), platform_fee, seller_amount<br>status: UNPAID \| HELD \| AVAILABLE \| EXPIRED \| CANCELLED \| FAILED \| COMPENSATED<br>pay_before (trống với COD), paid_at<br>P4: payment_method: VNPAY \| COD, cod_amount, ghn_code, carrier_fee, delivered_at, completed_at, money_received_at (trả trước: lúc thu; COD: lúc đối soát khớp), released_at | Tiền của mỗi đơn con: buyer trả bao nhiêu, sàn thu phí bao nhiêu, seller nhận bao nhiêu. Cũng là bản chép đơn để payment-service biết số tiền cần thu (nhận qua `order.placed`) |
| `seller_wallets` | P4 | shop_id ↗M (khóa chính)<br>owner_id ↗U (chủ shop, không trùng)<br>pending, available, locked (không âm, có ràng buộc trong database) | Ví seller: 3 ngăn tiền |
| `wallet_transactions` | P4 | id<br>shop_id → seller_wallets<br>type: HELD \| RELEASED \| REVERSED \| COMPENSATION<br>amount (luôn dương), from_bucket, to_bucket: PENDING \| AVAILABLE \| LOCKED (trống = tiền vào/ra ví)<br>shop_order_id? (không trùng theo cặp đơn con + loại), withdrawal_id? (P5), note | Lịch sử ví: mỗi biến động 1 dòng. Test kiểm tổng các dòng khớp số dư |
| `withdrawals` | P5 | id<br>shop_id → seller_wallets, owner_id ↗U, shop_name<br>amount (≥ `withdraw_min_amount`)<br>status: PENDING \| APPROVED \| PAID \| REJECTED \| CANCELLED \| FAILED (mỗi shop tối đa 1 yêu cầu PENDING/APPROVED, ràng buộc viết tay)<br>bank_name, bank_account_number, bank_account_name (chép từ hồ sơ shop lúc yêu cầu)<br>request_key (Idempotency-Key, không trùng)<br>reason (lý do từ chối / chuyển lỗi), decided_by_name, decided_at<br>transfer_code, receipt_key (MinIO riêng tư), paid_by ↗U, paid_by_name, paid_at, note | Yêu cầu rút tiền và chi trả |

Bảng cũ đổi ở P5:
- `seller_earnings`: trạng thái thêm `REFUNDED` (trả hàng hoàn toàn bộ); thêm `return_id`, `return_state` (NONE \| OPEN \| RESOLVED: có yêu cầu trả hàng đang mở thì không chuyển khả dụng), `return_refund`, `return_deduction` (seller bị trừ), `return_fee_reversed` (phí sàn được giảm).
- `wallet_transactions`: loại thêm `RETURN_DEDUCTED` (trừ ngăn đang giữ do trả hàng), `LOCKED` / `UNLOCKED` / `WITHDRAWN` (rút tiền), `ADJUSTMENT` (điều chỉnh DIS-02); thêm `withdrawal_id`, `adjustment_id` (mỗi cặp mã + loại không trùng).
- `refunds`: `payment_id` để trống được (hoàn bằng chuyển khoản); thêm `method` (GATEWAY \| BANK_TRANSFER), `return_id` (không trùng), `adjustment_id` (không trùng), `bank_name`, `bank_account_number`, `bank_account_name`; lý do thêm `RETURN`, `ADJUSTMENT`. `shop_order_id` không còn không trùng tuyệt đối: chỉ khoản hoàn do hủy/giao thất bại/sự cố mới tối đa một khoản mỗi đơn con (ràng buộc viết tay).

Bảng đổi ở P7 (migration viết tay, giữ dữ liệu cũ):
- `seller_wallets` đổi tên thành **`wallets`**: khóa chính `id`; thêm `owner_type` (SHOP \| AFFILIATE), `affiliate_id` ↗M; `shop_id` để trống được; đúng một trong `shop_id`, `affiliate_id` có giá trị khớp `owner_type` (CHECK); `owner_id` không trùng theo cặp (`owner_type`, `owner_id`).
- `wallet_transactions`: `shop_id` thay bằng `wallet_id` → wallets; không trùng theo (`wallet_id`, `shop_order_id`, `type`) vì một đơn con ghi vào cả ví shop và ví CTV.
- `withdrawals`: `shop_id` thay bằng `wallet_id` → wallets; thêm `owner_type`; `shop_name` đổi tên thành `display_name`; mỗi ví tối đa 1 yêu cầu đang xử lý.
- `seller_earnings`: thêm `affiliate_id`, `affiliate_user_id`, `commission`, `return_commission_reversed` (0 ≤ trừ ≤ hoa hồng); `seller_amount` đã trừ hoa hồng.

### Đối soát COD (P4)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `cod_reconciliations` | P4 | id<br>file_name, file_key (MinIO riêng tư), file_hash (không trùng: mỗi file nhập 1 lần)<br>uploaded_by ↗U, uploaded_by_name<br>(số dòng theo kết quả và tổng tiền COD đếm từ `cod_reconciliation_items`) | File đối soát COD của GHN |
| `cod_reconciliation_items` | P4 | id<br>reconciliation_id → cod_reconciliations, row_number<br>ghn_code, cod_amount, ship_fee, return_fee (theo file)<br>shop_order_id? ↗M, expected_cod, buyer_shipping_fee (theo sàn)<br>result: MATCHED \| MISMATCHED \| DUPLICATE \| NOT_FOUND \| NOT_DELIVERED<br>resolution: ACCEPTED \| NOTED, note, resolved_by ↗U, resolved_at | Từng dòng trong file |

Bảng P3 đổi ở P4: `payments` thêm `reconcile_status` (MATCHED \| MISMATCH \| RESOLVED), `reconcile_note`, `reconciled_at` cho đối soát VNPay; `refunds.reason` thêm `DELIVERY_FAILED`, `INCIDENT`.

## A: approval-service (approval_db)

Sơ đồ: `docs/so-do/12-erd-a-approval-service`

### Duyệt shop, vi phạm

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `shop_approvals` | P1 | id<br>shop_id ↗M, version<br>type: REGISTER \| CHANGE<br>status: PENDING \| APPROVED \| REJECTED \| REPLACED<br>owner_id ↗U (không tự duyệt)<br>data (hồ sơ nhận được)<br>change (phần muốn đổi, chỉ với CHANGE)<br>reason, decided_by, decided_at | Duyệt hồ sơ shop |
| `violations` | P2 | id<br>target_type: SHOP \| PRODUCT (P6), target_id ↗M, target_name, target_image (P6), shop_id ↗M (P6)<br>owner_id ↗U (không tự xử lý)<br>action: SUSPEND \| RESTORE \| REMOVE (P6); trống với dòng báo cáo<br>status (P6): PENDING \| RESOLVED \| DISMISSED<br>P6: reporter_id ↗U, reporter_name, report_reason, report_note, images (khóa ảnh riêng tư của marketplace), request_key (mỗi người tối đa 1 báo cáo đang chờ cho cùng đối tượng, ràng buộc viết tay)<br>reason, decided_by, decided_by_name, decided_at (P6) | Mỗi dòng là một quyết định của admin (đình chỉ/khôi phục shop, gỡ/khôi phục sản phẩm) hoặc một báo cáo vi phạm của người mua (P6, MOD-01) |

### Kiểm tra đơn (P3)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `order_checks` | P3 | id<br>order_id ↗M (không trùng), order_code<br>buyer_id ↗U, buyer_name, buyer_email<br>owner_ids ↗U (chủ các shop trong đơn, không tự duyệt)<br>amount, payment_method<br>order_snapshot (đơn nhận qua sự kiện: shop, dòng hàng)<br>rules_hit (luật đã chạm kèm ngưỡng lúc đó)<br>status: PENDING \| PASSED \| REJECTED \| TIMEOUT \| CANCELLED<br>deadline, reason<br>decided_by ↗U, decided_by_name, decided_at | Mọi đơn đều có một dòng; đơn không chạm luật thì `PASSED` ngay. Đơn lớn chờ admin `FINANCE` |
| `settings` | P3 | Như `settings` của marketplace | Ngưỡng đơn tổng (10 triệu), ngưỡng COD (3 triệu), hạn duyệt (24 giờ) |

### Tranh chấp, rút tiền (P5)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `disputes` | P5 | id<br>return_id ↗M, return_code, stage: REQUEST_REJECTED \| GOODS_PROBLEM (cặp return_id + stage không trùng)<br>order_id ↗M, order_code, shop_order_id ↗M, shop_order_code<br>shop_id ↗M, shop_name, owner_id ↗U (không tự quyết)<br>buyer_id ↗U, buyer_name<br>return_snapshot (hồ sơ trả hàng nhận qua sự kiện)<br>buyer_statement, buyer_images, seller_statement, seller_images<br>max_refund<br>status: PENDING \| RESOLVED<br>decision: ACCEPT_RETURN \| REFUND \| REJECT<br>refund_amount<br>deadline (hạn nhắc phân xử)<br>decision_note, decided_by ↗U, decided_by_name, decided_at | Tranh chấp trả hàng cần admin `SUPPORT` phân xử (DIS-01) |
| `wallet_adjustments` | P5 (tách khỏi `disputes` ngày 10/12/2026) | id (payment-service lưu làm adjustment_id)<br>order_id ↗M, order_code, shop_order_id ↗M, shop_order_code<br>shop_id ↗M, shop_name, owner_id ↗U, buyer_id ↗U, buyer_name (không tự lập, tự duyệt)<br>seller_change (cộng/trừ ngăn khả dụng), buyer_refund (hoàn thêm)<br>bank_name?, bank_account_number?, bank_account_name? (khi hoàn thêm)<br>reason<br>status: PENDING \| APPROVED \| REJECTED \| EXECUTED \| FAILED<br>decision_note<br>created_by ↗U, created_by_name, request_key (không trùng)<br>decided_by ↗U, decided_by_name, decided_at<br>execution_note, executed_at | Đề nghị điều chỉnh tiền sau giải ngân: admin `FINANCE` lập, admin `FINANCE` khác duyệt (DIS-02) |
| `withdrawal_approvals` | P5 | id<br>withdrawal_id ↗P (không trùng)<br>shop_id ↗M, shop_name, owner_id ↗U, owner_name (không tự duyệt)<br>amount<br>bank_name, bank_account_masked (4 số cuối), bank_account_name<br>wallet_pending, wallet_available, wallet_locked (số dư lúc yêu cầu)<br>status: PENDING \| APPROVED \| REJECTED \| CANCELLED<br>reason, decided_by ↗U, decided_by_name, decided_at, requested_at | Duyệt rút tiền |
| `settings` (bổ sung) | P5 | | Thêm hạn nhắc phân xử tranh chấp (72 giờ) |

### Cộng tác viên (P7)

| Bảng | Phase | Cột chính | Ghi chú |
| --- | --- | --- | --- |
| `affiliate_approvals` | P7 | id<br>affiliate_id ↗M<br>type: REGISTER \| SUSPEND \| RESTORE, version (với REGISTER; mỗi phiên bản lưu 1 lần)<br>status: PENDING \| APPROVED \| REJECTED \| REPLACED (mỗi CTV tối đa 1 hồ sơ PENDING)<br>user_id ↗U, user_name, user_email (không tự quyết)<br>data (hồ sơ nhận qua sự kiện, tài khoản chỉ 4 số cuối)<br>reason, decided_by ↗U, decided_by_name, decided_at, submitted_at | Hồ sơ đăng ký CTV và quyết định khóa/mở (AFF-01) |

Bảng cũ đổi ở P7: `withdrawal_approvals` thêm `owner_type` (SHOP \| AFFILIATE), `affiliate_id`; `shop_id` để trống được; `shop_name` đổi tên thành `display_name`.
