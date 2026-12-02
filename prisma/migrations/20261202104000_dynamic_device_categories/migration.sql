-- AlterTable (non-destructive conversion from enum to TEXT)
ALTER TABLE "devices"
  ALTER COLUMN "category" TYPE TEXT USING "category"::text;

-- CreateTable
CREATE TABLE IF NOT EXISTS "device_categories" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "device_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "device_categories_code_key" ON "device_categories"("code");
