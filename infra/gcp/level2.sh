#!/usr/bin/env bash
# Hạ tầng mức 2 (tài liệu 25). Chạy ở CLOUD SHELL (cần gcloud), ở thư mục repo, theo thứ tự; mỗi bước chạy lại không sao:
#
#   bash infra/gcp/level2.sh quota    # giới hạn vCPU (vùng, loại e2, toàn tài khoản), ổ đĩa, số máy đủ cho 4 máy mới
#   bash infra/gcp/level2.sh vms      # tạo san-master-2, san-master-3 (e2-medium), san-data-2, san-data-3 (e2-standard-2)
#   bash infra/gcp/level2.sh prep     # kiểm 4 máy mới (ra Internet, giờ, swap); định dạng và gắn ổ /data cho 2 máy dữ liệu
#   bash infra/gcp/level2.sh etcd     # san-master đổi từ SQLite sang etcd (k3s khởi động lại, kubectl gián đoạn ~1 phút)
#   bash infra/gcp/level2.sh join     # 2 máy điều khiển mới vào cụm (server), 2 máy dữ liệu mới vào cụm (agent), gắn nhãn
#   bash infra/gcp/level2.sh dns      # CoreDNS 2 bản trên 2 máy khác nhau (join tự gọi; chạy lại sau khi nâng k3s)
#   bash infra/gcp/level2.sh lb       # dựng Network Load Balancer trỏ vào 2 worker (chưa chuyển IP, khách chưa bị ảnh hưởng)
#   bash infra/gcp/level2.sh switch   # chuyển IP san-ip từ san-master sang Load Balancer (khách gián đoạn 1–2 phút)
#   bash infra/gcp/level2.sh rollback # quay lui cửa vào: IP về lại san-master
#   bash infra/gcp/level2.sh status   # máy, cụm, Load Balancer
#
# Không in mã tham gia cụm (token): lấy từ san-master vào biến rồi đưa sang máy mới qua stdin.
set -euo pipefail
REGION=${REGION:-asia-southeast1}
ZONE=${ZONE:-asia-southeast1-b}
K3S_VERSION=v1.37.2+k3s1
MASTER_IP=10.10.0.10
IMAGE=(--image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud)
say() { printf '\n== %s\n' "$*"; }
die() { printf '\nDỪNG: %s\n' "$*" >&2; exit 1; }
on() { local vm=$1; shift; gcloud compute ssh "$vm" --zone="$ZONE" --tunnel-through-iap --quiet --command="$*"; }
exists() { gcloud compute instances describe "$1" --zone="$ZONE" >/dev/null 2>&1; }
kc() { on san-master "kubectl $*"; }

# Giới hạn hiện tại, mỗi dòng "TÊN đang_dùng tối_đa". Lệnh describe không nhận --filter; kiểu value() không đổi dạng
# khi Cloud Shell bật chế độ đọc màn hình (kiểu table thì có), nên đọc hết rồi lọc bằng awk.
quota_rows() {
  gcloud compute regions describe "$REGION" --flatten=quotas \
    --format='value(quotas.metric,quotas.usage,quotas.limit)'
  gcloud compute project-info describe --flatten=quotas \
    --format='value(quotas.metric,quotas.usage,quotas.limit)'
}

cmd_quota() {
  local rows
  rows=$(quota_rows) || die 'Không đọc được giới hạn của tài khoản (gcloud).'
  echo 'Máy đang tắt không tính vCPU: kiểm lúc 4 máy cũ đang chạy.'
  # TÊN, cần dư bao nhiêu cho 4 máy mới, giải thích
  printf '%s\n' \
    'CPUS 8 vCPU của vùng' \
    'E2_CPUS 8 vCPU loại e2 của vùng' \
    'CPUS_ALL_REGIONS 8 vCPU toàn tài khoản' \
    'SSD_TOTAL_GB 180 GB ổ pd-balanced: 4 ổ hệ điều hành và 2 ổ dữ liệu, 30 GB mỗi ổ' \
    'INSTANCES 4 máy' |
    awk -v region="$REGION" '
      NR == FNR { used[$1] = $2; limit[$1] = $3; next }
      {
        m = $1; need = $2; $1 = $2 = ""; what = substr($0, 3)
        if (!(m in limit)) { printf "BỎ QUA %s: tài khoản không có giới hạn này\n", m; next }
        free = int(limit[m]) - int(used[m])
        if (free < need) bad++
        printf "%s %s: đang dùng %d/%d, còn dư %d, cần %d (%s)\n",
          (free >= need ? "ĐẠT  " : "THIẾU"), m, used[m], limit[m], free, need, what
      }
      END {
        if (bad) {
          print "CHƯA ĐỦ: xin tăng các dòng THIẾU ở IAM & Admin › Quotas & System Limits (vùng " region ")."
          exit 1
        }
        print "ĐẠT: đủ giới hạn cho 4 máy mới."
      }' <(printf '%s\n' "$rows") -
}

cmd_vms() {
  say 'Tạo 2 máy điều khiển (e2-medium) và 2 máy dữ liệu (e2-standard-2, ổ dữ liệu 30 GB)'
  local name ip
  for pair in san-master-2:10.10.0.13 san-master-3:10.10.0.14; do
    name=${pair%%:*} ip=${pair#*:}
    if exists "$name"; then echo "$name: đã có, bỏ qua"; continue; fi
    gcloud compute instances create "$name" --zone="$ZONE" --machine-type=e2-medium \
      --subnet=san-subnet --private-network-ip="$ip" --no-address "${IMAGE[@]}" \
      --boot-disk-size=30GB --boot-disk-type=pd-balanced
  done
  for pair in san-data-2:10.10.0.21 san-data-3:10.10.0.22; do
    name=${pair%%:*} ip=${pair#*:}
    if exists "$name"; then echo "$name: đã có, bỏ qua"; continue; fi
    gcloud compute instances create "$name" --zone="$ZONE" --machine-type=e2-standard-2 \
      --subnet=san-subnet --private-network-ip="$ip" --no-address "${IMAGE[@]}" \
      --boot-disk-size=30GB --boot-disk-type=pd-balanced \
      --create-disk=name="$name-disk",size=30GB,type=pd-balanced,device-name=data,auto-delete=no
  done
  gcloud compute instances list --format='table(name,machineType.basename(),networkInterfaces[0].networkIP,status)'
}

cmd_prep() {
  for vm in san-master-2 san-master-3 san-data-2 san-data-3; do
    say "$vm"
    on "$vm" "hostname; curl -s -o /dev/null -w 'ra Internet: %{http_code}\n' https://get.k3s.io; timedatectl show -p NTPSynchronized; echo \"swap: \$(swapon --show | wc -l)\""
  done
  # Ổ dữ liệu: định dạng một lần (đã có /data thì bỏ qua), gắn vào /data, tự gắn lại khi khởi động máy
  for vm in san-data-2 san-data-3; do
    say "$vm: ổ dữ liệu /data"
    on "$vm" 'set -e
      if mountpoint -q /data; then echo "/data đã gắn"; else
        D=/dev/disk/by-id/google-data
        sudo blkid "$D" >/dev/null 2>&1 || sudo mkfs.ext4 -m 0 -E lazy_itable_init=0,lazy_journal_init=0,discard "$D"
        sudo mkdir -p /data
        grep -q " /data " /etc/fstab || echo "UUID=$(sudo blkid -s UUID -o value $D) /data ext4 discard,defaults,nofail 0 2" | sudo tee -a /etc/fstab >/dev/null
        sudo mount -a
      fi
      df -h /data | tail -1'
  done
}

cmd_etcd() {
  say 'san-master: đổi kho trạng thái của cụm từ SQLite sang etcd (để thêm máy điều khiển)'
  if on san-master 'sudo test -d /var/lib/rancher/k3s/server/db/etcd'; then
    echo 'Đã là etcd, bỏ qua.'
    return
  fi
  read -rp 'k3s trên san-master sẽ khởi động lại (pod ứng dụng vẫn chạy, kubectl gián đoạn ~1 phút). Gõ "dong y" để tiếp: ' ok
  [ "$ok" = 'dong y' ] || die 'chưa đồng ý, không đổi gì.'
  on san-master 'set -e
    sudo cp /var/lib/rancher/k3s/server/db/state.db "/var/lib/rancher/k3s/server/db/state.db.truoc-etcd-$(date +%Y%m%d%H%M)"
    sudo mkdir -p /etc/rancher/k3s/config.yaml.d
    echo "cluster-init: true" | sudo tee /etc/rancher/k3s/config.yaml.d/20-cluster-init.yaml >/dev/null
    sudo systemctl restart k3s
    for i in $(seq 1 60); do kubectl get nodes >/dev/null 2>&1 && break; sleep 5; done
    sudo test -d /var/lib/rancher/k3s/server/db/etcd && echo "ĐẠT: đã chạy etcd"
    kubectl get --raw "/readyz?verbose" | grep etcd
    kubectl get nodes'
}

cmd_join() {
  local token traefik_cfg
  on san-master 'sudo test -d /var/lib/rancher/k3s/server/db/etcd' || die 'san-master chưa chạy etcd (chạy bước etcd trước).'
  # Mã tham gia và cấu hình Traefik lấy từ san-master, giữ trong biến, không in ra
  token=$(on san-master 'sudo cat /var/lib/rancher/k3s/server/token')
  traefik_cfg=$(on san-master 'sudo cat /var/lib/rancher/k3s/server/manifests/traefik-config.yaml')
  [ -n "$token" ] || die 'không đọc được mã tham gia cụm.'

  for pair in san-master-2:10.10.0.13 san-master-3:10.10.0.14; do
    local name=${pair%%:*} ip=${pair#*:}
    say "$name: vào cụm làm máy điều khiển"
    if on san-master "kubectl get node $name" >/dev/null 2>&1; then echo 'đã trong cụm, bỏ qua'; continue; fi
    # Cùng cấu hình Traefik với san-master (máy điều khiển nào cũng áp file trong thư mục manifests)
    printf '%s\n' "$traefik_cfg" | on "$name" 'sudo mkdir -p /var/lib/rancher/k3s/server/manifests && sudo tee /var/lib/rancher/k3s/server/manifests/traefik-config.yaml >/dev/null'
    printf '%s\n' "$token" | on "$name" "read -r T; curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION=$K3S_VERSION K3S_TOKEN=\"\$T\" sh -s - server \
      --server https://$MASTER_IP:6443 --node-name $name --node-ip $ip --advertise-address $ip \
      --node-taint CriticalAddonsOnly=true:NoExecute --write-kubeconfig-mode 644"
  done
  for pair in san-data-2:10.10.0.21 san-data-3:10.10.0.22; do
    local name=${pair%%:*} ip=${pair#*:}
    say "$name: vào cụm làm máy dữ liệu"
    if on san-master "kubectl get node $name" >/dev/null 2>&1; then echo 'đã trong cụm, bỏ qua'; else
      printf '%s\n' "$token" | on "$name" "read -r T; curl -sfL https://get.k3s.io | INSTALL_K3S_VERSION=$K3S_VERSION K3S_URL=https://$MASTER_IP:6443 K3S_TOKEN=\"\$T\" sh -s - agent \
        --node-name $name --node-ip $ip"
    fi
    kc "label node $name hkshop/role=data --overwrite"
    kc "taint node $name hkshop/role=data:NoSchedule --overwrite"
  done
  token='' traefik_cfg=''
  cmd_dns
  say 'Cụm sau khi thêm máy'
  kc 'get nodes -L hkshop/role'
  on san-master 'kubectl get --raw "/readyz?verbose" | grep etcd'
}

# Chờ Google báo đủ 2 worker khỏe (tối đa 3 phút). Google chỉ kiểm khi đã có cửa trước (forwarding rule san-web).
wait_healthy() {
  local n
  for _ in $(seq 1 36); do
    n=$(gcloud compute backend-services get-health san-web-backend --region="$REGION" --format='value(status.healthStatus[].healthState)' | tr ';' '\n' | grep -cx HEALTHY || true)
    [ "$n" = 2 ] && return 0
    sleep 5
  done
  return 1
}

cmd_lb() {
  say 'Tường lửa: cho máy kiểm sức khỏe của Google vào cổng 80/443 của 2 worker'
  gcloud compute firewall-rules describe san-allow-lb-health >/dev/null 2>&1 ||
    gcloud compute firewall-rules create san-allow-lb-health --network=san-net --direction=INGRESS \
      --allow=tcp:80,tcp:443 --target-tags=san-ingress \
      --source-ranges=35.191.0.0/16,209.85.152.0/22,209.85.204.0/22
  for w in san-worker-1 san-worker-2; do gcloud compute instances add-tags "$w" --zone="$ZONE" --tags=san-ingress; done

  say 'ServiceLB của k3s mở 80/443 trên 2 worker (san-master vẫn mở tới khi chuyển IP)'
  kc 'label node san-worker-1 san-worker-2 svccontroller.k3s.cattle.io/enablelb=true --overwrite'
  for _ in $(seq 1 24); do
    [ "$(on san-master "kubectl -n kube-system get pods -l svccontroller.k3s.cattle.io/svcname=traefik -o wide --no-headers | grep -cE 'san-worker-[12].*Running'")" = 2 ] && break
    sleep 5
  done
  kc '-n kube-system get pods -l svccontroller.k3s.cattle.io/svcname=traefik -o wide'

  say 'Network Load Balancer: kiểm sức khỏe, nhóm máy, dịch vụ phía sau'
  gcloud compute health-checks describe san-web-hc --region="$REGION" >/dev/null 2>&1 ||
    gcloud compute health-checks create tcp san-web-hc --region="$REGION" --port=443 \
      --check-interval=5s --timeout=5s --healthy-threshold=2 --unhealthy-threshold=2
  gcloud compute instance-groups unmanaged describe san-ingress-ig --zone="$ZONE" >/dev/null 2>&1 || {
    gcloud compute instance-groups unmanaged create san-ingress-ig --zone="$ZONE"
    gcloud compute instance-groups unmanaged add-instances san-ingress-ig --zone="$ZONE" --instances=san-worker-1,san-worker-2
  }
  gcloud compute backend-services describe san-web-backend --region="$REGION" >/dev/null 2>&1 || {
    gcloud compute backend-services create san-web-backend --region="$REGION" --load-balancing-scheme=EXTERNAL \
      --protocol=TCP --health-checks=san-web-hc --health-checks-region="$REGION"
    gcloud compute backend-services add-backend san-web-backend --region="$REGION" \
      --instance-group=san-ingress-ig --instance-group-zone="$ZONE"
  }
  if gcloud compute forwarding-rules describe san-web --region="$REGION" >/dev/null 2>&1; then
    say 'Chờ Google thấy 2 worker khỏe (tối đa 3 phút)'
    wait_healthy || die 'chưa thấy đủ 2 worker khỏe; xem: gcloud compute backend-services get-health san-web-backend --region='"$REGION"
    echo 'ĐẠT: 2/2 worker khỏe.'
  else
    echo 'ĐẠT: Load Balancer đã dựng. Google chỉ kiểm sức khỏe khi có cửa trước, nên việc này để bước switch: tạo cửa trước bằng san-ip, thử trang qua Load Balancer, không mở được thì dừng và chỉ cách quay lui.'
    echo 'Chạy tiếp: bash infra/gcp/level2.sh switch'
  fi
}

cmd_switch() {
  gcloud compute forwarding-rules describe san-web --region="$REGION" >/dev/null 2>&1 && { echo 'IP đã ở Load Balancer.'; return; }
  local ip
  ip=$(gcloud compute addresses describe san-ip --region="$REGION" --format='value(address)')
  read -rp "Chuyển IP $ip từ san-master sang Load Balancer, khách gián đoạn 1–2 phút. Gõ \"dong y\" để tiếp: " ok
  [ "$ok" = 'dong y' ] || die 'chưa đồng ý, không đổi gì.'
  say 'Gỡ IP khỏi san-master (máy vẫn ra Internet qua Cloud NAT)'
  gcloud compute instances delete-access-config san-master --zone="$ZONE" --access-config-name="$(
    gcloud compute instances describe san-master --zone="$ZONE" --format='value(networkInterfaces[0].accessConfigs[0].name)'
  )"
  say 'Gắn IP vào Load Balancer'
  gcloud compute forwarding-rules create san-web --region="$REGION" --load-balancing-scheme=EXTERNAL \
    --address=san-ip --ip-protocol=TCP --ports=80,443 --backend-service=san-web-backend
  say 'Chờ trang mở lại qua Load Balancer'
  local t0 code
  t0=$(date +%s)
  for _ in $(seq 1 60); do
    code=$(curl -s -o /dev/null -w '%{http_code}' -m 5 --resolve "hktech.space:443:$ip" https://hktech.space/ || true)
    [ "$code" = 200 ] && break
    sleep 3
  done
  [ "$code" = 200 ] || die "trang chưa mở lại qua Load Balancer (mã $code). Quay lui: bash infra/gcp/level2.sh rollback"
  echo "ĐẠT: trang mở lại sau $(($(date +%s) - t0)) giây."
  say 'san-master thôi nhận khách'
  kc 'label node san-master svccontroller.k3s.cattle.io/enablelb-'
  gcloud compute instances remove-tags san-master --zone="$ZONE" --tags=san-ingress
  say 'Chờ Google thấy 2 worker khỏe (tối đa 3 phút)'
  if wait_healthy; then echo 'ĐẠT: 2/2 worker khỏe.'; else
    echo 'CẢNH BÁO: trang đã mở nhưng Google chưa báo đủ 2 worker khỏe; xem: gcloud compute backend-services get-health san-web-backend --region='"$REGION"
  fi
}

cmd_rollback() {
  read -rp 'Đưa IP về lại san-master (khách gián đoạn 1–2 phút). Gõ "dong y" để tiếp: ' ok
  [ "$ok" = 'dong y' ] || die 'chưa đồng ý, không đổi gì.'
  kc 'label node san-master svccontroller.k3s.cattle.io/enablelb=true --overwrite'
  gcloud compute instances add-tags san-master --zone="$ZONE" --tags=san-ingress
  gcloud compute forwarding-rules delete san-web --region="$REGION" --quiet || true
  gcloud compute instances add-access-config san-master --zone="$ZONE" \
    --address="$(gcloud compute addresses describe san-ip --region="$REGION" --format='value(address)')"
  echo 'Đã đưa IP về san-master. Load Balancer (san-web-backend) giữ nguyên để thử lại sau.'
}

cmd_status() {
  gcloud compute instances list --format='table(name,machineType.basename(),networkInterfaces[0].networkIP,networkInterfaces[0].accessConfigs[0].natIP:label=IP_CÔNG_KHAI,status)'
  say 'Cụm'
  kc 'get nodes -L hkshop/role' || true
  say 'Load Balancer'
  gcloud compute forwarding-rules list --regions="$REGION" --format='table(name,IPAddress,portRange,ports)' || true
  gcloud compute backend-services get-health san-web-backend --region="$REGION" \
    --format='table(status.healthStatus[].instance.basename(),status.healthStatus[].healthState)' 2>/dev/null || echo '(chưa có)'
}

# CoreDNS (phân giải tên trong cụm) k3s mặc định chạy 1 bản, thường nằm trên san-master: máy đó chết là mọi service
# không tìm được nhau. Chạy 2 bản trên 2 máy khác nhau, máy chết thì dựng lại sau 30 giây (mặc định 5 phút).
# k3s không ghi đè thay đổi này khi khởi động lại (đã thử); nâng phiên bản k3s thì chạy lại bước này.
cmd_dns() {
  say 'CoreDNS: 2 bản trên 2 máy khác nhau'
  kc "-n kube-system patch deployment coredns --type merge -p '{\"spec\":{\"replicas\":2,\"template\":{\"spec\":{\"affinity\":{\"podAntiAffinity\":{\"requiredDuringSchedulingIgnoredDuringExecution\":[{\"labelSelector\":{\"matchLabels\":{\"k8s-app\":\"kube-dns\"}},\"topologyKey\":\"kubernetes.io/hostname\"}]}},\"tolerations\":[{\"key\":\"CriticalAddonsOnly\",\"operator\":\"Exists\"},{\"key\":\"node-role.kubernetes.io/control-plane\",\"operator\":\"Exists\",\"effect\":\"NoSchedule\"},{\"key\":\"node.kubernetes.io/not-ready\",\"operator\":\"Exists\",\"effect\":\"NoExecute\",\"tolerationSeconds\":30},{\"key\":\"node.kubernetes.io/unreachable\",\"operator\":\"Exists\",\"effect\":\"NoExecute\",\"tolerationSeconds\":30}]}}}}'"
  kc '-n kube-system rollout status deployment coredns --timeout=180s'
  kc "-n kube-system get pods -l k8s-app=kube-dns -o custom-columns=TÊN:.metadata.name,MÁY:.spec.nodeName"
}

case "${1:-}" in
  quota) cmd_quota ;;
  vms) cmd_vms ;;
  prep) cmd_prep ;;
  etcd) cmd_etcd ;;
  join) cmd_join ;;
  dns) cmd_dns ;;
  lb) cmd_lb ;;
  switch) cmd_switch ;;
  rollback) cmd_rollback ;;
  status) cmd_status ;;
  *) sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
