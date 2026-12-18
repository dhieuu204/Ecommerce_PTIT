#!/usr/bin/env bash
# Xóa sạch dữ liệu nghiệp vụ trên cụm để nạp lại dữ liệu demo trước buổi bảo vệ (đơn diễn tập, tài khoản thử tải,
# tài khoản người dùng tự đăng ký). Giữ cấu trúc bảng và lịch sử migration nên service không phải chạy lại migration.
# Chạy trên san-master, lúc không ai dùng sàn:
#   bash infra/k8s/data/reset-demo-data.sh          # chỉ in số dòng sẽ xóa, không đổi gì
#   bash infra/k8s/data/reset-demo-data.sh --that   # xóa thật (hỏi lại trước khi xóa)
# Sau đó nạp lại dữ liệu demo theo infra/k8s/README.md mục 5:
#   kubectl -n san delete job seed-demo --ignore-not-found
#   kubectl kustomize infra/k8s/jobs | kubectl -n san apply -f -
# Không đụng: Secret, ảnh trong MinIO, bản sao lưu của CloudNativePG và các bảng trong KEEP bên dưới.
set -euo pipefail
NS=san
k() { kubectl -n "$NS" "$@"; }
P=$(k get pod -l cnpg.io/cluster=pg,cnpg.io/instanceRole=primary -o jsonpath='{.items[0].metadata.name}')
[ -n "$P" ] || { echo "Không tìm thấy bản chính của PostgreSQL (cnpg cluster pg) trong namespace $NS."; exit 1; }
sql() { k exec -i "$P" -c postgres -- psql -X -At -v ON_ERROR_STOP=1 -U postgres -d "$1" -c "$2"; }

# Bảng giữ lại: lịch sử migration, cấu hình chính sách, địa giới hành chính lấy từ GHN (service chỉ tự tải lại
# khi khởi động), banner, trang nội dung, thông tin sàn do quản trị viên đặt trên web. Khối trang chủ (page_sections)
# bị xóa theo gian hàng nên trang chủ về bố cục mặc định.
KEEP="'_prisma_migrations','settings','provinces','districts','wards','banners','pages','site_contents'"
DBS="user_db market_db payment_db approval_db"

echo "Bản chính PostgreSQL: $P"
for db in $DBS; do
  echo "== $db"
  sql "$db" "SELECT relname || ': ' || n_live_tup FROM pg_stat_user_tables
             WHERE schemaname = 'public' AND relname NOT IN ($KEEP) AND n_live_tup > 0 ORDER BY relname" | sed 's/^/   /'
done

if [ "${1:-}" != "--that" ]; then
  echo
  echo "Chưa xóa gì. Chạy lại với --that để xóa thật."
  exit 0
fi

read -r -p "Xóa toàn bộ dữ liệu nghiệp vụ của 4 database trên? Gõ XOA để tiếp tục: " ok
[ "$ok" = "XOA" ] || { echo "Đã hủy."; exit 1; }

for db in $DBS; do
  tables=$(sql "$db" "SELECT string_agg(format('%I', tablename), ', ') FROM pg_tables
                      WHERE schemaname = 'public' AND tablename NOT IN ($KEEP)")
  [ -n "$tables" ] || continue
  sql "$db" "TRUNCATE $tables RESTART IDENTITY CASCADE"
  # Việc hẹn giờ còn trỏ tới đơn đã xóa: bỏ; lịch chạy định kỳ (pgboss.schedule) giữ nguyên
  sql "$db" "DO \$\$ BEGIN IF to_regclass('pgboss.job') IS NOT NULL THEN DELETE FROM pgboss.job; END IF; END \$\$"
  echo "Đã xóa dữ liệu $db"
done

# Sự kiện còn nằm trong hàng đợi trỏ tới dữ liệu đã xóa: dọn hết
for q in $(k exec rabbitmq-ha-0 -c rabbitmq -- rabbitmqctl -q list_queues name --no-table-headers 2>/dev/null); do
  k exec rabbitmq-ha-0 -c rabbitmq -- rabbitmqctl -q purge_queue "$q" >/dev/null
done
echo "Đã dọn hàng đợi RabbitMQ"

echo "Xong. Nạp lại dữ liệu demo theo infra/k8s/README.md mục 5."
