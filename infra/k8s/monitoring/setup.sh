#!/usr/bin/env bash
# Chuẩn bị bộ theo dõi (tài liệu 20). Chạy một lần trên san-master, ở thư mục ~/hkshop:
#   bash infra/k8s/monitoring/setup.sh
# Hỏi 2 mật khẩu (gõ không hiện chữ): đăng nhập Grafana (tài khoản admin) và đường gửi số liệu của k6 (tài khoản k6).
# Tạo: Secret grafana (mật khẩu admin, mật khẩu database ngẫu nhiên), Secret prom-write-auth (Basic Auth),
# tài khoản PostgreSQL grafana_ro chỉ được đọc 4 bảng của market_db. Chạy lại thì giữ nguyên thứ đã có.
set -euo pipefail
NS=monitoring
kubectl get namespace "$NS" >/dev/null 2>&1 || kubectl create namespace "$NS"
exists() { kubectl -n "$NS" get secret "$1" >/dev/null 2>&1; }

if exists grafana; then
  echo "grafana: đã có, giữ nguyên"
else
  read -rsp 'Mật khẩu đăng nhập Grafana (tài khoản admin, ít nhất 12 ký tự): ' GP && echo
  [ ${#GP} -ge 12 ] || { echo 'Mật khẩu quá ngắn.'; exit 1; }
  DBP="$(openssl rand -hex 24)"
  kubectl -n "$NS" create secret generic grafana --from-literal=admin-password="$GP" --from-literal=db-password="$DBP"
  unset GP
  # Tài khoản chỉ đọc cho Grafana: chỉ 4 bảng cần vẽ, không có thông tin người dùng
  kubectl -n san exec -i postgres-0 -- psql -v ON_ERROR_STOP=1 -U postgres -d market_db <<EOSQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'grafana_ro') THEN
    CREATE ROLE grafana_ro LOGIN PASSWORD '${DBP}';
  ELSE
    ALTER ROLE grafana_ro WITH LOGIN PASSWORD '${DBP}';
  END IF;
END \$\$;
GRANT CONNECT ON DATABASE market_db TO grafana_ro;
GRANT USAGE ON SCHEMA public TO grafana_ro;
GRANT SELECT ON flash_sale_items, orders, shop_orders, outbox_events TO grafana_ro;
EOSQL
  unset DBP
  echo "grafana: đã tạo Secret và tài khoản database chỉ đọc grafana_ro"
fi

if exists prom-write-auth; then
  echo "prom-write-auth: đã có, giữ nguyên"
else
  read -rsp 'Mật khẩu cho k6 gửi số liệu (tài khoản k6): ' KP && echo
  [ ${#KP} -ge 12 ] || { echo 'Mật khẩu quá ngắn.'; exit 1; }
  kubectl -n "$NS" create secret generic prom-write-auth --from-literal=users="k6:$(openssl passwd -apr1 "$KP")"
  unset KP
  echo "prom-write-auth: đã tạo (tài khoản k6)"
fi
echo 'Xong. Tiếp theo: kubectl apply -k infra/k8s/monitoring'
