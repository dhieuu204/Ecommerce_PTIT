# Máy ảo cho Kubernetes (k3s): cấu hình cần tạo

> Phương án xin máy của công ty. Ngày 26/11/2026 chuyển sang Google Cloud (4 máy, 8 vCPU): xem `03-cach-trien-khai.md` mục 2 và `05-tao-may-google-cloud.md`.

Dùng cho DEPLOY-01 (chạy thử và demo trên hạ tầng công ty). Lúc code hằng ngày vẫn dùng Docker Compose như cũ.

## 1. Đề xuất: 5 máy ảo

| Tên máy | Vai trò | vCPU | RAM | Ổ đĩa | Chạy gì |
| --- | --- | --- | --- | --- | --- |
| `san-gateway` | Máy ra vào, máy duy nhất ra Internet | 2 | 4 GB | 20 GB SSD | Node k3s chỉ chạy Ingress NGINX (nhận 80/443, chuyển vào service ở 2 worker); NAT cho 4 máy kia ra Internet; máy trung gian SSH; máy chủ giờ nội bộ |
| `san-master` | Máy điều khiển k3s | 2 | 4 GB | 30 GB SSD | Bộ điều khiển Kubernetes, không chạy ứng dụng |
| `san-worker-1` | Máy chạy ứng dụng | 4 | 8 GB | 40 GB SSD | 4 service, web (mỗi service 2 bản, chia đều 2 máy) |
| `san-worker-2` | Máy chạy ứng dụng | 4 | 8 GB | 40 GB SSD | Như `san-worker-1` |
| `san-data` | Máy dữ liệu | 4 | 8 GB | 30 GB SSD + **ổ thứ hai 50 GB SSD** | PostgreSQL (4 database), RabbitMQ, Redis, MinIO (ảnh, bằng chứng, biên lai) |

Tổng: **16 vCPU, 32 GB RAM, 210 GB SSD**. Dữ liệu thật của demo (database, ảnh) dưới 2 GB; ổ worker còn chỗ cho nhiều bản image khi cập nhật (k3s tự xóa image cũ khi ổ đầy 85%). Mức này đã dư cho demo (mỗi máy dùng dưới một nửa RAM); cần chạy thêm giám sát hay thử tải thì xin tăng sau.

Vì sao chia như vậy:

- Hai máy ứng dụng giúp demo phần "chịu lỗi" trong kế hoạch: tắt hẳn một máy, các bản service ở máy kia vẫn phục vụ, Kubernetes tự dựng lại bản bị mất. Chat vẫn tới đúng người vì Socket.IO dùng Redis.
- Dữ liệu nằm riêng một máy: tắt máy ứng dụng không làm mất đơn hàng hay tiền. Máy này vẫn là một node của k3s (có nhãn riêng), nên cả hệ thống vẫn được mô tả bằng file Kubernetes.
- Máy điều khiển tách riêng cho dễ giải thích với hội đồng.
- **Công ty chỉ cho một máy ra Internet (20/11/2026)**, nên thêm `san-gateway` làm cửa ra vào. Máy này tham gia cụm k3s và chỉ chạy Ingress NGINX, nên không thêm phần mềm mới như HAProxy. 4 máy còn lại ra Internet nhờ NAT trên máy này: tải image, gọi VNPay, GHN, Gmail, Google như bình thường, code không đổi.

**Đã chốt (21/10/2026): chỉ chịu lỗi (HA) ở tầng ứng dụng.** Đã cân nhắc bản HA đầy đủ 9 máy (3 máy điều khiển, PostgreSQL có máy dự phòng tự lên thay, cụm RabbitMQ và MinIO 3 máy) nhưng không làm, vì cần thêm 4 thành phần hạ tầng mới phải giải thích với hội đồng. Hệ quả: tắt máy điều khiển thì sàn vẫn phục vụ bình thường (các bản service đang chạy ở 2 máy ứng dụng không cần máy điều khiển), chỉ tạm không triển khai bản mới và không tự dựng lại bản bị mất nếu máy ứng dụng hỏng thêm. Tắt máy dữ liệu thì sàn dừng cho tới khi máy bật lại (dữ liệu không mất vì nằm trên ổ). Tắt `san-gateway` thì người ngoài không vào được sàn cho tới khi máy bật lại; đây là giới hạn của việc chỉ có một máy ra Internet.

## 2. Hệ điều hành và cài đặt chung (cả 5 máy)

- **Ubuntu Server 24.04 LTS, 64-bit (x86_64)**, cài bản tối giản, bật OpenSSH.
- IP nội bộ **tĩnh**, cùng một mạng con, đặt hostname đúng như bảng trên.
- Chỉ `san-gateway` ra Internet. 4 máy còn lại đặt đường ra mặc định (default gateway) là IP nội bộ của `san-gateway`, DNS dùng máy chủ DNS của công ty. Trên `san-gateway` bật chuyển tiếp gói tin (`net.ipv4.ip_forward=1`) và NAT ra card mạng ngoài.
- Đồng bộ giờ (chrony): `san-gateway` lấy giờ từ Internet hoặc NTP công ty, 4 máy còn lại lấy giờ từ `san-gateway`. Lệch giờ làm hỏng vé đăng nhập và chữ ký VNPay.
- Tắt swap (`swapoff -a` và bỏ dòng swap trong `/etc/fstab`).
- Một tài khoản có quyền sudo, đăng nhập bằng khóa SSH.
- Không cần cài Docker: k3s đã có sẵn containerd.

## 3. Mạng

**Giữa 5 máy với nhau** (mở trong firewall nội bộ; đơn giản nhất là cho thông hết):

| Cổng | Giao thức | Để làm gì |
| --- | --- | --- |
| 6443 | TCP | Các node nói chuyện với máy điều khiển |
| 10250 | TCP | Máy điều khiển gọi tới từng node (xem log, exec) |
| 8472 | UDP | Mạng nội bộ giữa các pod (flannel VXLAN) |
| 22 | TCP | SSH từ `san-gateway` vào 4 máy kia |
| 123 | UDP | 4 máy kia lấy giờ từ `san-gateway` |

**Từ Internet vào** (chỉ 2 cổng, vào `san-gateway`, nơi có Ingress NGINX):

| Cổng | Để làm gì |
| --- | --- |
| 80 | HTTP, chuyển sang HTTPS và cấp chứng chỉ Let's Encrypt |
| 443 | HTTPS cho web và API |

Cần thêm:

- **Một tên miền** (ví dụ `san.tencongty.vn`) trỏ vào IP công khai của `san-gateway` (hoặc IP công khai chuyển 80/443 vào máy này).
- Cần HTTPS và địa chỉ công khai vì **VNPay (IPN) và GHN (webhook) phải gọi được vào sàn**, Google đăng nhập cũng cần đường dẫn chuyển về bằng HTTPS.

**Từ `san-gateway` ra Internet** (4 máy kia đi nhờ qua NAT; nếu công ty chặn thì xin mở):

| Đích | Để làm gì |
| --- | --- |
| `ghcr.io`, `registry-1.docker.io`, `get.k3s.io`, `github.com` | Tải k3s và image |
| `dev-online-gateway.ghn.vn` | API GHN môi trường dev |
| `sandbox.vnpayment.vn` | VNPay sandbox |
| `smtp.gmail.com:465` | Gửi email thật (nếu dùng Gmail) |
| `oauth2.googleapis.com`, `accounts.google.com` | Đăng nhập Google |

## 4. Ổ đĩa của máy dữ liệu

- Ổ thứ hai 50 GB SSD (ví dụ `/dev/sdb`) gắn vào `/data`. Dữ liệu đặt ở đó, cài lại hệ điều hành không mất.
- 50 GB đủ demo nhiều lần: PostgreSQL và MinIO hiện dưới 2 GB, phần còn lại cho RabbitMQ, log và bản sao lưu.
- Nên bật chụp ảnh ổ (snapshot) hằng ngày cho máy này nếu hạ tầng công ty hỗ trợ.

## 5. Gửi lại cho Claude sau khi tạo xong (không có bí mật)

1. IP nội bộ và hostname của từng máy.
2. Tên miền đã trỏ vào `san-gateway`, và `san-gateway` có được phép NAT cho 4 máy kia không (không được thì chuyển sang proxy).
3. Có được cấp chứng chỉ HTTPS của công ty không (không có thì dùng Let's Encrypt).
4. Nơi để image: **GitHub Container Registry (ghcr.io)** của repo (đề xuất, miễn phí) hay registry của công ty.
5. Các cổng ra Internet ở mục 3 đã mở chưa.

Mật khẩu, khóa GHN/VNPay/Google, khóa ký JWT **không gửi qua chat**: sẽ tạo thành Secret của Kubernetes ngay trên máy điều khiển.

## 6. Bước sau

Claude viết file Kubernetes trong `infra/k8s/`: Deployment 2 bản cho mỗi service, StatefulSet cho dữ liệu, Ingress NGINX, Secret, và lệnh cài k3s cho từng máy. Kèm kịch bản demo chịu lỗi: tắt một máy ứng dụng giữa lúc đặt hàng và chat.
