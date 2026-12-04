#!/usr/bin/env bash
# Argo CD (tài liệu 23). Chạy trên san-master, ở thư mục ~/hkshop:
#
#   bash infra/k8s/argocd/argocd.sh install        # cài (hoặc nâng) Argo CD, tạo 2 Application hkshop, monitoring
#   bash infra/k8s/argocd/argocd.sh password       # đặt mật khẩu admin (gõ ẩn, không in ra, không lưu file)
#   bash infra/k8s/argocd/argocd.sh status         # đã đồng bộ tới commit nào, có lệch Git không, tự sửa bật/tắt
#   bash infra/k8s/argocd/argocd.sh refresh        # đọc lại Git ngay (khỏi chờ ~3 phút sau khi commit đổi tag)
#   bash infra/k8s/argocd/argocd.sh selfheal off   # tạm tắt tự sửa (drill.sh b tự gọi); "on" để bật lại
#   bash infra/k8s/argocd/argocd.sh drift          # diễn trước hội đồng: sửa tay số bản approval-service, Argo CD đưa về
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd)
APPS="hkshop monitoring"
a() { kubectl -n argocd "$@"; }
say() { printf '\n== %s\n' "$*"; }
die() { printf '\nDỪNG: %s\n' "$*" >&2; exit 1; }

cmd_install() {
  kubectl get crd middlewares.traefik.io >/dev/null 2>&1 || die 'chưa có Traefik (k3s cài sẵn), kiểm lại cụm.'
  say 'Cài Argo CD v3.6.4 (bản gốc trên GitHub, kèm phần sửa trong kustomization.yaml)'
  # Áp dụng phía máy chủ: CRD của Argo CD quá lớn cho kiểu apply thường
  kubectl apply -k "$DIR" --server-side --force-conflicts >/dev/null
  kubectl wait --for=condition=Established crd/applications.argoproj.io --timeout=120s >/dev/null
  a rollout status deployment argocd-server --timeout=300s
  a rollout status deployment argocd-repo-server --timeout=300s
  a rollout status statefulset argocd-application-controller --timeout=300s
  say 'Tạo Application hkshop (infra/k8s) và monitoring (infra/k8s/monitoring)'
  kubectl apply -f "$DIR/applications.yaml"
  echo
  echo 'Xong. Tiếp theo: bash infra/k8s/argocd/argocd.sh password, rồi mở https://hktech.space/argocd (tài khoản admin).'
  echo 'Lần đồng bộ đầu Argo CD nhận lại các tài nguyên đã apply bằng kubectl, không dựng lại pod nào.'
}

cmd_password() {
  a get secret argocd-secret >/dev/null 2>&1 || die 'chưa cài Argo CD (chạy install trước).'
  local p1 p2 hash
  read -rsp 'Mật khẩu mới cho admin (ít nhất 12 ký tự): ' p1 && echo
  read -rsp 'Nhập lại: ' p2 && echo
  [ "$p1" = "$p2" ] || die 'hai lần nhập khác nhau.'
  [ "${#p1}" -ge 12 ] || die 'mật khẩu cần ít nhất 12 ký tự.'
  # Băm bằng chính lệnh argocd có trong pod argocd-server (máy không cần cài thêm gì)
  hash=$(a exec deploy/argocd-server -- argocd account bcrypt --password "$p1")
  a patch secret argocd-secret --type merge \
    -p "{\"stringData\":{\"admin.password\":\"$hash\",\"admin.passwordMtime\":\"$(date -u +%FT%TZ)\"}}" >/dev/null
  # Mật khẩu ban đầu Argo CD tự sinh không còn dùng được nữa, xóa cho khỏi nhầm
  a delete secret argocd-initial-admin-secret --ignore-not-found >/dev/null
  echo 'Đã đổi mật khẩu admin. Phiên đăng nhập cũ (nếu có) hết hiệu lực.'
}

cmd_status() {
  a get applications -o custom-columns='TÊN:.metadata.name,ĐỒNG BỘ:.status.sync.status,SỨC KHỎE:.status.health.status,COMMIT:.status.sync.revision,TỰ SỬA:.spec.syncPolicy.automated.selfHeal'
  local out
  out=$(a get application hkshop -o jsonpath='{range .status.resources[?(@.status=="OutOfSync")]}{.kind}/{.name}{"\n"}{end}' 2>/dev/null || true)
  if [ -n "$out" ]; then printf '\nĐang lệch Git (hkshop):\n%s\n' "$out"; fi
}

cmd_refresh() {
  for app in $APPS; do a annotate application "$app" argocd.argoproj.io/refresh=normal --overwrite >/dev/null; done
  echo 'Đã yêu cầu đọc lại Git; xem kết quả sau vài giây: bash infra/k8s/argocd/argocd.sh status'
}

cmd_selfheal() {
  local v
  case "${1:-}" in on) v=true ;; off) v=false ;; *) die 'dùng: selfheal on|off' ;; esac
  a patch application hkshop --type merge -p "{\"spec\":{\"syncPolicy\":{\"automated\":{\"selfHeal\":$v}}}}" >/dev/null
  if [ "$v" = true ]; then echo 'Argo CD: đã BẬT lại tự sửa cho hkshop.'; else echo 'Argo CD: đã TẠM TẮT tự sửa cho hkshop (nhớ bật lại: selfheal on).'; fi
}

cmd_drift() {
  local want t0 n
  want=$(kubectl -n san get deployment approval-service -o jsonpath='{.spec.replicas}')
  [ "$(a get application hkshop -o jsonpath='{.spec.syncPolicy.automated.selfHeal}')" = true ] ||
    die 'tự sửa đang tắt (bật: selfheal on).'
  say "Sửa tay: approval-service từ $want bản xuống 1 bản (Git ghi $want)"
  kubectl -n san scale deployment approval-service --replicas=1 >/dev/null
  t0=$(date +%s)
  for _ in $(seq 1 60); do
    sleep 2
    n=$(kubectl -n san get deployment approval-service -o jsonpath='{.spec.replicas}')
    echo "-- $(date +%H:%M:%S) approval-service: $n bản"
    if [ "$n" = "$want" ]; then
      echo "Argo CD đã đưa về đúng Git sau $(($(date +%s) - t0)) giây."
      return
    fi
  done
  die "sau 2 phút chưa về $want bản: xem bash infra/k8s/argocd/argocd.sh status"
}

case "${1:-}" in
  install) cmd_install ;;
  password) cmd_password ;;
  status) cmd_status ;;
  refresh) cmd_refresh ;;
  selfheal) cmd_selfheal "${2:-}" ;;
  drift) cmd_drift ;;
  *) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
