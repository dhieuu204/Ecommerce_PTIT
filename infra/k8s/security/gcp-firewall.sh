#!/usr/bin/env bash
# Tường lửa Google Cloud cho cổng 80/443 (tài liệu 24). Chạy ở CLOUD SHELL (cần gcloud), không phải san-master.
#
#   bash infra/k8s/security/gcp-firewall.sh show        # luật san-allow-web đang nhận từ đâu
#   bash infra/k8s/security/gcp-firewall.sh cloudflare  # chỉ nhận từ Cloudflare (sau khi đã bật proxy Cloudflare)
#   bash infra/k8s/security/gcp-firewall.sh open        # quay lui: nhận từ mọi nơi (0.0.0.0/0)
#   bash infra/k8s/security/gcp-firewall.sh direct      # thử vào thẳng IP máy, bỏ qua Cloudflare (phải bị chặn)
#
# Khóa xong thì người ngoài chỉ vào được qua Cloudflare: không ai đánh thẳng vào IP máy, và header
# CF-Connecting-IP (IP thật của khách, dùng để giới hạn theo IP) không giả được. SSH qua IAP không đổi.
set -euo pipefail
RULE=san-allow-web
REGION=${REGION:-asia-southeast1}
DOMAIN=${DOMAIN:-hktech.space}
say() { printf '\n== %s\n' "$*"; }
die() { printf '\nDỪNG: %s\n' "$*" >&2; exit 1; }

cmd_show() {
  gcloud compute firewall-rules describe "$RULE" --format='value(sourceRanges.list())' | tr ';,' '\n\n' | sed 's/^/  /'
}

cmd_cloudflare() {
  say "Kiểm tra $DOMAIN đã đi qua Cloudflare"
  # Khóa khi chưa qua Cloudflare là sàn tắt với mọi người: dừng nếu không thấy header cf-ray
  curl -sI -m 15 "https://$DOMAIN" | grep -qi '^cf-ray' ||
    die "chưa thấy header cf-ray: $DOMAIN chưa qua proxy Cloudflare (đám mây cam) hoặc nameserver chưa đổi xong."
  echo 'Đã qua Cloudflare.'
  say 'Lấy danh sách IP của Cloudflare (https://www.cloudflare.com/ips-v4)'
  local ranges
  ranges=$(curl -fsS -m 15 https://www.cloudflare.com/ips-v4 | tr -d '\r' | grep -E '^[0-9.]+/[0-9]+$' | paste -sd, -)
  [ "$(echo "$ranges" | tr ',' '\n' | wc -l)" -ge 10 ] || die 'danh sách IP Cloudflare lạ (ít hơn 10 dải), không đổi gì.'
  echo "$ranges" | tr ',' '\n' | sed 's/^/  /'
  say "Đổi luật $RULE: cổng 80/443 chỉ nhận từ các dải trên"
  gcloud compute firewall-rules update "$RULE" --source-ranges="$ranges"
  echo 'Xong. Kiểm: bash infra/k8s/security/gcp-firewall.sh direct (phải bị chặn), và mở web bình thường.'
}

cmd_open() {
  gcloud compute firewall-rules update "$RULE" --source-ranges=0.0.0.0/0
  echo "Đã mở lại $RULE cho mọi nơi."
}

cmd_direct() {
  local ip code
  ip=$(gcloud compute addresses describe san-ip --region="$REGION" --format='value(address)')
  say "Vào thẳng IP máy $ip (bỏ qua Cloudflare)"
  code=$(curl -sk -o /dev/null -w '%{http_code}' -m 8 --resolve "$DOMAIN:443:$ip" "https://$DOMAIN/" || true)
  if [ "$code" = 000 ]; then
    echo 'ĐẠT: không vào được (tường lửa chặn), chỉ còn đường qua Cloudflare.'
  else
    echo "KHÔNG ĐẠT: IP máy vẫn trả lời (mã $code). Chạy: bash infra/k8s/security/gcp-firewall.sh cloudflare"
  fi
}

case "${1:-}" in
  show) cmd_show ;;
  cloudflare) cmd_cloudflare ;;
  open) cmd_open ;;
  direct) cmd_direct ;;
  *) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
