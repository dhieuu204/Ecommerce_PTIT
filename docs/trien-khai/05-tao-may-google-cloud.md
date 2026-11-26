# Giai đoạn 1: tạo máy trên Google Cloud

Thuộc DEPLOY-01, bố trí máy ở `03-cach-trien-khai.md` mục 2. Chạy lần lượt; xong mỗi bước, ghi kết quả vào `04-nhat-ky-trien-khai.md`. Không dán mật khẩu hay khóa vào chat.

## Bước 1. Tài khoản, project, cảnh báo ngân sách (trên trang web)

1. Vào <https://console.cloud.google.com>, đăng nhập Gmail, bấm **Dùng thử miễn phí** (Start free). Cần thẻ để xác minh; tài khoản dùng thử không tự trừ tiền khi hết $300.
2. Tạo project: menu chọn project ở thanh trên cùng → **New project** → tên `HK Shop`. Ghi lại **Project ID** (ví dụ `hk-shop-123456`).
3. Đặt cảnh báo: **Billing** → **Budgets & alerts** → **Create budget**, số tiền 300 USD, báo ở 25%, 50%, 90%.

## Bước 2. Mở Cloud Shell và chọn project

Bấm biểu tượng **Cloud Shell** (ô `>_` góc trên bên phải) để mở cửa sổ dòng lệnh ngay trong trình duyệt, đã có sẵn lệnh `gcloud`. Thay `hk-shop-123456` bằng Project ID của bạn:

```bash
export PROJECT=hk-shop-123456
export REGION=asia-southeast1
export ZONE=asia-southeast1-b
gcloud config set project $PROJECT
gcloud config set compute/region $REGION
gcloud config set compute/zone $ZONE
gcloud services enable compute.googleapis.com iap.googleapis.com
```

Cloud Shell mở lại thì phải chạy lại 3 dòng `export` đầu.

## Bước 3. Mạng, tường lửa, cổng ra Internet, IP tĩnh

```bash
# Mạng riêng san-net, dải 10.10.0.0/24
gcloud compute networks create san-net --subnet-mode=custom
gcloud compute networks subnets create san-subnet --network=san-net --region=$REGION --range=10.10.0.0/24

# Tường lửa: 4 máy thông nhau; SSH chỉ qua IAP; web 80/443 chỉ vào máy có nhãn san-ingress (san-master)
gcloud compute firewall-rules create san-allow-internal --network=san-net --direction=INGRESS --allow=tcp,udp,icmp --source-ranges=10.10.0.0/24
gcloud compute firewall-rules create san-allow-iap-ssh --network=san-net --direction=INGRESS --allow=tcp:22 --source-ranges=35.235.240.0/20
gcloud compute firewall-rules create san-allow-web --network=san-net --direction=INGRESS --allow=tcp:80,tcp:443 --target-tags=san-ingress --source-ranges=0.0.0.0/0

# Cloud NAT: 3 máy không có IP công khai vẫn ra Internet được (tải image, gọi VNPay, GHN, Gmail)
gcloud compute routers create san-router --network=san-net --region=$REGION
gcloud compute routers nats create san-nat --router=san-router --region=$REGION --auto-allocate-nat-external-ips --nat-all-subnet-ip-ranges

# IP công khai tĩnh cho san-master (tên miền trỏ vào đây)
gcloud compute addresses create san-ip --region=$REGION
gcloud compute addresses describe san-ip --region=$REGION --format='value(address)'
```

Ghi lại IP ở dòng cuối.

## Bước 4. Tạo 4 máy (Ubuntu 24.04)

```bash
# Máy điều khiển, kiêm cửa vào: 2 vCPU, 4 GB, có IP công khai tĩnh
gcloud compute instances create san-master --zone=$ZONE --machine-type=e2-medium \
  --subnet=san-subnet --private-network-ip=10.10.0.10 --address=san-ip --tags=san-ingress \
  --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
  --boot-disk-size=30GB --boot-disk-type=pd-balanced

# 2 máy ứng dụng: 2 vCPU, 8 GB, không có IP công khai
for i in 1 2; do
  gcloud compute instances create san-worker-$i --zone=$ZONE --machine-type=e2-standard-2 \
    --subnet=san-subnet --private-network-ip=10.10.0.1$i --no-address \
    --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
    --boot-disk-size=40GB --boot-disk-type=pd-balanced
done

# Máy dữ liệu: 2 vCPU, 8 GB, thêm ổ dữ liệu 50 GB (xóa máy không xóa ổ này)
gcloud compute instances create san-data --zone=$ZONE --machine-type=e2-standard-2 \
  --subnet=san-subnet --private-network-ip=10.10.0.20 --no-address \
  --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
  --boot-disk-size=30GB --boot-disk-type=pd-balanced \
  --create-disk=name=san-data-disk,size=50GB,type=pd-balanced,device-name=data,auto-delete=no

gcloud compute instances list
```

Kết quả đúng: 4 dòng `RUNNING`, IP nội bộ 10.10.0.10, .11, .12, .20; chỉ `san-master` có EXTERNAL_IP.

## Bước 5. Gắn ổ dữ liệu trên `san-data`

```bash
gcloud compute ssh san-data --zone=$ZONE --tunnel-through-iap
```

Lần đầu `gcloud` hỏi tạo khóa SSH: bấm Enter để đồng ý. Khi đã vào máy `san-data`:

```bash
sudo mkfs.ext4 -m 0 -E lazy_itable_init=0,lazy_journal_init=0,discard /dev/disk/by-id/google-data
sudo mkdir -p /data
echo "UUID=$(sudo blkid -s UUID -o value /dev/disk/by-id/google-data) /data ext4 discard,defaults,nofail 0 2" | sudo tee -a /etc/fstab
sudo mount -a
df -h /data
exit
```

Kết quả đúng: dòng cuối của `df` có `/data` dung lượng khoảng 49G.

## Bước 6. Kiểm tra 4 máy

Chạy trong Cloud Shell (mỗi máy một lần):

```bash
for m in san-master san-worker-1 san-worker-2 san-data; do
  echo "== $m"
  gcloud compute ssh $m --zone=$ZONE --tunnel-through-iap --command="hostname; curl -s -o /dev/null -w 'ra Internet: %{http_code}\n' https://get.k3s.io; timedatectl show -p NTPSynchronized; swapon --show | wc -l"
done
```

Kết quả đúng với mỗi máy: đúng tên máy, `ra Internet: 200`, `NTPSynchronized=yes`, số `0` (không có swap; ảnh Ubuntu của Google mặc định không bật swap).

## Bước 7. Trỏ tên miền

Ở nơi quản lý tên miền của bạn, thêm bản ghi **A**: tên (ví dụ `hkshop`) trỏ vào IP tĩnh ở bước 3. Kiểm tra trong Cloud Shell (thay bằng tên miền của bạn):

```bash
dig +short hkshop.tenmien-cua-ban.vn
```

Kết quả đúng: in ra đúng IP tĩnh (có thể mất vài phút tới vài giờ tùy nhà cung cấp tên miền).

## Gửi lại cho Claude (không có bí mật)

- Kết quả `gcloud compute instances list`.
- Kết quả bước 5 (`df -h /data`) và bước 6.
- Tên miền đầy đủ sẽ dùng cho sàn.
