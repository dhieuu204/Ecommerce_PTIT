-- ADM-04..06: nội dung sàn do admin đặt (khối trang chủ, trang nội dung, thông tin sàn)
-- CreateEnum
CREATE TYPE "SectionType" AS ENUM ('HERO', 'VOUCHERS', 'CATEGORIES', 'SHOPS', 'FEATURED_SHOPS', 'FLASH_SALE', 'SPOTLIGHT', 'PRODUCTS', 'PROMO_PRODUCTS', 'IMAGES', 'TEXT');

-- CreateTable
CREATE TABLE "page_sections" (
    "id" UUID NOT NULL,
    "shop_id" UUID,
    "type" "SectionType" NOT NULL,
    "title" VARCHAR(100),
    "config" JSONB NOT NULL DEFAULT '{}',
    "sort" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "page_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pages" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "content" TEXT NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_contents" (
    "key" VARCHAR(40) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "site_contents_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "page_sections_shop_id_sort_idx" ON "page_sections"("shop_id", "sort");

-- CreateIndex
CREATE UNIQUE INDEX "pages_slug_key" ON "pages"("slug");

-- AddForeignKey
ALTER TABLE "page_sections" ADD CONSTRAINT "page_sections_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
