# Sơ đồ PlantUML

Mã nguồn các sơ đồ UML viết bằng PlantUML. Ảnh `.png` xuất ra nằm ở thư mục cha `docs/so-do`.

| File | Sơ đồ |
| --- | --- |
| `14-usecase-tong-quat.puml` | Use case tổng quát |
| `14a-usecase-nguoi-mua.puml` | Use case phân rã: khách vãng lai, người mua |
| `14b-usecase-nguoi-ban.puml` | Use case phân rã: người bán |
| `14c-usecase-quan-tri.puml` | Use case phân rã: quản trị viên, hệ thống |
| `15-sequence-dat-hang-thanh-toan.puml` | Tuần tự: đặt hàng và thanh toán |
| `16-state03-tra-hang-tranh-chap.puml` | Trạng thái STATE-03: yêu cầu trả hàng và tranh chấp (P5) |
| `18-tong-quan-du-lieu.puml` | Tổng quan dữ liệu (tầng 1): 4 database, các nhóm bảng, cách các service trao đổi dữ liệu |
| `19-erd-day-du.puml` | ERD đầy đủ (tầng 2): 48 bảng nghiệp vụ của cả 4 database. **Sinh tự động** từ schema.prisma bằng `node scripts/gen-erd-day-du.mjs`, đừng sửa tay |
| `19a`–`19d-erd-*-db.puml` | Như sơ đồ 19 nhưng tách từng database, để chiếu slide cho dễ đọc (cũng sinh tự động) |
| `17-erd-luong-don-hang.puml` | ERD rút gọn: 10 bảng chính theo dòng chảy một đơn hàng (để trình bày; đầy đủ ở sơ đồ 09–12) |
| `style.iuml` | Màu và phông chữ dùng chung (navy/champagne) |

## Xuất lại ảnh sau khi sửa

Đổi schema.prisma thì chạy lại `node scripts/gen-erd-day-du.mjs` trước để sơ đồ 19 khớp code. Sơ đồ 19 rất rộng: thêm `-e PLANTUML_LIMIT_SIZE=16384` vào lệnh docker dưới đây để ảnh không bị cắt.

Cần Docker (không cần cài Java). Chạy ở thư mục gốc của repo:

```bash
docker run --rm -v "$PWD/docs/so-do/plantuml:/data" plantuml/plantuml -tpng -charset UTF-8 "/data/*.puml"
mv docs/so-do/plantuml/*.png docs/so-do/
```

Trên Windows (Git Bash), nếu đường dẫn repo có dấu tiếng Việt mà Docker báo lỗi gắn thư mục, chép các file `.puml` và `style.iuml` sang một thư mục không dấu rồi chạy lệnh trên ở đó.

Có thể xem trước khi sửa bằng tiện ích PlantUML của VS Code.
