#!/usr/bin/env bash
# Kiểm tường lửa giữa các pod và giới hạn theo IP (tài liệu 24). Chạy trên san-master, ở thư mục ~/hkshop:
#
#   bash infra/k8s/security/check.sh firewall    # pod lạ không vào được database, RabbitMQ...; pod đúng thì vào được
#   bash infra/k8s/security/check.sh ratelimit   # gọi liên tục "quên mật khẩu" tới khi bị 429 (cần đã qua Cloudflare)
#   bash infra/k8s/security/check.sh images      # kho ảnh: kèm CSP sandbox, tham số đổi kiểu nội dung bị bỏ (BM-01)
#   bash infra/k8s/security/check.sh all
#
# Mỗi dòng in ĐẠT hoặc KHÔNG ĐẠT; cuối cùng tổng kết. Không đổi gì trên cụm ngoài một pod thử tạm (tự xóa).
set -euo pipefail
NS=san
URL=${URL:-https://hktech.space}
# Thử ngoài cụm thật: CURL_EXTRA="-k --resolve hktech.space:443:127.0.0.1" (sau khi port-forward Traefik)
CURL_EXTRA=${CURL_EXTRA:-}
k() { kubectl -n "$NS" "$@"; }
say() { printf '\n== %s\n' "$*"; }
PASS=0 FAIL=0
ok() { PASS=$((PASS + 1)); printf '  ĐẠT        %s\n' "$*"; }
bad() { FAIL=$((FAIL + 1)); printf '  KHÔNG ĐẠT  %s\n' "$*"; }

# Mở kết nối TCP tối đa 3 giây; in open / blocked / mã lỗi khác. Tường lửa của k3s (kube-router) từ chối ngay
# (ECONNREFUSED) thay vì im lặng bỏ gói (hết giờ); cả hai đều là bị chặn. Cùng cổng đó, từ đúng pod thì "open",
# nên bị từ chối ở đây là do tường lửa chứ không phải service tắt.
TCP='const [h, p] = process.argv.slice(1); const s = require("net").connect(+p, h); s.setTimeout(3000);
s.on("connect", () => { console.log("open"); process.exit(0); });
s.on("timeout", () => { console.log("blocked"); process.exit(0); });
s.on("error", (e) => { console.log(["ECONNREFUSED", "EHOSTUNREACH"].includes(e.code) ? "blocked" : e.code); process.exit(0); });'
tcp_from_pod() { k exec "$1" -- node -e "$TCP" "$2" "$3" 2>/dev/null || echo error; }

expect() { # mong đợi, kết quả, mô tả
  if [ "$1" = "$2" ]; then ok "$3"; else bad "$3 (mong đợi $1, thực tế $2)"; fi
}

cmd_firewall() {
  local img probe=netpol-probe
  img=$(k get deployment user-service -o jsonpath='{.spec.template.spec.containers[0].image}')
  say 'Pod lạ (không thuộc thành phần nào của sàn) thử nối vào từng thành phần: phải bị chặn'
  k delete pod "$probe" --ignore-not-found --wait=true >/dev/null
  trap 'k delete pod netpol-probe --ignore-not-found --wait=false >/dev/null 2>&1' EXIT
  # Cùng image với user-service (có sẵn node) nhưng không mang nhãn app: tường lửa coi là người lạ
  k run "$probe" --image="$img" --restart=Never --labels=hkshop/purpose=netpol-probe --command -- sleep 300 >/dev/null
  k wait --for=condition=Ready "pod/$probe" --timeout=120s >/dev/null
  for target in pg-rw:5432 rabbitmq:5672 redis:6379 minio:9000 user-service:3001 marketplace-service:3002 \
    payment-service:3003 approval-service:3004 web:80; do
    expect blocked "$(tcp_from_pod "$probe" "${target%%:*}" "${target##*:}")" "pod lạ → $target"
  done

  say 'Đúng thành phần thì vào được, và chỉ vào đúng chỗ của mình'
  local user market
  user=$(k get pod -l app=user-service --field-selector=status.phase=Running -o jsonpath='{.items[0].metadata.name}')
  market=$(k get pod -l app=marketplace-service --field-selector=status.phase=Running -o jsonpath='{.items[0].metadata.name}')
  expect open "$(tcp_from_pod "$user" pg-rw 5432)" 'user-service → PostgreSQL :5432'
  expect open "$(tcp_from_pod "$user" rabbitmq 5672)" 'user-service → RabbitMQ :5672'
  expect open "$(tcp_from_pod "$user" marketplace-service 3002)" 'user-service → marketplace-service :3002'
  expect blocked "$(tcp_from_pod "$user" redis 6379)" 'user-service → Redis :6379 (chỉ marketplace được dùng)'
  expect blocked "$(tcp_from_pod "$user" minio 9000)" 'user-service → MinIO :9000 (không cần nên không mở)'
  expect open "$(tcp_from_pod "$market" redis 6379)" 'marketplace-service → Redis :6379'
  expect open "$(tcp_from_pod "$market" minio 9000)" 'marketplace-service → MinIO :9000'
  # web là NGINX, không có node: thử bằng wget
  if k exec deploy/web -- wget -q -T 3 -O /dev/null http://user-service:3001/health 2>/dev/null; then
    ok 'web → user-service :3001 (/health)'
  else bad 'web → user-service :3001 (/health)'; fi

  say 'Trang công khai vẫn chạy qua Traefik'
  for path in / /api/user/v1/.well-known/jwks.json; do
    code=$(curl $CURL_EXTRA -s -o /dev/null -w '%{http_code}' -m 10 "$URL$path" || echo 000)
    expect 200 "$code" "$URL$path"
  done
}

cmd_ratelimit() {
  say "Gọi liên tục $URL/api/user/v1/auth/forgot-password (email sai dạng, không gửi thư): phải bị 429"
  if ! curl $CURL_EXTRA -sI -m 10 "$URL" | grep -qi '^cf-ray'; then
    bad 'chưa đi qua Cloudflare (không có header cf-ray): giới hạn theo IP chưa có hiệu lực, xem tài liệu 24 mục 4'
    return
  fi
  local codes='' code i
  for i in $(seq 1 40); do
    code=$(curl $CURL_EXTRA -s -o /dev/null -w '%{http_code}' -m 10 -X POST -H 'Content-Type: application/json' \
      -d '{"email":"khong-hop-le"}' "$URL/api/user/v1/auth/forgot-password" || echo 000)
    codes="$codes $code"
    if [ "$code" = 429 ]; then break; fi
  done
  echo "  mã trả về:$codes"
  if [ "$code" = 429 ]; then ok "bị chặn (429) ở lần gọi thứ $i"; else bad 'gọi 40 lần chưa bị 429'; fi
  echo '  (2 bản Traefik đếm riêng nên thường bị chặn sau khoảng 20 lần. IP này bị giới hạn "quên mật khẩu" thêm vài phút; đăng nhập không ảnh hưởng)'
}

cmd_images() {
  say 'Kho ảnh công khai /san-public/ (BM-01): luôn trả ảnh kèm CSP sandbox, tham số response-* không có tác dụng'
  local img h code
  img=$(curl $CURL_EXTRA -s -m 10 "$URL/api/market/v1/products?pageSize=1" | grep -oE '/san-public/[^"?]+' | head -1 || true)
  if [ -z "$img" ]; then
    bad 'không lấy được đường dẫn ảnh từ /api/market/v1/products'
    return
  fi
  echo "  ảnh thử: $img"
  h=$(curl $CURL_EXTRA -s -m 10 -o /dev/null -D - "$URL$img" | tr -d '\r')
  expect 200 "$(echo "$h" | awk 'toupper($1) ~ /^HTTP/ {c=$2} END {print c}')" 'ảnh thường trả 200'
  if echo "$h" | grep -qi '^content-type: image/'; then ok 'kiểu nội dung là ảnh'; else bad 'kiểu nội dung không phải ảnh'; fi
  if echo "$h" | grep -qi '^content-security-policy:.*sandbox'; then ok 'có CSP sandbox'; else bad 'thiếu CSP sandbox'; fi
  if echo "$h" | grep -qi '^x-content-type-options: nosniff'; then ok 'có nosniff'; else bad 'thiếu nosniff'; fi
  for q in 'response-content-type=text/html' 'Response-Content-Type=text/html' \
    'response-content-disposition=attachment%3B%20filename%3Dhoadon.html'; do
    h=$(curl $CURL_EXTRA -sL -m 10 -o /dev/null -D - "$URL$img?$q" | tr -d '\r')
    if echo "$h" | grep -qi '^content-type: text/html'; then
      bad "?$q vẫn trả text/html"
    elif echo "$h" | grep -qi '^content-disposition:.*hoadon'; then
      bad "?$q vẫn đổi được tên tệp tải về"
    else
      ok "?$q không có tác dụng (vẫn nhận ảnh)"
    fi
  done
}

case "${1:-}" in
  firewall) cmd_firewall ;;
  ratelimit) cmd_ratelimit ;;
  images) cmd_images ;;
  all) cmd_firewall && cmd_ratelimit && cmd_images ;;
  *) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
printf '\nTổng: %d ĐẠT, %d KHÔNG ĐẠT\n' "$PASS" "$FAIL"
[ "$FAIL" = 0 ]
