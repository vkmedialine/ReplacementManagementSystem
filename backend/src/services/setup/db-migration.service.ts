import crypto from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { promisify } from 'util';
import { PrismaClient } from '@prisma/client';
import {
  APP_VERSION,
  DEFAULT_APP_NAME,
  REQUIRED_DATABASE_TABLES,
  SYSTEM_DEVICE_CATEGORIES,
  SYSTEM_PERMISSIONS,
  SYSTEM_PORTAL_TEMPLATES,
  SYSTEM_QUICK_REPLIES,
  SYSTEM_ROLE_DEFS,
  SYSTEM_WHATSAPP_LABELS,
  SYSTEM_WHATSAPP_TEMPLATES,
} from '../../constants/systemDefaults';
import { prisma as defaultPrisma } from '../../config/prisma';
import { env } from '../../config/env';
import { AppError } from '../../middleware/errorHandler';
import { buildMaintenanceConnectionConfig, parseConfiguredDatabaseUrl } from './db-connection.service';
import { sanitizeDatabaseErrorMessage } from './setup-lock.service';

const execFileAsync = promisify(execFile);

export interface MigrationResult {
  tablesCreatedCount: number;
  requiredTablesVerified: boolean;
  missingTables: string[];
  migrationsAppliedCount: number;
  essentialDataSeeded: boolean;
}

export function resolvePrismaPaths(): { schemaPath: string; migrationsDir: string; prismaCliPath: string } {
  const candidates = [
    path.resolve(process.cwd(), 'prisma/schema.prisma'),
    path.resolve(process.cwd(), 'backend/prisma/schema.prisma'),
    path.resolve(__dirname, '../../../prisma/schema.prisma'),
    path.resolve(__dirname, '../../../../prisma/schema.prisma'),
  ];

  const schemaPath = candidates.find((p) => fs.existsSync(p));
  if (!schemaPath) {
    throw new AppError('Prisma schema file could not be located.', 500, 'SCHEMA_NOT_FOUND');
  }

  const migrationsDir = path.join(path.dirname(schemaPath), 'migrations');

  const req = createRequire(__filename);
  const prismaCliPath = req.resolve('prisma/build/index.js');

  return { schemaPath, migrationsDir, prismaCliPath };
}

async function runPrismaCommand(
  prismaCliPath: string,
  args: string[],
  dbUrl: string
): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync(process.execPath, [prismaCliPath, ...args], {
    cwd: path.dirname(path.dirname(prismaCliPath)),
    env: {
      ...process.env,
      DATABASE_URL: dbUrl,
    },
    timeout: 90000,
    maxBuffer: 4 * 1024 * 1024,
  });
}

async function queryPublicTables(dbUrl: string): Promise<string[]> {
  const cfg = parseConfiguredDatabaseUrl(dbUrl);
  const req = createRequire(__filename);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { Client } = req('pg') as typeof import('pg');
  const client = new Client(buildMaintenanceConnectionConfig(cfg, cfg.database));
  try {
    await client.connect();
    const res = await client.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`
    );
    return res.rows.map((r) => r.tablename);
  } finally {
    await client.end().catch(() => {});
  }
}

async function getRecordedMigrations(dbUrl: string): Promise<{ name: string; finishedAt: Date | null }[]> {
  const cfg = parseConfiguredDatabaseUrl(dbUrl);
  const req = createRequire(__filename);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { Client } = req('pg') as typeof import('pg');
  const client = new Client(buildMaintenanceConnectionConfig(cfg, cfg.database));
  try {
    await client.connect();
    const existsRes = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = '_prisma_migrations') AS exists`
    );
    if (!existsRes.rows[0]?.exists) return [];
    const res = await client.query<{ migration_name: string; finished_at: Date | null }>(
      `SELECT migration_name, finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL`
    );
    return res.rows.map((r) => ({ name: r.migration_name, finishedAt: r.finished_at }));
  } finally {
    await client.end().catch(() => {});
  }
}

function listLocalMigrationFolders(migrationsDir: string): string[] {
  if (!fs.existsSync(migrationsDir)) return [];
  return fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(migrationsDir, entry.name, 'migration.sql')))
    .map((entry) => entry.name)
    .sort();
}

/**
 * Safely seeds all essential non-demo configuration records (roles, permissions,
 * system templates, WhatsApp labels/quick replies, company settings row).
 * Idempotent: never overwrites existing admin-customized settings or role permissions.
 */
export async function seedEssentialSystemRecords(db: PrismaClient = defaultPrisma): Promise<void> {
  await db.$transaction(async (tx) => {
    for (const perm of SYSTEM_PERMISSIONS) {
      await tx.permission.upsert({
        where: { code: perm.code },
        update: { module: perm.module, description: perm.description },
        create: perm,
      });
    }

    const allPerms = await tx.permission.findMany();
    const permMap = new Map(allPerms.map((p) => [p.code, p.id]));

    for (const [roleName, def] of Object.entries(SYSTEM_ROLE_DEFS)) {
      const existingRole = await tx.role.findUnique({ where: { name: roleName } });
      const role = existingRole
        ? existingRole
        : await tx.role.create({
            data: {
              name: roleName,
              displayName: def.displayName,
              description: def.description,
              isSystem: true,
            },
          });

      // Only seed default role permissions when a role has none yet (or always keep ADMIN complete)
      const existingRolePermCount = await tx.rolePermission.count({ where: { roleId: role.id } });
      if (existingRolePermCount === 0 || roleName === 'ADMIN') {
        for (const permCode of def.permissions) {
          const permId = permMap.get(permCode);
          if (permId) {
            await tx.rolePermission.upsert({
              where: { roleId_permissionId: { roleId: role.id, permissionId: permId } },
              update: {},
              create: { roleId: role.id, permissionId: permId },
            });
          }
        }
      }
    }

    await tx.companySettings.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        appName: DEFAULT_APP_NAME,
        defaultLanguage: 'en',
      },
    });

    await tx.whatsAppAccount.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        name: 'Default Business WhatsApp',
        businessDisplayName: 'Service Center',
        apiVersion: 'v21.0',
        isActive: true,
      },
    });

    for (const lbl of SYSTEM_WHATSAPP_LABELS) {
      await tx.whatsAppLabel.upsert({
        where: { name: lbl.name },
        update: {},
        create: { ...lbl, isSystem: true },
      });
    }

    for (const qr of SYSTEM_QUICK_REPLIES) {
      await tx.whatsAppQuickReply.upsert({
        where: { shortcut: qr.shortcut },
        update: {},
        create: { ...qr, isActive: true },
      });
    }

    for (const pt of SYSTEM_PORTAL_TEMPLATES) {
      await tx.whatsAppTemplate.upsert({
        where: { code: pt.code },
        update: {},
        create: { ...pt, accountId: 1 },
      });
    }

    for (const tpl of SYSTEM_WHATSAPP_TEMPLATES) {
      await tx.whatsappTemplate.upsert({
        where: { code: tpl.code },
        update: {},
        create: tpl,
      });
    }

    for (const cat of SYSTEM_DEVICE_CATEGORIES) {
      await tx.deviceCategoryOption.upsert({
        where: { code: cat.code },
        update: {},
        create: { code: cat.code, label: cat.label, isSystem: true, isActive: true },
      });
    }
  });
}

/**
 * Safely runs non-destructive schema synchronization, records Prisma migrations,
 * verifies all required tables exist, and inserts essential system configuration.
 */
export async function runSafeDatabaseMigrations(
  db: PrismaClient = defaultPrisma,
  dbUrl: string = env.DATABASE_URL
): Promise<MigrationResult> {
  const { schemaPath, migrationsDir, prismaCliPath } = resolvePrismaPaths();
  const localMigrations = listLocalMigrationFolders(migrationsDir);

  try {
    // Non-destructive sync: never passes --force-reset or --accept-data-loss
    await runPrismaCommand(
      prismaCliPath,
      ['db', 'push', '--schema', schemaPath, '--skip-generate'],
      dbUrl
    );
  } catch (err) {
    throw new AppError(
      `Schema migration failed: ${sanitizeDatabaseErrorMessage(err, 'Unable to synchronize database tables.')}`,
      500,
      'MIGRATION_FAILED'
    );
  }

  // Record any unrecorded local migration folders cleanly in _prisma_migrations after schema sync
  const recorded = await getRecordedMigrations(dbUrl);
  const recordedNames = new Set(recorded.filter((r) => r.finishedAt !== null).map((r) => r.name));
  for (const folder of localMigrations) {
    if (!recordedNames.has(folder)) {
      try {
        await runPrismaCommand(
          prismaCliPath,
          ['migrate', 'resolve', '--applied', folder, '--schema', schemaPath],
          dbUrl
        );
      } catch {
        // Non-fatal if already marked in concurrent check
      }
    }
  }

  const publicTables = await queryPublicTables(dbUrl);
  const tableSet = new Set(publicTables);
  const missingTables = REQUIRED_DATABASE_TABLES.filter((t) => !tableSet.has(t));

  if (missingTables.length > 0) {
    throw new AppError(
      `Database verification failed. Missing required tables: ${missingTables.join(', ')}`,
      500,
      'TABLES_VERIFICATION_FAILED'
    );
  }

  await seedEssentialSystemRecords(db);

  const existingInstall = await db.systemInstallation.findUnique({ where: { id: 1 } });
  if (!existingInstall) {
    await db.systemInstallation.create({
      data: {
        id: 1,
        installationId: crypto.randomUUID(),
        appName: DEFAULT_APP_NAME,
        appVersion: APP_VERSION,
        isCompleted: false,
        currentStep: 3,
        dbInitialized: true,
        migrationsApplied: true,
        installationSource: 'SETUP_WIZARD',
      },
    });
  } else if (!existingInstall.isCompleted) {
    await db.systemInstallation.update({
      where: { id: 1 },
      data: {
        dbInitialized: true,
        migrationsApplied: true,
        currentStep: Math.max(existingInstall.currentStep, 3),
      },
    });
  }

  const finalRecorded = await getRecordedMigrations(dbUrl);

  return {
    tablesCreatedCount: REQUIRED_DATABASE_TABLES.length,
    requiredTablesVerified: true,
    missingTables: [],
    migrationsAppliedCount: finalRecorded.filter((m) => m.finishedAt !== null).length,
    essentialDataSeeded: true,
  };
}
