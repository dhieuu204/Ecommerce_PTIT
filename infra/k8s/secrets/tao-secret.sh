#!/bin/sh
# Tạo các Secret của sàn trong không gian tên "san". Chạy trên san-master: sh infra/k8s/secrets/tao-secret.sh
#
# - Mật khẩu PostgreSQL, RabbitMQ, MinIO và khóa ký JWT: script TỰ SINH ngẫu nhiên, chỉ khi Secret chưa có.
#   Chạy lại không đổi mật khẩu cũ (đổi sẽ làm service không vào được database đang có dữ liệu).
# - Khóa bên ngoài (Gmail, Google, VNPay, GHN, Gemini): điền vào user-service.env, payment-service.env,
#   marketplace-service.env cạnh file này (chép từ *.env.example). Các file .env này không commit, không gửi qua chat.
#   Sửa file .env rồi chạy lại script là cập nhật (sau đó: kubectl -n san rollout restart deployment <tên>).
# - Token GitHub chỉ đọc để kéo image: script hỏi khi Secret "ghcr" chưa có (gõ không hiện ra màn hình).
set -eu
NS=san
DIR=$(cd "$(dirname "$0")" && pwd)
kubectl get namespace "$NS" >/dev/null 2>&1 || kubectl create namespace "$NS"

exists() { kubectl -n "$NS" get secret "$1" >/dev/null 2>&1; }
rand() { openssl rand -hex 24; }

if exists postgres; then echo "postgres: đã có, giữ nguyên"; else
  kubectl -n "$NS" create secret generic postgres \
    --from-literal=superuser-password="$(rand)" \
    --from-literal=user-svc-password="$(rand)" \
    --from-literal=marketplace-svc-password="$(rand)" \
    --from-literal=payment-svc-password="$(rand)" \
    --from-literal=approval-svc-password="$(rand)"
  echo "postgres: đã tạo (mật khẩu ngẫu nhiên)"
fi

if exists rabbitmq; then echo "rabbitmq: đã có, giữ nguyên"; else
  kubectl -n "$NS" create secret generic rabbitmq --from-literal=username=san --from-literal=password="$(rand)"
  echo "rabbitmq: đã tạo"
fi

if exists minio; then echo "minio: đã có, giữ nguyên"; else
  kubectl -n "$NS" create secret generic minio --from-literal=access-key=san-minio --from-literal=secret-key="$(rand)"
  echo "minio: đã tạo"
fi

# Secret của từng service: khóa bên ngoài từ file .env; user-service thêm khóa ký JWT tự sinh (giữ nguyên nếu đã có)
apply_env() {
  name=$1
  file="$DIR/$name.env"
  if [ ! -f "$file" ]; then
    echo "$name: thiếu $file (chép từ $name.env.example rồi điền)"; return 1
  fi
  extra=""
  if [ "$name" = user-service ]; then
    key=$(kubectl -n "$NS" get secret user-service -o jsonpath='{.data.JWT_PRIVATE_KEY}' 2>/dev/null | base64 -d 2>/dev/null || true)
    if [ -z "$key" ]; then key=$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null); fi
    kubectl -n "$NS" create secret generic "$name" --from-env-file="$file" --from-literal=JWT_PRIVATE_KEY="$key" \
      --dry-run=client -o yaml | kubectl apply -f - >/dev/null
  else
    kubectl -n "$NS" create secret generic "$name" --from-env-file="$file" \
      --dry-run=client -o yaml | kubectl apply -f - >/dev/null
  fi
  echo "$name: đã cập nhật từ $name.env$extra"
}
apply_env user-service
apply_env payment-service
apply_env marketplace-service

if exists ghcr; then echo "ghcr: đã có, giữ nguyên"; else
  printf 'Tài khoản GitHub chủ repo: '; read -r GH_USER
  printf 'Token GitHub chỉ quyền read:packages (gõ không hiện): '; stty -echo; read -r GH_TOKEN; stty echo; echo
  kubectl -n "$NS" create secret docker-registry ghcr --docker-server=ghcr.io \
    --docker-username="$GH_USER" --docker-password="$GH_TOKEN"
  unset GH_TOKEN
  echo "ghcr: đã tạo"
fi
echo "Xong. Kiểm tra: kubectl -n $NS get secrets"
