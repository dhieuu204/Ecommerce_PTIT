#!/usr/bin/env bash
# PostgreSQL 2 bản bằng CloudNativePG (tài liệu 21). Chạy trên san-master, ở thư mục ~/hkshop:
#
#   bash infra/k8s/data/pg-ha.sh secrets   # tạo Secret pg-superuser, pg-<service> từ Secret postgres có sẵn
#   bash infra/k8s/data/pg-ha.sh dirs      # tạo thư mục dữ liệu trên san-data, san-worker-1, san-worker-2
#   bash infra/k8s/data/pg-ha.sh migrate   # chuyển dữ liệu từ postgres-0 (bản cũ) sang cụm pg, rồi bật lại sàn
#   bash infra/k8s/data/pg-ha.sh status    # bản nào là bản chính, bản phụ theo kịp chưa
#   bash infra/k8s/data/pg-ha.sh harden    # chặn tài khoản lạ vào 4 database (migrate đã tự gọi)
#   bash infra/k8s/data/pg-ha.sh retire    # tắt postgres-0 cũ (chỉ làm sau khi sàn chạy ổn trên cụm pg)
#
# migrate dừng sàn khoảng 2–5 phút: tắt 4 service, chép từng database bằng pg_dump/pg_restore, so số dòng của mọi
# bảng giữa bản cũ và bản mới, lệch một bảng là dừng và không bật sàn sang bản mới. Bản cũ giữ nguyên để quay lui.
# Không in mật khẩu ra màn hình.
set -euo pipefail
NS=san
DBS="user_db market_db payment_db approval_db"
SERVICES="user-service marketplace-service payment-service approval-service"
k() { kubectl -n "$NS" "$@"; }
say() { printf '\n== %s\n' "$*"; }
die() { printf '\nDỪNG: %s\n' "$*" >&2; exit 1; }

primary() {
  k get pod -l cnpg.io/cluster=pg,cnpg.io/instanceRole=primary -o jsonpath='{.items[0].metadata.name}' 2>/dev/null
}
# psql vào bản chính bằng tài khoản postgres (đăng nhập cục bộ trong pod, không cần mật khẩu)
psql_new() { k exec -i "$(primary)" -c postgres -- psql -v ON_ERROR_STOP=1 -At -U postgres "$@"; }
psql_old() { k exec -i postgres-0 -- psql -v ON_ERROR_STOP=1 -At -U postgres "$@"; }

secret_value() { k get secret postgres -o jsonpath="{.data.$1}" | base64 -d; }
basic_auth() { # tên Secret, tên tài khoản, khóa mật khẩu trong Secret postgres
  k create secret generic "$1" --type=kubernetes.io/basic-auth \
    --from-literal=username="$2" --from-literal=password="$(secret_value "$3")" \
    --dry-run=client -o yaml | kubectl label --local -f - cnpg.io/reload=true -o yaml | k apply -f - >/dev/null
  echo "$1: đã tạo/cập nhật (tài khoản $2)"
}

cmd_secrets() {
  k get secret postgres >/dev/null 2>&1 || die 'chưa có Secret postgres (chạy secrets/create-secrets.sh trước)'
  basic_auth pg-superuser postgres superuser-password
  basic_auth pg-user-svc user_svc user-svc-password
  basic_auth pg-marketplace-svc marketplace_svc marketplace-svc-password
  basic_auth pg-payment-svc payment_svc payment-svc-password
  basic_auth pg-approval-svc approval_svc approval-svc-password
}

# Thư mục dữ liệu trên từng máy phải thuộc tài khoản postgres (số 26) của image CloudNativePG; ổ hostPath không tự
# đổi chủ, nên chạy một pod ngắn (quyền root) trên từng máy để tạo và giao thư mục. Chạy lại không sao.
PG_DIRS="san-data:/data/pg san-worker-1:/var/lib/hkshop/pg san-worker-2:/var/lib/hkshop/pg"
cmd_dirs() {
  for item in $PG_DIRS; do
    node=${item%%:*} dir=${item#*:}
    pod="pg-dir-$node"
    k delete pod "$pod" --ignore-not-found >/dev/null
    k apply -f - >/dev/null <<EOF
apiVersion: v1
kind: Pod
metadata: { name: $pod }
spec:
  nodeName: $node
  restartPolicy: Never
  tolerations: [{ operator: Exists }]
  containers:
    - name: mkdir
      image: busybox:1.36
      command: ['sh', '-c', 'mkdir -p /host$dir && chown 26:26 /host$dir && chmod 700 /host$dir']
      volumeMounts: [{ name: root, mountPath: /host$(dirname "$dir") }]
  volumes: [{ name: root, hostPath: { path: $(dirname "$dir") , type: DirectoryOrCreate } }]
EOF
    k wait --for=jsonpath='{.status.phase}'=Succeeded pod/"$pod" --timeout=120s >/dev/null ||
      die "không tạo được $dir trên $node (xem: kubectl -n san logs $pod)"
    k delete pod "$pod" >/dev/null
    echo "$node: $dir sẵn sàng"
  done
}

cmd_harden() {
  for db in $DBS; do psql_new -d postgres -c "REVOKE CONNECT ON DATABASE $db FROM PUBLIC" >/dev/null; done
  echo 'Đã chặn tài khoản lạ: mỗi database chỉ chủ của nó (và tài khoản được cấp riêng) vào được.'
}

# Số dòng từng bảng (schema public và pgboss), sắp theo tên bảng
COUNT_SQL="SELECT string_agg(format('SELECT %L AS t, count(*) FROM %I.%I', schemaname || '.' || tablename, schemaname, tablename), ' UNION ALL ' ORDER BY schemaname, tablename) || ' ORDER BY 1' FROM pg_tables WHERE schemaname IN ('public', 'pgboss')"
counts() { # old|new db
  local q
  q=$("psql_$1" -d "$2" -c "$COUNT_SQL")
  [ -z "$q" ] && return 0
  "psql_$1" -d "$2" -F ' ' -c "$q"
}

wait_cluster() {
  say 'Chờ cụm pg sẵn sàng (2 bản)'
  for _ in $(seq 1 90); do
    ready=$(k get cluster pg -o jsonpath='{.status.readyInstances}' 2>/dev/null || true)
    [ "${ready:-0}" = 2 ] && [ -n "$(primary)" ] && { echo "Sẵn sàng, bản chính: $(primary)"; return; }
    sleep 5
  done
  die 'cụm pg chưa đủ 2 bản sẵn sàng sau 7,5 phút (xem: kubectl -n san get pods -l cnpg.io/cluster=pg)'
}

cmd_migrate() {
  say 'Kiểm tra trước khi chuyển'
  kubectl get crd clusters.postgresql.cnpg.io >/dev/null 2>&1 || die 'chưa cài operator CloudNativePG (xem đầu file data/postgres-ha.yaml)'
  k get pod postgres-0 >/dev/null 2>&1 || die 'không thấy postgres-0 (bản cũ) để chép dữ liệu'
  grep -q 'pg-rw:5432' infra/k8s/apps/user-service.yaml || die 'thư mục hiện tại chưa phải bản có cụm pg (chạy ở ~/hkshop sau git pull)'
  # Thứ tự đúng là chuyển database trước rồi mới cài Argo CD; đã cài thì Argo CD sẽ bật lại 4 service đang cố tắt
  if kubectl -n argocd get application hkshop >/dev/null 2>&1; then
    die 'Argo CD đang quản lý sàn: chạy bash infra/k8s/argocd/argocd.sh selfheal off trước, xong migrate thì selfheal on'
  fi
  cmd_secrets
  cmd_dirs
  k apply -f infra/k8s/data/postgres-ha.yaml >/dev/null
  wait_cluster
  for db in $DBS; do
    for _ in $(seq 1 30); do
      [ "$(psql_new -d postgres -c "SELECT count(*) FROM pg_database WHERE datname = '$db'")" = 1 ] && break
      sleep 2
    done
  done

  say 'Tắt 4 service (sàn tạm dừng)'
  for s in $SERVICES; do k scale deployment "$s" --replicas=0 >/dev/null; done
  for s in $SERVICES; do k wait --for=delete pod -l app="$s" --timeout=120s >/dev/null 2>&1 || true; done
  echo 'Đã tắt. Quay lui nếu cần: kubectl -n san scale deployment user-service payment-service approval-service marketplace-service --replicas=2'

  for db in $DBS; do
    say "Chép $db"
    tables=$(psql_new -d "$db" -c "SELECT count(*) FROM pg_tables WHERE schemaname IN ('public', 'pgboss')")
    if [ "$tables" != 0 ]; then
      if [ "$(counts old "$db")" = "$(counts new "$db")" ]; then echo 'Đã chép ở lần chạy trước, số dòng khớp, bỏ qua.'; continue; fi
      die "$db ở bản mới đã có $tables bảng nhưng số dòng khác bản cũ. Sàn vẫn đang tắt; quay lui bằng lệnh ở trên."
    fi
    # Giữ nguyên chủ sở hữu bảng (tài khoản service), bỏ quyền cấp lẻ; lỗi là hủy cả database này
    k exec postgres-0 -- pg_dump -U postgres -Fc --no-acl -d "$db" |
      k exec -i "$(primary)" -c postgres -- pg_restore -U postgres -d "$db" --no-acl --exit-on-error --single-transaction
    if [ "$(counts old "$db")" != "$(counts new "$db")" ]; then
      diff <(counts old "$db") <(counts new "$db") || true
      die "$db: số dòng bản mới khác bản cũ. Sàn vẫn đang tắt; quay lui bằng lệnh ở trên."
    fi
    echo "Khớp: $(counts new "$db" | wc -l) bảng, $(counts new "$db" | awk '{s+=$2} END {print s}') dòng"
  done
  cmd_harden

  say 'Bật sàn trên cụm pg'
  kubectl apply -k infra/k8s >/dev/null
  k scale deployment marketplace-service --replicas=2 >/dev/null
  for s in $SERVICES; do k rollout status deployment "$s" --timeout=300s; done
  say 'Xong'
  cmd_status
  echo
  echo 'Bản cũ postgres-0 vẫn chạy để quay lui. Dùng ổn vài ngày rồi: bash infra/k8s/data/pg-ha.sh retire'
}

cmd_status() {
  k get cluster pg
  k get pods -l cnpg.io/cluster=pg -o wide --sort-by=.metadata.name
  local p
  p=$(primary)
  [ -n "$p" ] || { echo 'Chưa có bản chính.'; return; }
  echo "Bản chính: $p"
  psql_new -d postgres -F ' | ' -c "SELECT application_name AS ban_phu, state, sync_state, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn)) AS cham FROM pg_stat_replication" |
    sed 's/^/Bản phụ: /'
}

cmd_retire() {
  [ -n "$(primary)" ] || die 'cụm pg chưa có bản chính, không tắt bản cũ'
  k scale statefulset postgres --replicas=0
  echo 'Đã tắt postgres-0. Dữ liệu cũ vẫn ở /data/postgres trên san-data (xóa tay khi chắc chắn không cần).'
}

case "${1:-}" in
  secrets) cmd_secrets ;;
  dirs) cmd_dirs ;;
  harden) cmd_harden ;;
  migrate) cmd_migrate ;;
  status) cmd_status ;;
  retire) cmd_retire ;;
  *) sed -n '2,14p' "$0"; exit 1 ;;
esac
