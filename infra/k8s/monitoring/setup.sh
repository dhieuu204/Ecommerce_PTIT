#!/usr/bin/env bash
# Chuẩn bị bộ theo dõi (tài liệu 20, 21). Chạy trên san-master, ở thư mục ~/hkshop:
#   bash infra/k8s/monitoring/setup.sh
# Lần đầu hỏi 2 mật khẩu (gõ không hiện chữ): đăng nhập Grafana (tài khoản admin) và đường gửi số liệu của k6
# (tài khoản k6). Tạo: Secret grafana (mật khẩu admin, mật khẩu database ngẫu nhiên), Secret prom-write-auth
# (Basic Auth), tài khoản PostgreSQL grafana_ro chỉ được đọc vài bảng (xem dưới).
# Chạy lại thì giữ nguyên mật khẩu đã có và cấp lại quyền đọc cho đủ (cần sau khi chuyển sang cụm pg).
set -euo pipefail
NS=monitoring
kubectl get namespace "$NS" >/dev/null 2>&1 || kubectl create namespace "$NS"
exists() { kubectl -n "$NS" get secret "$1" >/dev/null 2>&1; }

if exists grafana; then
  echo "grafana: đã có Secret, giữ nguyên mật khẩu"
else
  read -rsp 'Mật khẩu đăng nhập Grafana (tài khoản admin, ít nhất 12 ký tự): ' GP && echo
  [ ${#GP} -ge 12 ] || { echo 'Mật khẩu quá ngắn.'; exit 1; }
  kubectl -n "$NS" create secret generic grafana \
    --from-literal=admin-password="$GP" --from-literal=db-password="$(openssl rand -hex 24)"
  unset GP
  echo "grafana: đã tạo Secret"
fi

# Tài khoản chỉ đọc grafana_ro, tạo trên bản chính của cụm pg (bản phụ tự chép theo). Chỉ các bảng cần vẽ, không có
# thông tin người dùng: market_db 4 bảng; user_db, payment_db, approval_db chỉ bảng outbox_events.
PRIMARY=$(kubectl -n san get pod -l cnpg.io/cluster=pg,cnpg.io/instanceRole=primary -o jsonpath='{.items[0].metadata.name}')
[ -n "$PRIMARY" ] || { echo 'Chưa thấy bản chính của cụm pg (bash infra/k8s/data/data-ha.sh status).'; exit 1; }
pg() { kubectl -n san exec -i "$PRIMARY" -c postgres -- psql -q -v ON_ERROR_STOP=1 -U postgres -d "$1"; }
DBP="$(kubectl -n "$NS" get secret grafana -o jsonpath='{.data.db-password}' | base64 -d)"
pg postgres <<EOSQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'grafana_ro') THEN
    CREATE ROLE grafana_ro LOGIN PASSWORD '${DBP}';
  ELSE
    ALTER ROLE grafana_ro WITH LOGIN PASSWORD '${DBP}';
  END IF;
END \$\$;
EOSQL
unset DBP
for db in market_db user_db payment_db approval_db; do
  if [ "$db" = market_db ]; then tables='flash_sale_items, orders, shop_orders, outbox_events'; else tables=outbox_events; fi
  pg "$db" <<EOSQL
GRANT CONNECT ON DATABASE $db TO grafana_ro;
GRANT USAGE ON SCHEMA public TO grafana_ro;
GRANT SELECT ON $tables TO grafana_ro;
EOSQL
done
echo "grafana_ro: đã cấp quyền đọc (market_db 4 bảng, 3 database còn lại bảng outbox_events)"

if exists prom-write-auth; then
  echo "prom-write-auth: đã có, giữ nguyên"
else
  read -rsp 'Mật khẩu cho k6 gửi số liệu (tài khoản k6): ' KP && echo
  [ ${#KP} -ge 12 ] || { echo 'Mật khẩu quá ngắn.'; exit 1; }
  kubectl -n "$NS" create secret generic prom-write-auth --from-literal=users="k6:$(openssl passwd -apr1 "$KP")"
  unset KP
  echo "prom-write-auth: đã tạo (tài khoản k6)"
fi
echo 'Xong. Tiếp theo: kubectl apply -k infra/k8s/monitoring (Grafana đọc lại mật khẩu khi pod chạy lại)'
