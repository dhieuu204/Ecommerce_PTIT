-- SHP-05: nhãn "Chính hãng" của shop do admin gắn
-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "official" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "official_at" TIMESTAMPTZ(3);

