#!/usr/bin/env bash
# Diễn tập sự cố (tài liệu 21, 25). Chạy trên san-master, ở thư mục ~/hkshop. Mở song song bảng Grafana
# "HK Shop: diễn tập sự cố" (https://hktech.space/grafana) và bài tải load-test/drill.js (Cloud Shell hoặc laptop).
#
#   bash infra/k8s/drill/drill.sh start    # ghi mốc bắt đầu (verify chỉ xét đơn đặt sau mốc này)
#   bash infra/k8s/drill/drill.sh a        # A. xóa một pod marketplace giữa lúc có khách
#   bash infra/k8s/drill/drill.sh b [giây] # B. tắt RabbitMQ (mặc định 120 giây) rồi bật lại
#   bash infra/k8s/drill/drill.sh c [máy]  # C. tắt hẳn một máy (mặc định san-worker-2; gõ lệnh gcloud ở Cloud Shell)
#                                          #    E: c san-data   (máy dữ liệu: PostgreSQL/RabbitMQ/MinIO còn 2/3)
#                                          #    F: c san-master (máy điều khiển; chạy drill từ san-master-2)
#   bash infra/k8s/drill/drill.sh d        # D. giết bản chính PostgreSQL, bản phụ tự lên thay
#   bash infra/k8s/drill/drill.sh rebalance  # sau C: chia lại pod ngay (descheduler cũng tự làm trong 5 phút)
#   bash infra/k8s/drill/drill.sh verify   # kiểm: không sự kiện nào kẹt, không đơn nào lạc giữa các service
#   bash infra/k8s/drill/drill.sh status   # nhìn nhanh máy, pod, RabbitMQ, PostgreSQL, outbox
set -euo pipefail
NS=san
ZONE=${ZONE:-asia-southeast1-b}
VICTIM=${VICTIM:-san-worker-2}
MARK="$HOME/.hkshop-drill-start"
DBS="market_db user_db payment_db approval_db"
k() { kubectl -n "$NS" "$@"; }
say() { printf '\n== %s\n' "$*"; }
# Argo CD (tài liệu 23) đưa mọi sửa tay về đúng Git; kịch bản B tắt RabbitMQ bằng tay nên tạm tắt tự sửa
ARGO="$(cd "$(dirname "$0")" && pwd)/../argocd/argocd.sh"
argo_installed() { kubectl -n argocd get application hkshop >/dev/null 2>&1; }
now() { date +%H:%M:%S; }

primary() { k get pod -l cnpg.io/cluster=pg,cnpg.io/instanceRole=primary -o jsonpath='{.items[0].metadata.name}' 2>/dev/null || true; }
sql() { k exec -i "$(primary)" -c postgres -- psql -X -At -U postgres -d "$1" -c "$2"; }
outbox() { # in: market=0 user=0 payment=0 approval=0
  local out='' n
  for db in $DBS; do
    n=$(sql "$db" 'SELECT count(*) FROM outbox_events WHERE sent_at IS NULL' 2>/dev/null || echo '?')
    out="$out ${db%_db}=$n"
  done
  echo "${out# }"
}
outbox_total() { outbox | tr ' ' '\n' | cut -d= -f2 | awk '$1 == "?" { bad = 1 } { s += $1 } END { if (bad) print "?"; else print s }'; }
pods_of() { k get pods -l app="$1" -o wide --no-headers 2>/dev/null | awk '{ printf "  %-45s %-12s %s\n", $1, $3, $(NF - 2) }'; }

cmd_start() {
  date -u +%Y-%m-%dT%H:%M:%SZ >"$MARK"
  echo "Mốc bắt đầu: $(cat "$MARK") (lưu ở $MARK)"
  echo 'Tiếp theo: chạy load-test/drill.js, mở bảng Grafana "HK Shop: diễn tập sự cố", rồi chạy từng kịch bản.'
}

cmd_a() {
  local victim
  victim=$(k get pods -l app=marketplace-service -o jsonpath='{.items[0].metadata.name}')
  say "A. Xóa pod $victim lúc $(now)"
  echo 'Kỳ vọng: pod còn lại tiếp tục nhận khách (preStop 5 giây để Traefik rút pod ra trước), Deployment dựng pod mới.'
  k delete pod "$victim" --wait=false
  for _ in $(seq 1 15); do
    sleep 4
    echo "-- $(now)"
    pods_of marketplace-service
  done
  echo 'Xem trên Grafana: "Yêu cầu mỗi giây và tỉ lệ lỗi" gần như không đổi, "Số bản sẵn sàng" giảm 1 rồi về lại.'
}

cmd_b() {
  local secs=${1:-120} t0 total
  say "B. Tắt RabbitMQ trong $secs giây, lúc $(now)"
  echo 'Kỳ vọng: khách vẫn đặt được hàng; sự kiện nằm chờ trong bảng outbox; đơn COD đứng ở "Chờ kiểm tra".'
  if argo_installed; then
    bash "$ARGO" selfheal off
    # Dừng giữa chừng (Ctrl+C, mất SSH, lỗi) vẫn bật lại tự sửa; Argo CD sẽ tự bật lại RabbitMQ.
    # Bash không chạy trap EXIT khi bị tín hiệu giết, nên đổi tín hiệu thành exit thường.
    trap 'bash "$ARGO" selfheal on' EXIT
    trap 'exit 130' INT TERM HUP
  fi
  k scale statefulset rabbitmq-ha --replicas=0
  t0=$(date +%s)
  while [ $(($(date +%s) - t0)) -lt "$secs" ]; do
    sleep 10
    echo "-- $(now) outbox chờ gửi: $(outbox)"
  done
  say "Bật lại RabbitMQ lúc $(now)"
  k scale statefulset rabbitmq-ha --replicas=3
  k rollout status statefulset rabbitmq-ha --timeout=300s
  if argo_installed; then
    trap - EXIT INT TERM HUP
    bash "$ARGO" selfheal on
  fi
  echo 'Các service tự kết nối lại sau tối đa 5 giây, đẩy hết outbox (mỗi giây một lượt).'
  t0=$(date +%s)
  for _ in $(seq 1 36); do
    total=$(outbox_total)
    echo "-- $(now) outbox chờ gửi: $(outbox)"
    if [ "$total" = 0 ]; then echo "Đã gửi hết sau $(($(date +%s) - t0)) giây kể từ lúc RabbitMQ sẵn sàng."; return; fi
    sleep 5
  done
  echo 'Sau 3 phút outbox vẫn chưa về 0: xem log service (kubectl -n san logs deploy/marketplace-service | grep "Sự kiện").'
}

cmd_c() {
  local VICTIM=${1:-$VICTIM} label=C
  case "$VICTIM" in san-data*) label=E ;; san-master*) label=F ;; esac
  say "$label. Tắt hẳn máy $VICTIM"
  case "$VICTIM" in
    san-data*)
      echo 'Kỳ vọng (E): PostgreSQL, RabbitMQ, MinIO còn 2/3 bản nên vẫn ghi, nhận tin, đọc và tải ảnh. Nếu bản chính'
      echo 'PostgreSQL ở máy này thì operator nâng bản phụ sau khi cụm nhận ra máy chết, trong lúc đó không ghi được.'
      echo 'Redis 1 bản: chat và thông báo tức thời gián đoạn khoảng 30–40 giây tới khi dựng lại ở máy dữ liệu khác.'
      echo "Bản chính PostgreSQL đang ở: $(k get pod "$(primary)" -o jsonpath='{.metadata.name} ({.spec.nodeName})')"
      ;;
    san-master*)
      [ "$(hostname)" = "$VICTIM" ] && { echo "Đang chạy trên chính $VICTIM: SSH vào san-master-2 rồi chạy lại lệnh này."; exit 1; }
      echo 'Kỳ vọng (F): khách vào qua Load Balancer nên không ảnh hưởng; bộ điều khiển còn 2/3 máy (etcd đa số) nên'
      echo 'kubectl, tự dựng lại pod vẫn chạy. Prometheus/Grafana (nếu đang ở máy này) dựng lại ở máy điều khiển khác.'
      ;;
    *)
      echo 'Kỳ vọng: mỗi service còn bản ở máy kia nên sàn vẫn chạy. Cụm mất khoảng 70–80 giây mới nhận ra máy đã chết,'
      echo 'trong lúc đó vẫn chia một phần khách vào đó nên có khoảng 1,5 phút một phần yêu cầu lỗi. Sau đó pod của máy'
      echo 'chết được dựng lại ở máy còn lại, không cần can thiệp.'
      ;;
  esac
  echo
  echo "Ở Cloud Shell, gõ:  gcloud compute instances stop $VICTIM --zone=$ZONE"
  read -rp 'Gõ xong thì bấm Enter để theo dõi... ' _
  local t0
  t0=$(date +%s)
  for _ in $(seq 1 30); do
    echo "-- $(now) (+$(($(date +%s) - t0)) giây)"
    kubectl get nodes --no-headers | awk '{ printf "  máy %-14s %s\n", $1, $2 }'
    k get pods -o wide --no-headers | awk -v v="$VICTIM" '$(NF - 2) == v { printf "  trên %s: %-45s %s\n", v, $1, $3 }'
    sleep 6
  done
  echo
  echo "Bật lại máy ở Cloud Shell:  gcloud compute instances start $VICTIM --zone=$ZONE"
  echo 'Máy lên lại thì descheduler tự chia lại pod trong vòng 5 phút (infra/k8s/descheduler); muốn ngay thì chạy: bash infra/k8s/drill/drill.sh rebalance'
}

cmd_rebalance() {
  say 'Chia lại pod đều 2 máy (thay dần từng bản, không dừng sàn)'
  for d in user-service marketplace-service payment-service approval-service web; do k rollout restart deployment "$d"; done
  for d in user-service marketplace-service payment-service approval-service web; do k rollout status deployment "$d" --timeout=300s; done
  k get pods -o wide --no-headers | awk '{ print $(NF - 2) }' | sort | uniq -c | sed 's/^/  pod trên máy: /'
}

cmd_d() {
  local old t0 p
  old=$(primary)
  [ -n "$old" ] || { echo 'Chưa thấy bản chính PostgreSQL.'; exit 1; }
  # Operator là bên quyết định đổi bản chính: nó phải đang chạy (sau kịch bản C có thể đang nằm trên máy vừa tắt)
  [ "$(kubectl -n cnpg-system get deployment cnpg-controller-manager -o jsonpath='{.status.readyReplicas}')" = 1 ] || {
    echo 'Operator CloudNativePG chưa sẵn sàng (kubectl -n cnpg-system get pods). Chờ nó chạy lại rồi làm D.'
    exit 1
  }
  [ "$(k get cluster pg -o jsonpath='{.status.readyInstances}')" = 3 ] || {
    echo 'Cụm pg chưa đủ 3 bản sẵn sàng; chờ đủ rồi mới diễn. Xem: bash infra/k8s/data/data-ha.sh status'
    exit 1
  }
  say "D. Giết bản chính PostgreSQL $old lúc $(now)"
  echo 'Kỳ vọng: operator nâng bản phụ lên làm bản chính; pg-rw trỏ sang bản mới. Khoảng 20–30 giây không ghi được,'
  echo 'khoảng 1 phút một phần yêu cầu lỗi; không mất đơn nào đã đặt thành công (sao chép đồng bộ). Bản cũ dựng lại và theo bản mới làm bản phụ.'
  t0=$(date +%s)
  k delete pod "$old" --grace-period=0 --force 2>/dev/null || true
  for _ in $(seq 1 60); do
    sleep 2
    p=$(primary)
    if [ -n "$p" ] && [ "$p" != "$old" ] &&
      [ "$(k exec "$p" -c postgres -- psql -X -At -U postgres -c 'SELECT NOT pg_is_in_recovery()' 2>/dev/null)" = t ]; then
      echo "-- $(now) bản chính mới: $p, nhận ghi sau $(($(date +%s) - t0)) giây"
      break
    fi
    echo "-- $(now) đang đổi bản chính..."
  done
  echo 'Chờ bản cũ quay lại làm bản phụ:'
  for _ in $(seq 1 40); do
    [ "$(k get cluster pg -o jsonpath='{.status.readyInstances}')" = 3 ] && break
    sleep 5
  done
  bash "$(dirname "$0")/../data/data-ha.sh" status
}

cmd_status() {
  say "Tình trạng lúc $(now)"
  kubectl get nodes --no-headers | awk '{ printf "  máy %-14s %s\n", $1, $2 }'
  k get pods -o wide --no-headers | awk '{ print $(NF - 2) }' | sort | uniq -c | sed 's/^/  pod trên máy: /'
  echo "  RabbitMQ: $(k get statefulset rabbitmq-ha -o jsonpath='{.status.readyReplicas}' 2>/dev/null || echo 0)/3 nút sẵn sàng"
  echo "  MinIO: $(k get statefulset minio-ha -o jsonpath='{.status.readyReplicas}' 2>/dev/null || echo 0)/3 nút sẵn sàng"
  echo "  PostgreSQL: bản chính $(primary), $(k get cluster pg -o jsonpath='{.status.readyInstances}') bản sẵn sàng"
  echo "  Outbox chờ gửi: $(outbox)"
}

cmd_verify() {
  [ -f "$MARK" ] || { echo "Chưa có mốc bắt đầu: chạy 'drill.sh start' trước khi diễn tập."; exit 1; }
  local since ok=1 orders shops checks earnings missing dlq stuck
  since=$(cat "$MARK")
  say "Kiểm tra sau diễn tập (đơn đặt từ $since)"

  local total
  total=$(outbox_total)
  echo "1. Outbox chờ gửi: $(outbox)"
  [ "$total" = 0 ] || { ok=0; echo '   LỖI: còn sự kiện chưa gửi lên RabbitMQ.'; }

  # Hàng lỗi của sự kiện nghiệp vụ (đơn, tiền, kiểm tra đơn...) mới làm CHƯA ĐẠT. Hàng lỗi gửi email thông báo
  # (notification.created, admin_alert.created) chỉ là thư không gửi được, vd tới tài khoản thử tải @example.com,
  # không chứa dữ liệu nghiệp vụ nên chỉ cảnh báo.
  local all mail
  all=$(k exec "$(k get pod -l app=rabbitmq-ha --field-selector=status.phase=Running -o jsonpath='{.items[0].metadata.name}')" -- rabbitmqctl list_queues -q name messages 2>/dev/null | awk '$1 ~ /\.dlq$/ && $2 > 0')
  mail=$(echo "$all" | grep -E '\.(notification|admin_alert)\.created\.dlq' || true)
  dlq=$(echo "$all" | grep -v -E '\.(notification|admin_alert)\.created\.dlq' | grep . || true)
  if [ -z "$dlq" ]; then echo '2. Hàng lỗi (.dlq) của sự kiện nghiệp vụ: trống'; else
    ok=0
    echo '2. LỖI: có tin trong hàng lỗi của sự kiện nghiệp vụ:'
    echo "$dlq" | sed 's/^/   /'
  fi
  if [ -n "$mail" ]; then
    echo '   Cảnh báo: email thông báo không gửi được (không phải dữ liệu nghiệp vụ):'
    echo "$mail" | sed 's/^/   /'
  fi

  orders=$(sql market_db "SELECT id FROM orders WHERE created_at >= '$since' ORDER BY 1")
  shops=$(sql market_db "SELECT so.id FROM shop_orders so JOIN orders o ON o.id = so.order_id WHERE o.created_at >= '$since' ORDER BY 1")
  echo "3. Đơn đặt trong lúc diễn tập: $(echo "$orders" | grep -c . || true) đơn tổng, $(echo "$shops" | grep -c . || true) đơn con"
  if [ -n "$orders" ]; then
    checks=$(sql approval_db "SELECT order_id FROM order_checks WHERE order_id IN ($(echo "$orders" | sed "s/.*/'&'/" | paste -sd,)) ORDER BY 1")
    missing=$(comm -23 <(echo "$orders") <(echo "$checks") | grep -c . || true)
    echo "   approval đã kiểm: $(echo "$checks" | grep -c . || true) đơn, thiếu $missing"
    [ "$missing" = 0 ] || ok=0
    earnings=$(sql payment_db "SELECT shop_order_id FROM seller_earnings WHERE shop_order_id IN ($(echo "$shops" | sed "s/.*/'&'/" | paste -sd,)) ORDER BY 1")
    missing=$(comm -23 <(echo "$shops") <(echo "$earnings") | grep -c . || true)
    echo "   payment đã ghi tiền seller: $(echo "$earnings" | grep -c . || true) đơn con, thiếu $missing"
    [ "$missing" = 0 ] || ok=0
  fi

  stuck=$(sql market_db "SELECT count(DISTINCT o.id) FROM orders o JOIN shop_orders so ON so.order_id = o.id
    WHERE o.created_at >= '$since' AND o.payment_method = 'COD' AND so.status = 'PENDING'
      AND o.created_at < now() - interval '2 minutes'")
  echo "4. Đơn COD kẹt ở 'Chờ kiểm tra' quá 2 phút: $stuck"
  [ "$stuck" = 0 ] || ok=0

  echo
  if [ "$ok" = 1 ]; then echo 'KẾT QUẢ: ĐẠT. Không sự kiện nào kẹt, mọi đơn đều đã sang approval và payment.'; else
    echo 'KẾT QUẢ: CHƯA ĐẠT (xem các dòng LỖI/thiếu ở trên).'
    exit 2
  fi
}

case "${1:-}" in
  start) cmd_start ;;
  a) cmd_a ;;
  b) cmd_b "${2:-120}" ;;
  c) cmd_c "${2:-}" ;;
  d) cmd_d ;;
  rebalance) cmd_rebalance ;;
  verify) cmd_verify ;;
  status) cmd_status ;;
  *) sed -n '2,14p' "$0"; exit 1 ;;
esac
