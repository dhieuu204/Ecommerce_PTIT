-- ADM-03: banner trang chủ do admin đổi
-- CreateEnum
CREATE TYPE "BannerSlot" AS ENUM ('HERO', 'SIDE', 'LAPTOP');

-- CreateTable
CREATE TABLE "banners" (
    "id" UUID NOT NULL,
    "slot" "BannerSlot" NOT NULL,
    "image_url" VARCHAR(500) NOT NULL,
    "alt" VARCHAR(150) NOT NULL,
    "link" VARCHAR(300) NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "banners_pkey" PRIMARY KEY ("id")
);
