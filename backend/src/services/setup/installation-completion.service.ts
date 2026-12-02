import crypto from 'crypto';
import fs from 'fs';
import { PrismaClient } from '@prisma/client';
import { env } from '../../config/env';
import { prisma as defaultPrisma } from '../../config/prisma';
import { AppError } from '../../middleware/errorHandler';
import { detectInstallationStatus } from './installation-status.service';
import { WhatsAppWebSessionService } from '../whatsapp-web-session.service';

export interface VerificationCheckItem {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface InstallationVerificationResult {
  allPassed: boolean;
  checks: VerificationCheckItem[];
  summary: {
    appName: string;
    companyName: string;
    timezone: string;
    dateFormat: string;
    currency: string;
    defaultLanguage: string;
    sampleDataChoice: string;
  };
}

function checkUploadsDirectoryWritable(): { ok: boolean; detail: string } {
  try {
    fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });
    fs.accessSync(env.UPLOAD_DIR, fs.constants.W_OK);
    return { ok: true, detail: 'Application security secrets and uploads directory verified.' };
  } catch {
    return { ok: false, detail: 'Application upload directory is not writable.' };
  }
}

/**
 * Runs final pre-launch checks verifying DB, schema, migrations, Super Admin,
 * initial settings, sample data handling, and runtime configuration.
 */
export async function verifyInstallationState(
  db: PrismaClient = defaultPrisma,
  overrideDbUrl?: string
): Promise<InstallationVerificationResult> {
  const status = await detectInstallationStatus(overrideDbUrl);

  let settings: {
    appName: string;
    companyName: string;
    timezone: string;
    dateFormat: string;
    currency: string;
    defaultLanguage: string;
  } | null = null;

  let installation: {
    installationId: string;
    settingsConfigured: boolean;
    sampleDataHandled: boolean;
    sampleDataChoice: string;
    appVersion: string;
  } | null = null;

  if (status.databaseExists && status.tablesInitialized) {
    [settings, installation] = await Promise.all([
      db.companySettings.findUnique({
        where: { id: 1 },
        select: {
          appName: true,
          companyName: true,
          timezone: true,
          dateFormat: true,
          currency: true,
          defaultLanguage: true,
        },
      }),
      db.systemInstallation.findUnique({
        where: { id: 1 },
        select: {
          installationId: true,
          settingsConfigured: true,
          sampleDataHandled: true,
          sampleDataChoice: true,
          appVersion: true,
        },
      }),
    ]);
  }

  const uploadCheck = checkUploadsDirectoryWritable();
  const secretsConfigured = Boolean(env.JWT_SECRET && env.JWT_REFRESH_SECRET && env.ENCRYPTION_KEY?.length >= 32);
  const appConfigValid = secretsConfigured && uploadCheck.ok;

  const settingsOk = Boolean(settings && (installation?.settingsConfigured || status.isCompleted));
  const sampleOk = Boolean(
    installation?.sampleDataHandled &&
      (installation.sampleDataChoice === 'KEEP' || installation.sampleDataChoice === 'CLEAR')
  );

  const checks: VerificationCheckItem[] = [
    {
      key: 'databaseConnection',
      label: 'Database Connection & Permissions',
      passed: status.databaseReachable && status.databaseAuthenticated && status.databasePermissionsValid,
      detail:
        status.databaseReachable && status.databaseAuthenticated && status.databasePermissionsValid
          ? 'PostgreSQL connection, credentials, and schema privileges verified.'
          : status.errorMessage || 'Database connection check failed.',
    },
    {
      key: 'databaseExists',
      label: 'Target Database Exists',
      passed: status.databaseExists,
      detail: status.databaseExists
        ? 'Target application database exists and is accessible.'
        : 'Target database has not been created yet.',
    },
    {
      key: 'tablesExist',
      label: 'Required Database Tables Created',
      passed: status.tablesInitialized,
      detail: status.tablesInitialized
        ? 'All required tables, indexes, and foreign keys verified.'
        : 'One or more required database tables are missing.',
    },
    {
      key: 'migrationsCompleted',
      label: 'Database Migrations Completed',
      passed: status.migrationsApplied,
      detail: status.migrationsApplied
        ? 'All database migrations are applied cleanly.'
        : 'Pending or incomplete migrations detected.',
    },
    {
      key: 'adminExists',
      label: 'Super Administrator Account Created',
      passed: status.adminExists,
      detail: status.adminExists
        ? 'Active Super Administrator account verified.'
        : 'Administrator account has not been created yet.',
    },
    {
      key: 'initialSettingsSaved',
      label: 'Initial System Settings Saved',
      passed: settingsOk,
      detail: settingsOk
        ? `Configured for ${settings?.companyName} (${settings?.currency}, ${settings?.timezone}).`
        : 'Initial system configuration has not been saved yet.',
    },
    {
      key: 'sampleDataCompleted',
      label: 'Sample Data Selection Completed',
      passed: sampleOk,
      detail: sampleOk
        ? `Sample data choice recorded (${installation?.sampleDataChoice}).`
        : 'Choose whether to keep or clear sample data.',
    },
    {
      key: 'appConfigValid',
      label: 'Application Runtime Configuration Valid',
      passed: appConfigValid,
      detail: secretsConfigured
        ? uploadCheck.detail
        : 'Required cryptographic secrets (JWT_SECRET / ENCRYPTION_KEY) are missing.',
    },
  ];

  const allPassed = checks.every((c) => c.passed);

  return {
    allPassed,
    checks,
    summary: {
      appName: settings?.appName || status.appName,
      companyName: settings?.companyName || status.companyName,
      timezone: settings?.timezone || 'Asia/Kolkata',
      dateFormat: settings?.dateFormat || 'DD-MM-YYYY',
      currency: settings?.currency || 'INR',
      defaultLanguage: settings?.defaultLanguage || 'en',
      sampleDataChoice: installation?.sampleDataChoice || 'PENDING',
    },
  };
}

/**
 * Verifies all checks pass and permanently marks installation as completed.
 */
export async function completeInstallation(
  db: PrismaClient = defaultPrisma,
  overrideDbUrl?: string
) {
  const existing = await db.systemInstallation.findUnique({ where: { id: 1 } });
  if (existing?.isCompleted) {
    throw new AppError('Installation has already been completed.', 403, 'SETUP_ALREADY_COMPLETED');
  }

  const verification = await verifyInstallationState(db, overrideDbUrl);
  if (!verification.allPassed) {
    const failedLabels = verification.checks.filter((c) => !c.passed).map((c) => c.label);
    throw new AppError(
      `Cannot complete installation. Pending checks: ${failedLabels.join(', ')}`,
      400,
      'INSTALLATION_VERIFICATION_FAILED'
    );
  }

  const completed = await db.$transaction(async (tx) => {
    const current = await tx.systemInstallation.findUnique({ where: { id: 1 } });
    if (current?.isCompleted) {
      throw new AppError('Installation has already been completed.', 403, 'SETUP_ALREADY_COMPLETED');
    }

    const adminUser = await tx.user.findFirst({
      where: { role: { name: 'ADMIN' }, isActive: true },
      orderBy: { id: 'asc' },
      select: { id: true, username: true },
    });
    if (!adminUser) {
      throw new AppError('Administrator account does not exist.', 400, 'ADMIN_REQUIRED');
    }

    const checksumPayload = JSON.stringify({
      installationId: current?.installationId,
      adminId: adminUser.id,
      summary: verification.summary,
    });
    const configChecksum = crypto.createHash('sha256').update(checksumPayload).digest('hex');

    const record = await tx.systemInstallation.update({
      where: { id: 1 },
      data: {
        isCompleted: true,
        currentStep: 6,
        completedAt: new Date(),
        completedByUserId: adminUser.id,
        configChecksum,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: adminUser.id,
        action: 'INSTALLATION_COMPLETED',
        entity: 'SystemInstallation',
        entityId: record.installationId,
        details: {
          summary: verification.summary,
          configChecksum,
        },
      },
    });

    return record;
  });

  if (db === defaultPrisma) {
    await db.$connect().catch(() => {});
    WhatsAppWebSessionService.initialize().catch((err) => {
      console.error('[WhatsAppWeb] Initialization after setup failed:', err);
    });
  }

  return {
    completedAt: completed.completedAt,
    installationId: completed.installationId,
    summary: verification.summary,
  };
}
