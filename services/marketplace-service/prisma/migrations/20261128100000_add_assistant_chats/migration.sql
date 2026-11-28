-- AI-01..05: trợ lý AI tư vấn mua hàng
-- CreateTable
CREATE TABLE "assistant_chats" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "messages" JSONB NOT NULL DEFAULT '[]',
    "refs" JSONB NOT NULL DEFAULT '{}',
    "message_count" INTEGER NOT NULL DEFAULT 0,
    "token_count" INTEGER NOT NULL DEFAULT 0,
    "busy_until" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assistant_chats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assistant_chats_user_id_updated_at_idx" ON "assistant_chats"("user_id", "updated_at");

-- CreateIndex
CREATE INDEX "assistant_chats_updated_at_idx" ON "assistant_chats"("updated_at");
