-- CAT-05, CAT-06: thương hiệu, thông số theo mẫu danh mục, ảnh và mức giá lọc của danh mục.
-- Chỉ thêm bảng và cột; dữ liệu cũ do marketplace-service chép sang một lần lúc khởi động (catalog-setup.service.ts)
-- CreateEnum
CREATE TYPE "BrandStatus" AS ENUM ('ACTIVE', 'PENDING', 'HIDDEN');

-- CreateTable
CREATE TABLE "brands" (
    "id" UUID NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "slug" VARCHAR(60) NOT NULL,
    "keywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "logo_url" VARCHAR(500),
    "status" "BrandStatus" NOT NULL DEFAULT 'ACTIVE',
    "sort" INTEGER NOT NULL DEFAULT 100,
    "proposed_by_shop_id" UUID,
    "reject_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "image_url" VARCHAR(500),
ADD COLUMN     "price_ranges" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "spec_template" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "brand_id" UUID,
ADD COLUMN     "specs" JSONB NOT NULL DEFAULT '[]';

-- CreateIndex
CREATE UNIQUE INDEX "brands_slug_key" ON "brands"("slug");

-- CreateIndex
CREATE INDEX "products_brand_id_idx" ON "products"("brand_id");

-- AddForeignKey
ALTER TABLE "brands" ADD CONSTRAINT "brands_proposed_by_shop_id_fkey" FOREIGN KEY ("proposed_by_shop_id") REFERENCES "shops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Lọc theo thông số: specs @> '[{"key":"ram","value":"8 GB"}]'
CREATE INDEX "products_specs_idx" ON "products" USING GIN ("specs" jsonb_path_ops);
