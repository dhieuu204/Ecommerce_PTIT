#!/bin/sh
# Tạo các Secret của sàn trong không gian tên "san". Chạy trên san-master: sh infra/k8s/secrets/create-secrets.sh
#
# - Mật khẩu PostgreSQL, RabbitMQ, MinIO và khóa ký JWT: script TỰ SINH ngẫu nhiên, chỉ khi Secret chưa có.
#   Chạy lại không đổi mật khẩu cũ (đổi sẽ làm service không vào được database đang có dữ liệu).
# - Khóa bên ngoài (Gmail, Google, VNPay, GHN, Gemini): điền vào user-service.env, payment-service.env,
#   marketplace-service.env cạnh file này (chép từ *.env.example). Các file .env này không commit, không gửi qua chat.
#   Sửa file .env rồi chạy lại script là cập nhật (sau đó: kubectl -n san rollout restart deployment <tên>).
# - Image trên ghcr công khai (theo repo công khai) nên cụm kéo không cần token. Nếu đổi repo sang riêng tư: tạo
#   Secret docker-registry "ghcr" bằng token read:packages và thêm imagePullSecrets vào các Deployment.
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

# Tầng dữ liệu nhiều bản (tài liệu 21, 25): CloudNativePG đọc mật khẩu từ Secret dạng basic-auth (lấy đúng mật khẩu ở
# Secret postgres); RabbitMQ 3 nút cần khóa Erlang chung (thêm vào Secret rabbitmq). Phải chạy sau khi có 2 Secret trên.
bash "$DIR/../data/data-ha.sh" secrets

# Secret của từng service: khóa bên ngoài từ file .env; user-service thêm khóa ký JWT tự sinh (giữ nguyên nếu đã có)
apply_env() {
  name=$1
  file="$DIR/$name.env"
  if [ ! -f "$file" ]; then
    echo "$name: thiếu $file (chép từ $name.env.example rồi điền)"; return 1
  fi
  # kubectl không cho trộn --from-env-file với --from-literal, nên đọc từng dòng KEY=giá trị thành --from-literal
  # (giữ nguyên dấu cách trong giá trị, bỏ dòng trống và dòng chú thích)
  set --
  while IFS= read -r line || [ -n "$line" ]; do
    line=$(printf '%s' "$line" | tr -d '\r')
    case "$line" in '' | '#'*) continue ;; esac
    set -- "$@" "--from-literal=$line"
  done <"$file"
  if [ "$name" = user-service ]; then
    key=$(kubectl -n "$NS" get secret user-service -o jsonpath='{.data.JWT_PRIVATE_KEY}' 2>/dev/null | base64 -d 2>/dev/null || true)
    if [ -z "$key" ]; then key=$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null); fi
    set -- "$@" "--from-literal=JWT_PRIVATE_KEY=$key"
  fi
  kubectl -n "$NS" create secret generic "$name" "$@" --dry-run=client -o yaml | kubectl apply -f - >/dev/null
  echo "$name: đã cập nhật từ $name.env ($(($# )) khóa)"
}
apply_env user-service
apply_env payment-service
apply_env marketplace-service

echo "Xong. Kiểm tra: kubectl -n $NS get secrets"
