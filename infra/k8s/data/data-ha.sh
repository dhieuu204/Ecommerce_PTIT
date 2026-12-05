#!/usr/bin/env bash
# Tầng dữ liệu nhiều bản trên 3 máy dữ liệu (tài liệu 21, 25): PostgreSQL 3 bản (CloudNativePG), RabbitMQ 3 nút,
# MinIO 3 nút. Chạy trên san-master, ở thư mục ~/hkshop:
#
#   bash infra/k8s/data/data-ha.sh check     # kiểm điều kiện trước khi chuyển (không đổi gì)
#   bash infra/k8s/data/data-ha.sh secrets   # Secret pg-superuser, pg-<service> từ Secret postgres; khóa Erlang RabbitMQ
#   bash infra/k8s/data/data-ha.sh dirs      # tạo thư mục dữ liệu PostgreSQL trên 3 máy dữ liệu
#   bash infra/k8s/data/data-ha.sh migrate   # MỘT lần bảo trì: chuyển RabbitMQ, ảnh, 4 database sang bản mới, bật lại sàn
#   bash infra/k8s/data/data-ha.sh status    # PostgreSQL bản nào chính, RabbitMQ mấy nút, MinIO mấy nút
#   bash infra/k8s/data/data-ha.sh harden    # chặn tài khoản lạ vào 4 database (migrate đã tự gọi)
#   bash infra/k8s/data/data-ha.sh retire    # tắt postgres-0, rabbitmq-0, minio-0 cũ (chỉ khi sàn chạy ổn vài ngày)
#
# migrate dừng sàn khoảng 10–15 phút: tắt 4 service; hàng đợi RabbitMQ cũ phải trống (còn tin là dừng, không mất tin);
# dựng RabbitMQ, MinIO, PostgreSQL mới; chép ảnh (so số file và dung lượng); chép từng database (so số dòng mọi bảng).
# Lệch bất kỳ chỗ nào là dừng, sàn vẫn tắt và chưa trỏ sang bản mới; in lệnh quay lui. Bản cũ giữ nguyên.
# Không in mật khẩu ra màn hình.
set -euo pipefail
NS=san
DBS="user_db market_db payment_db approval_db"
SERVICES="user-service marketplace-service payment-service approval-service"
DATA_NODES="san-data san-data-2 san-data-3"
k() { kubectl -n "$NS" "$@"; }
say() { printf '\n== %s\n' "$*"; }
die() { printf '\nDỪNG: %s\n' "$*" >&2; exit 1; }
ROLLBACK='Quay lui: kubectl -n san apply -f infra/k8s/data/rabbitmq-old.yaml -f infra/k8s/data/minio-old.yaml && kubectl -n san scale deployment user-service payment-service approval-service marketplace-service --replicas=2 (cụm cũ chưa trỏ pg-rw nên vẫn dùng postgres-0)'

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
  # Khóa Erlang chung của 3 nút RabbitMQ: tự sinh một lần, giữ nguyên khi chạy lại (đổi là các nút không nhận nhau)
  k get secret rabbitmq >/dev/null 2>&1 || die 'chưa có Secret rabbitmq (chạy secrets/create-secrets.sh trước)'
  if [ -z "$(k get secret rabbitmq -o jsonpath='{.data.erlang-cookie}')" ]; then
    k patch secret rabbitmq -p "{\"stringData\":{\"erlang-cookie\":\"$(openssl rand -hex 32)\"}}" >/dev/null
    echo 'rabbitmq: đã thêm khóa erlang-cookie'
  else
    echo 'rabbitmq: đã có khóa erlang-cookie, giữ nguyên'
  fi
}

# Thư mục dữ liệu PostgreSQL trên từng máy phải thuộc tài khoản postgres (số 26) của image CloudNativePG; ổ hostPath
# không tự đổi chủ, nên chạy một pod ngắn (quyền root) trên từng máy để tạo và giao thư mục. Chạy lại không sao.
# (RabbitMQ và MinIO tự giao thư mục khi khởi động.)
cmd_dirs() {
  for node in $DATA_NODES; do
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
      command: ['sh', '-c', 'mkdir -p /host/pg && chown 26:26 /host/pg && chmod 700 /host/pg']
      volumeMounts: [{ name: root, mountPath: /host }]
  volumes: [{ name: root, hostPath: { path: /data, type: DirectoryOrCreate } }]
EOF
    k wait --for=jsonpath='{.status.phase}'=Succeeded pod/"$pod" --timeout=120s >/dev/null ||
      die "không tạo được /data/pg trên $node (xem: kubectl -n san logs $pod)"
    k delete pod "$pod" >/dev/null
    echo "$node: /data/pg sẵn sàng"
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

wait_ready() { # mô tả, lệnh in "số sẵn sàng", số cần, số giây tối đa
  local what=$1 cmd=$2 want=$3 secs=$4 got=0
  for _ in $(seq 1 $((secs / 5))); do
    got=$(eval "$cmd" 2>/dev/null || echo 0)
    [ "${got:-0}" = "$want" ] && { echo "$what: $got/$want sẵn sàng"; return; }
    sleep 5
  done
  die "$what chưa đủ $want bản sẵn sàng sau $secs giây (đang $got). $ROLLBACK"
}
pg_ready() { k get cluster pg -o jsonpath='{.status.readyInstances}'; }
sts_ready() { k get statefulset "$1" -o jsonpath='{.status.readyReplicas}'; }
# Số nút đang chạy trong cụm RabbitMQ mới (theo chính RabbitMQ, không theo Kubernetes)
rabbit_running() {
  k exec rabbitmq-ha-0 -c rabbitmq -- rabbitmqctl -q cluster_status --formatter json |
    grep -o '"running_nodes":\[[^]]*\]' | grep -o 'rabbit@' | wc -l | tr -d ' '
}

cmd_check() {
  local ok=1
  say 'Kiểm điều kiện trước khi chuyển'
  for n in $DATA_NODES; do
    if [ "$(kubectl get node "$n" -o jsonpath='{.metadata.labels.hkshop/role}' 2>/dev/null)" = data ]; then
      echo "máy $n: có, nhãn data"
    else echo "máy $n: THIẾU hoặc chưa gắn nhãn hkshop/role=data"; ok=0; fi
  done
  if kubectl get crd clusters.postgresql.cnpg.io >/dev/null 2>&1; then echo 'operator CloudNativePG: đã cài'; else
    echo 'operator CloudNativePG: CHƯA cài (xem đầu file data/postgres-ha.yaml)'; ok=0; fi
  for p in postgres-0 rabbitmq-0 minio-0; do
    if [ "$(k get pod "$p" -o jsonpath='{.status.phase}' 2>/dev/null)" = Running ]; then echo "bản cũ $p: đang chạy"; else
      echo "bản cũ $p: KHÔNG chạy (cần để chép dữ liệu)"; ok=0; fi
  done
  if grep -q 'pg-rw:5432' infra/k8s/apps/user-service.yaml && grep -q 'rabbitmq-ha' infra/k8s/data/rabbitmq.yaml; then
    echo 'thư mục code: đúng bản mới'; else echo 'thư mục code: CHƯA phải bản mới (git pull)'; ok=0; fi
  if kubectl -n argocd get application hkshop >/dev/null 2>&1; then
    echo 'Argo CD: ĐÃ cài (phải chuyển dữ liệu trước rồi mới cài Argo CD)'; ok=0
  else echo 'Argo CD: chưa cài (đúng thứ tự)'; fi
  [ "$ok" = 1 ] && echo 'ĐẠT: đủ điều kiện chạy migrate.' || die 'chưa đủ điều kiện, sửa các dòng trên rồi chạy lại.'
}

cmd_migrate() {
  cmd_check
  cmd_secrets
  cmd_dirs

  say 'Dựng PostgreSQL 3 bản (sàn vẫn chạy trên bản cũ trong lúc này)'
  k apply -f infra/k8s/data/postgres-ha.yaml >/dev/null
  wait_ready 'PostgreSQL' pg_ready 3 900
  for db in $DBS; do
    for _ in $(seq 1 30); do
      [ "$(psql_new -d postgres -c "SELECT count(*) FROM pg_database WHERE datname = '$db'")" = 1 ] && break
      sleep 2
    done
  done

  say 'Tắt 4 service (sàn tạm dừng)'
  for s in $SERVICES; do k scale deployment "$s" --replicas=0 >/dev/null; done
  for s in $SERVICES; do k wait --for=delete pod -l app="$s" --timeout=120s >/dev/null 2>&1 || true; done
  echo "Đã tắt. $ROLLBACK"

  say 'RabbitMQ cũ: hàng đợi phải trống (sự kiện chưa gửi vẫn nằm an toàn trong bảng outbox)'
  local left
  left=$(k exec rabbitmq-0 -- rabbitmqctl -q list_queues name messages | awk '$2 ~ /^[0-9]+$/ && $2 > 0')
  if [ -n "$left" ]; then
    echo "$left"
    die "các hàng đợi trên còn tin. Bật lại service cho xử lý hết (hoặc xử lý hàng lỗi .dlq ở trang Sức khỏe hệ thống) rồi chạy lại. $ROLLBACK"
  fi
  echo 'Trống.'

  say 'Dựng RabbitMQ 3 nút và MinIO 3 nút'
  k apply -f infra/k8s/data/data-volumes.yaml -f infra/k8s/data/rabbitmq.yaml -f infra/k8s/data/minio.yaml >/dev/null
  wait_ready 'RabbitMQ (pod)' 'sts_ready rabbitmq-ha' 3 600
  wait_ready 'RabbitMQ (cụm)' rabbit_running 3 300
  wait_ready 'MinIO' 'sts_ready minio-ha' 3 600

  say 'Chép ảnh từ MinIO cũ sang MinIO mới'
  # Service tạm trỏ vào minio-0 cũ (Service "minio" đã trỏ sang bản mới)
  k apply -f - >/dev/null <<'EOF'
apiVersion: v1
kind: Service
metadata: { name: minio-old }
spec:
  selector: { app: minio }
  ports: [{ port: 9000, targetPort: 9000 }]
EOF
  k delete job minio-copy --ignore-not-found >/dev/null
  k apply -f - >/dev/null <<'EOF'
apiVersion: batch/v1
kind: Job
metadata: { name: minio-copy }
spec:
  backoffLimit: 0
  template:
    metadata: { labels: { app: minio-copy } }
    spec:
      restartPolicy: Never
      containers:
        - name: rclone
          image: rclone/rclone:1.71
          env:
            - { name: RCLONE_CONFIG, value: /dev/null }
            - { name: RCLONE_CONFIG_OLD_TYPE, value: s3 }
            - { name: RCLONE_CONFIG_OLD_PROVIDER, value: Minio }
            - { name: RCLONE_CONFIG_OLD_ENDPOINT, value: 'http://minio-old:9000' }
            - name: RCLONE_CONFIG_OLD_ACCESS_KEY_ID
              valueFrom: { secretKeyRef: { name: minio, key: access-key } }
            - name: RCLONE_CONFIG_OLD_SECRET_ACCESS_KEY
              valueFrom: { secretKeyRef: { name: minio, key: secret-key } }
            - { name: RCLONE_CONFIG_NEW_TYPE, value: s3 }
            - { name: RCLONE_CONFIG_NEW_PROVIDER, value: Minio }
            - { name: RCLONE_CONFIG_NEW_ENDPOINT, value: 'http://minio:9000' }
            - name: RCLONE_CONFIG_NEW_ACCESS_KEY_ID
              valueFrom: { secretKeyRef: { name: minio, key: access-key } }
            - name: RCLONE_CONFIG_NEW_SECRET_ACCESS_KEY
              valueFrom: { secretKeyRef: { name: minio, key: secret-key } }
          command:
            - sh
            - -c
            - |
              set -e
              rclone sync old: new: --transfers 8 --checkers 16
              OLD=$(rclone size old: --json); NEW=$(rclone size new: --json)
              echo "CU $OLD"; echo "MOI $NEW"
              [ "$OLD" = "$NEW" ] || { echo 'LECH'; exit 1; }
EOF
  if ! k wait --for=condition=complete job/minio-copy --timeout=1800s >/dev/null 2>&1; then
    k logs job/minio-copy | tail -5
    die "chép ảnh lỗi hoặc lệch (log ở trên). $ROLLBACK"
  fi
  k logs job/minio-copy | grep -E '^(CU|MOI) ' | sed 's/^CU/Cũ:/; s/^MOI/Mới:/'

  say 'Đặt quyền đọc công khai cho bucket ảnh (chép file không chép quyền của bucket), thử tải một ảnh không đăng nhập'
  # Dùng image marketplace đang chạy (có sẵn node và thư viện MinIO), không phụ thuộc bản code của service
  local img
  img=$(k get deployment marketplace-service -o jsonpath='{.spec.template.spec.containers[0].image}')
  k delete job minio-policy --ignore-not-found >/dev/null
  k apply -f - >/dev/null <<EOF
apiVersion: batch/v1
kind: Job
metadata: { name: minio-policy }
spec:
  backoffLimit: 0
  template:
    metadata: { labels: { app: minio-copy } }
    spec:
      restartPolicy: Never
      containers:
        - name: policy
          image: $img
          workingDir: /app
          env:
            - name: AK
              valueFrom: { secretKeyRef: { name: minio, key: access-key } }
            - name: SK
              valueFrom: { secretKeyRef: { name: minio, key: secret-key } }
          command:
            - node
            - -e
            - |
              const { Client } = require('minio');
              const c = new Client({ endPoint: 'minio', port: 9000, useSSL: false, accessKey: process.env.AK, secretKey: process.env.SK });
              const b = 'san-public';
              (async () => {
                if (!(await c.bucketExists(b))) await c.makeBucket(b);
                await c.setBucketPolicy(b, JSON.stringify({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: { AWS: ['*'] }, Action: ['s3:GetObject'], Resource: ['arn:aws:s3:::' + b + '/*'] }] }));
                const name = await new Promise((res, rej) => { const s = c.listObjectsV2(b, '', true); s.on('data', (o) => { s.destroy(); res(o.name); }); s.on('error', rej); s.on('end', () => res(null)); });
                if (!name) { console.log('ANDANH bucket-trong'); return; }
                const r = await fetch('http://minio:9000/' + b + '/' + encodeURI(name));
                console.log('ANDANH ' + r.status);
                if (r.status !== 200) process.exit(1);
              })().catch((e) => { console.error(e.message); process.exit(1); });
EOF
  if ! k wait --for=condition=complete job/minio-policy --timeout=300s >/dev/null 2>&1; then
    k logs job/minio-policy | tail -5
    die "chưa đặt được quyền đọc công khai cho bucket ảnh (log ở trên). $ROLLBACK"
  fi
  echo "Tải ảnh không đăng nhập: $(k logs job/minio-policy | grep '^ANDANH' | cut -d' ' -f2)"

  for db in $DBS; do
    say "Chép $db"
    tables=$(psql_new -d "$db" -c "SELECT count(*) FROM pg_tables WHERE schemaname IN ('public', 'pgboss')")
    if [ "$tables" != 0 ]; then
      if [ "$(counts old "$db")" = "$(counts new "$db")" ]; then echo 'Đã chép ở lần chạy trước, số dòng khớp, bỏ qua.'; continue; fi
      die "$db ở bản mới đã có $tables bảng nhưng số dòng khác bản cũ. $ROLLBACK"
    fi
    # Giữ nguyên chủ sở hữu bảng (tài khoản service), bỏ quyền cấp lẻ; lỗi là hủy cả database này
    k exec postgres-0 -- pg_dump -U postgres -Fc --no-acl -d "$db" |
      k exec -i "$(primary)" -c postgres -- pg_restore -U postgres -d "$db" --no-acl --exit-on-error --single-transaction
    if [ "$(counts old "$db")" != "$(counts new "$db")" ]; then
      diff <(counts old "$db") <(counts new "$db") || true
      die "$db: số dòng bản mới khác bản cũ. $ROLLBACK"
    fi
    echo "Khớp: $(counts new "$db" | wc -l) bảng, $(counts new "$db" | awk '{s+=$2} END {print s}') dòng"
  done
  cmd_harden

  say 'Bật sàn trên tầng dữ liệu mới'
  kubectl apply -k infra/k8s >/dev/null
  k scale deployment marketplace-service --replicas=2 >/dev/null
  for s in $SERVICES; do k rollout status deployment "$s" --timeout=300s; done

  say 'Kiểm sau khi bật'
  local url code
  url=$(psql_new -d market_db -c "SELECT url FROM product_images LIMIT 1")
  for _ in $(seq 1 12); do
    code=$(curl -s -o /dev/null -w '%{http_code}' -m 10 "$url") || true
    [ "$code" = 200 ] && break
    sleep 5
  done
  echo "Ảnh sản phẩm qua tên miền công khai: $code"
  local quorum classic
  sleep 10 # service khai báo hàng đợi ngay sau khi kết nối RabbitMQ
  quorum=$(k exec rabbitmq-ha-0 -c rabbitmq -- rabbitmqctl -q list_queues name type 2>/dev/null | awk '$2 == "quorum"' | wc -l | tr -d ' ')
  classic=$(k exec rabbitmq-ha-0 -c rabbitmq -- rabbitmqctl -q list_queues name type 2>/dev/null | awk '$2 == "classic"' | wc -l | tr -d ' ')
  echo "Hàng đợi: $quorum quorum, $classic kiểu cũ"
  if [ "$classic" != 0 ]; then
    echo 'CẢNH BÁO: còn hàng đợi kiểu cũ (chỉ nằm trên 1 nút): image đang chạy chưa có code hàng đợi quorum (HA-02).'
    echo 'Đổi tag image sang bản có HA-02 rồi khởi động lại 4 service: hàng trống tự đổi sang quorum, không mất tin.'
  fi
  cmd_status
  echo
  echo 'Bản cũ postgres-0, rabbitmq-0, minio-0 vẫn còn để quay lui. Dùng ổn vài ngày rồi: bash infra/k8s/data/data-ha.sh retire'
}

cmd_status() {
  say 'PostgreSQL'
  k get cluster pg
  k get pods -l cnpg.io/cluster=pg -o wide --sort-by=.metadata.name | awk '{print $1, $2, $3, $7}'
  local p
  p=$(primary)
  if [ -n "$p" ]; then
    echo "Bản chính: $p"
    psql_new -d postgres -F ' | ' -c "SELECT application_name AS ban_phu, state, sync_state, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn)) AS cham FROM pg_stat_replication" |
      sed 's/^/Bản phụ: /'
  else echo 'Chưa có bản chính.'; fi
  say 'RabbitMQ'
  k get pods -l app=rabbitmq-ha -o wide --no-headers 2>/dev/null | awk '{print $1, $2, $3, $7}'
  echo "Nút đang chạy trong cụm: $(rabbit_running 2>/dev/null || echo '?')/3"
  say 'MinIO'
  k get pods -l app=minio-ha -o wide --no-headers 2>/dev/null | awk '{print $1, $2, $3, $7}'
}

cmd_retire() {
  [ -n "$(primary)" ] || die 'cụm pg chưa có bản chính, không tắt bản cũ'
  [ "$(sts_ready rabbitmq-ha)" = 3 ] && [ "$(sts_ready minio-ha)" = 3 ] || die 'RabbitMQ hoặc MinIO mới chưa đủ 3 nút, không tắt bản cũ'
  k scale statefulset postgres rabbitmq minio --replicas=0
  k delete service minio-old --ignore-not-found
  k delete job minio-copy minio-policy --ignore-not-found
  echo 'Đã tắt bản cũ. Dữ liệu cũ vẫn ở /data/postgres, /data/rabbitmq, /data/minio trên san-data (xóa tay khi chắc chắn không cần).'
}

case "${1:-}" in
  check) cmd_check ;;
  secrets) cmd_secrets ;;
  dirs) cmd_dirs ;;
  harden) cmd_harden ;;
  migrate) cmd_migrate ;;
  status) cmd_status ;;
  retire) cmd_retire ;;
  *) sed -n '2,17p' "$0"; exit 1 ;;
esac
