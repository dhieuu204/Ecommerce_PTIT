# syntax=docker/dockerfile:1
# Một Dockerfile dùng chung cho 4 service NestJS. Chọn service bằng SERVICE, build từ thư mục gốc repo:
#   docker build -f services/Dockerfile --build-arg SERVICE=user-service -t san/user-service .
# Khi chạy: áp migration Prisma của service rồi bật app (xem infra/docker-compose.yml, profile "app").
#
# Ba giai đoạn để image chạy thật nhẹ (DEPLOY-01, 29/11/2026):
#   build   cài đủ thư viện, build packages/* và service
#   prod    tạo thư mục độc lập chỉ gồm service và thư viện production (pnpm deploy)
#   runtime chỉ chép thư mục đó; không có pnpm, TypeScript, Jest, kho tạm của pnpm hay mã nguồn .ts

# ----- build -----
FROM node:22-alpine AS build
ARG SERVICE
RUN test -n "$SERVICE" || (echo "Thiếu --build-arg SERVICE=<ten>-service" && exit 1)
RUN corepack enable

WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages packages
COPY services/${SERVICE} services/${SERVICE}

# Chỉ cài thư viện của service này và gói chung nó dùng; postinstall build sẵn packages/*.
# Kho tạm của pnpm để ở bộ nhớ đệm của BuildKit: build lại nhanh, không nằm trong image.
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter "@san/${SERVICE}..."
RUN pnpm --filter "@san/${SERVICE}" build

# ----- prod -----
FROM build AS prod
ARG SERVICE
# Thư mục độc lập chỉ gồm service và thư viện production của nó (gói @san/* được chép thật vào, đã build).
# Prisma CLI là thư viện chạy thật để áp migration lúc khởi động.
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm --filter "@san/${SERVICE}" deploy --prod --legacy /app
# Code đã build và Prisma client sinh ra không nằm trong danh sách file của gói: chép thẳng, bỏ mã nguồn
RUN rm -rf /app/dist /app/generated /app/src /app/test \
 && cp -r services/${SERVICE}/dist services/${SERVICE}/generated /app/
# Bỏ gói chỉ cần lúc build: @prisma/client (client sinh ra ở generated/ đã tự đủ, kèm engine) và TypeScript
# (Prisma CLI chỉ dùng khi có prisma.config.ts, dự án không dùng). Tiết kiệm khoảng 95 MB.
RUN rm -rf /app/node_modules/.pnpm/@prisma+client@* /app/node_modules/@prisma/client \
    /app/node_modules/.pnpm/typescript@* /app/node_modules/typescript \
 && rm -rf /app/node_modules/@san/*/src /app/node_modules/@san/*/tsconfig*.json \
    /app/tsconfig*.json /app/nest-cli.json

# ----- runtime -----
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod /app /app
# Mã commit của image, hiện ở trang Sức khỏe hệ thống (CI truyền vào; để cuối để giữ bộ nhớ đệm các lớp trên)
ARG APP_VERSION=""
ENV APP_VERSION=${APP_VERSION}
USER node
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node dist/main.js"]
