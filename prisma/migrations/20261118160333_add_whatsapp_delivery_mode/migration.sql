-- AlterEnum
ALTER TYPE "WhatsappChannel" ADD VALUE 'APP_FALLBACK';

-- AlterTable
ALTER TABLE "company_settings" ADD COLUMN     "whatsappDeliveryMode" TEXT NOT NULL DEFAULT 'WHATSAPP_WEB';
