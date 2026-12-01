-- SHP-08..11: công cụ của người bán. Chỉ thêm bảng và cột.

-- AlterTable: tạm nghỉ, miễn phí ship của shop, trả lời chat tự động
ALTER TABLE "shops" ADD COLUMN     "auto_reply" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "free_ship_max" INTEGER,
ADD COLUMN     "free_ship_min_order" INTEGER,
ADD COLUMN     "on_vacation" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "vacation_note" VARCHAR(300),
ADD COLUMN     "vacation_until" TIMESTAMPTZ(3);

-- AlterTable: ghim sản phẩm
ALTER TABLE "products" ADD COLUMN     "pinned_at" TIMESTAMPTZ(3);

-- AlterTable: phần phí ship shop chịu
ALTER TABLE "shop_orders" ADD COLUMN     "shop_shipping_discount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable: nhóm hàng riêng của shop
CREATE TABLE "shop_groups" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "product_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "sort" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_groups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shop_groups_shop_id_sort_idx" ON "shop_groups"("shop_id", "sort");

-- AddForeignKey
ALTER TABLE "shop_groups" ADD CONSTRAINT "shop_groups_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
