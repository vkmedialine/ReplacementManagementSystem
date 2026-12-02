-- AlterTable
ALTER TABLE "company_settings"
  ADD COLUMN IF NOT EXISTS "appName" TEXT NOT NULL DEFAULT 'Service Center Management',
  ADD COLUMN IF NOT EXISTS "defaultLanguage" TEXT NOT NULL DEFAULT 'en';

-- CreateTable
CREATE TABLE IF NOT EXISTS "system_installations" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "installationId" TEXT NOT NULL,
    "appName" TEXT NOT NULL DEFAULT 'Service Center Management',
    "appVersion" TEXT NOT NULL DEFAULT '1.0.0',
    "isCompleted" BOOLEAN NOT NULL DEFAULT false,
    "currentStep" INTEGER NOT NULL DEFAULT 1,
    "dbInitialized" BOOLEAN NOT NULL DEFAULT false,
    "migrationsApplied" BOOLEAN NOT NULL DEFAULT false,
    "adminCreated" BOOLEAN NOT NULL DEFAULT false,
    "settingsConfigured" BOOLEAN NOT NULL DEFAULT false,
    "sampleDataHandled" BOOLEAN NOT NULL DEFAULT false,
    "sampleDataChoice" TEXT NOT NULL DEFAULT 'PENDING',
    "completedAt" TIMESTAMP(3),
    "completedByUserId" INTEGER,
    "installationSource" TEXT NOT NULL DEFAULT 'SETUP_WIZARD',
    "configChecksum" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_installations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "system_installations_installationId_key" ON "system_installations"("installationId");
