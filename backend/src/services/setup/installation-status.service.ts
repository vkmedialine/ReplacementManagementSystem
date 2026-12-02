import crypto from 'crypto';
import { createRequire } from 'module';
import { env } from '../../config/env';
import {
  APP_VERSION,
  DEFAULT_APP_NAME,
  DEFAULT_COMPANY_NAME,
  REQUIRED_DATABASE_TABLES,
} from '../../constants/systemDefaults';
import {
  buildMaintenanceConnectionConfig,
  parseConfiguredDatabaseUrl,
  validateDatabaseConnection,
} from './db-connection.service';
import { sanitizeDatabaseErrorMessage } from './setup-lock.service';

export type SystemStatusCode =
  | 'FRESH_INSTALL'
  | 'SETUP_IN_PROGRESS'
  | 'COMPLETED'
  | 'DB_UNAVAILABLE'
  | 'DB_AUTH_FAILED'
  | 'DB_PERMISSION_ERROR';

export interface InstallationStatusResult {
  status: SystemStatusCode;
  isCompleted: boolean;
  requiresSetup: boolean;
  databaseReachable: boolean;
  databaseAuthenticated: boolean;
  databasePermissionsValid: boolean;
  databaseExists: boolean;
  tablesInitialized: boolean;
  migrationsApplied: boolean;
  adminExists: boolean;
  settingsConfigured: boolean;
  sampleDataHandled: boolean;
  sampleDataChoice: 'PENDING' | 'KEEP' | 'CLEAR';
  sampleCounts?: {
    customers: number;
    devices: number;
    inventory: number;
    jobs: number;
    replacements: number;
    total: number;
  };
  currentStep: number;
  appName: string;
  companyName: string;
  logoUrl: string | null;
  appVersion: string;
  timezone?: string;
  dateFormat?: string;
  currency?: string;
  defaultLanguage?: string;
  errorCode?: string;
  errorMessage?: string;
  completedAt?: string | null;
}

/**
 * Centralized, database-backed installation status detector.
 * Works cleanly even when PostgreSQL is offline, uninitialized, or already populated.
 */
export async function detectInstallationStatus(
  overrideDbUrl?: string
): Promise<InstallationStatusResult> {
  const dbUrl = overrideDbUrl ?? env.DATABASE_URL;
  const conn = await validateDatabaseConnection(dbUrl);

  const baseDisconnected = (
    status: SystemStatusCode,
    errCode?: string,
    errMsg?: string
  ): InstallationStatusResult => ({
    status,
    isCompleted: false,
    requiresSetup: true,
    databaseReachable: conn.serverStatus === 'CONNECTED',
    databaseAuthenticated: conn.authStatus === 'SUCCESSFUL',
    databasePermissionsValid: conn.permissionsStatus === 'VALID',
    databaseExists: conn.databaseExists,
    tablesInitialized: false,
    migrationsApplied: false,
    adminExists: false,
    settingsConfigured: false,
    sampleDataHandled: false,
    sampleDataChoice: 'PENDING',
    currentStep: conn.serverStatus === 'CONNECTED' ? 2 : 1,
    appName: DEFAULT_APP_NAME,
    companyName: DEFAULT_COMPANY_NAME,
    logoUrl: null,
    appVersion: APP_VERSION,
    errorCode: errCode || conn.errorCode,
    errorMessage: errMsg || conn.errorMessage,
    completedAt: null,
  });

  if (conn.serverStatus !== 'CONNECTED') {
    return baseDisconnected('DB_UNAVAILABLE');
  }
  if (conn.authStatus !== 'SUCCESSFUL') {
    return baseDisconnected('DB_AUTH_FAILED');
  }
  if (conn.permissionsStatus !== 'VALID') {
    return baseDisconnected('DB_PERMISSION_ERROR');
  }
  if (!conn.databaseExists) {
    return {
      status: 'FRESH_INSTALL',
      isCompleted: false,
      requiresSetup: true,
      databaseReachable: true,
      databaseAuthenticated: true,
      databasePermissionsValid: true,
      databaseExists: false,
      tablesInitialized: false,
      migrationsApplied: false,
      adminExists: false,
      settingsConfigured: false,
      sampleDataHandled: false,
      sampleDataChoice: 'PENDING',
      currentStep: 1,
      appName: DEFAULT_APP_NAME,
      companyName: DEFAULT_COMPANY_NAME,
      logoUrl: null,
      appVersion: APP_VERSION,
      completedAt: null,
    };
  }

  const cfg = parseConfiguredDatabaseUrl(dbUrl);
  const req = createRequire(__filename);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { Client } = req('pg') as typeof import('pg');
  const client = new Client(buildMaintenanceConnectionConfig(cfg, cfg.database));

  try {
    await client.connect();

    const tablesRes = await client.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`
    );
    const tableSet = new Set(tablesRes.rows.map((r) => r.tablename));

    const coreTablesPresent =
      tableSet.has('roles') &&
      tableSet.has('permissions') &&
      tableSet.has('users') &&
      tableSet.has('company_settings');

    if (!coreTablesPresent) {
      return {
        status: tableSet.size === 0 ? 'FRESH_INSTALL' : 'SETUP_IN_PROGRESS',
        isCompleted: false,
        requiresSetup: true,
        databaseReachable: true,
        databaseAuthenticated: true,
        databasePermissionsValid: true,
        databaseExists: true,
        tablesInitialized: false,
        migrationsApplied: false,
        adminExists: false,
        settingsConfigured: false,
        sampleDataHandled: false,
        sampleDataChoice: 'PENDING',
        currentStep: 1,
        appName: DEFAULT_APP_NAME,
        companyName: DEFAULT_COMPANY_NAME,
        logoUrl: null,
        appVersion: APP_VERSION,
        completedAt: null,
      };
    }

    const allRequiredTablesExist = REQUIRED_DATABASE_TABLES.every((t) => tableSet.has(t));

    // Check active ADMIN user existence
    const adminRes = await client.query<{ id: number }>(
      `SELECT u.id
       FROM users u
       INNER JOIN roles r ON u."roleId" = r.id
       WHERE r.name = 'ADMIN' AND u."isActive" = true
       ORDER BY u.id ASC
       LIMIT 1`
    );
    const firstAdminId = adminRes.rows[0]?.id ?? null;
    const adminExists = firstAdminId !== null;

    // Check CompanySettings
    const settingsRes = await client.query<{
      appName?: string;
      companyName: string;
      logoUrl: string | null;
      timezone: string;
      dateFormat: string;
      currency: string;
      defaultLanguage?: string;
    }>(`SELECT * FROM company_settings WHERE id = 1 LIMIT 1`);
    const settingsRow = settingsRes.rows[0] ?? null;

    // Check migration bookkeeping
    let migrationsApplied = allRequiredTablesExist;
    if (tableSet.has('_prisma_migrations')) {
      const migRes = await client.query<{ pending_count: number; applied_count: number }>(
        `SELECT
           COUNT(*) FILTER (WHERE finished_at IS NULL AND rolled_back_at IS NULL)::int AS pending_count,
           COUNT(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)::int AS applied_count
         FROM "_prisma_migrations"`
      );
      const pending = migRes.rows[0]?.pending_count ?? 0;
      const applied = migRes.rows[0]?.applied_count ?? 0;
      migrationsApplied = allRequiredTablesExist && pending === 0 && applied > 0;
    }

    // Check SystemInstallation row
    interface SystemInstallRow {
      [key: string]: unknown;
      isCompleted: boolean;
      currentStep: number;
      dbInitialized: boolean;
      migrationsApplied: boolean;
      adminCreated: boolean;
      settingsConfigured: boolean;
      sampleDataHandled: boolean;
      sampleDataChoice: string;
      appName: string;
      appVersion: string;
      completedAt: Date | null;
    }

    let installRow: SystemInstallRow | null = null;

    if (tableSet.has('system_installations')) {
      const instRes = await client.query<SystemInstallRow>(
        `SELECT
           "isCompleted",
           "currentStep",
           "dbInitialized",
           "migrationsApplied",
           "adminCreated",
           "settingsConfigured",
           "sampleDataHandled",
           "sampleDataChoice",
           "appName",
           "appVersion",
           "completedAt"
         FROM system_installations
         WHERE id = 1
         LIMIT 1`
      );
      installRow = instRes.rows[0] ?? null;
    }

    // Sample counts
    const [cCnt, dCnt, iCnt, jCnt, rCnt] = await Promise.all([
      client.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM customers WHERE "isSampleData" = true`),
      client.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM devices WHERE "isSampleData" = true`),
      client.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM inventory WHERE "isSampleData" = true`),
      client.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM job_cards WHERE "isSampleData" = true`),
      tableSet.has('replacements')
        ? client.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM replacements WHERE "isSampleData" = true`)
        : Promise.resolve({ rows: [{ c: 0 }] }),
    ]);

    const sampleCounts = {
      customers: cCnt.rows[0]?.c ?? 0,
      devices: dCnt.rows[0]?.c ?? 0,
      inventory: iCnt.rows[0]?.c ?? 0,
      jobs: jCnt.rows[0]?.c ?? 0,
      replacements: rCnt.rows[0]?.c ?? 0,
      total:
        (cCnt.rows[0]?.c ?? 0) +
        (dCnt.rows[0]?.c ?? 0) +
        (iCnt.rows[0]?.c ?? 0) +
        (jCnt.rows[0]?.c ?? 0) +
        (rCnt.rows[0]?.c ?? 0),
    };

    // Preserve pre-existing configured installations automatically without forcing re-setup
    if (!installRow && adminExists && settingsRow) {
      if (tableSet.has('system_installations')) {
        await client.query(
          `INSERT INTO system_installations (
             "id", "installationId", "appName", "appVersion", "isCompleted", "currentStep",
             "dbInitialized", "migrationsApplied", "adminCreated", "settingsConfigured",
             "sampleDataHandled", "sampleDataChoice", "completedAt", "completedByUserId",
             "installationSource", "updatedAt"
           ) VALUES (1, $1, $2, $3, true, 6, true, true, true, true, true, $4, NOW(), $5, 'EXISTING_SYSTEM', NOW())
           ON CONFLICT ("id") DO NOTHING`,
          [
            crypto.randomUUID(),
            settingsRow.appName || DEFAULT_APP_NAME,
            APP_VERSION,
            sampleCounts.total > 0 ? 'KEEP' : 'CLEAR',
            firstAdminId,
          ]
        );
      }

      return {
        status: 'COMPLETED',
        isCompleted: true,
        requiresSetup: false,
        databaseReachable: true,
        databaseAuthenticated: true,
        databasePermissionsValid: true,
        databaseExists: true,
        tablesInitialized: allRequiredTablesExist,
        migrationsApplied,
        adminExists: true,
        settingsConfigured: true,
        sampleDataHandled: true,
        sampleDataChoice: sampleCounts.total > 0 ? 'KEEP' : 'CLEAR',
        currentStep: 6,
        appName: settingsRow.appName || DEFAULT_APP_NAME,
        companyName: settingsRow.companyName || DEFAULT_COMPANY_NAME,
        logoUrl: settingsRow.logoUrl || null,
        appVersion: APP_VERSION,
        timezone: settingsRow.timezone,
        dateFormat: settingsRow.dateFormat,
        currency: settingsRow.currency,
        defaultLanguage: settingsRow.defaultLanguage || 'en',
        completedAt: new Date().toISOString(),
      };
    }

    if (installRow?.isCompleted) {
      return {
        status: 'COMPLETED',
        isCompleted: true,
        requiresSetup: false,
        databaseReachable: true,
        databaseAuthenticated: true,
        databasePermissionsValid: true,
        databaseExists: true,
        tablesInitialized: allRequiredTablesExist,
        migrationsApplied,
        adminExists,
        settingsConfigured: installRow.settingsConfigured,
        sampleDataHandled: installRow.sampleDataHandled,
        sampleDataChoice: (installRow.sampleDataChoice as 'PENDING' | 'KEEP' | 'CLEAR') || 'KEEP',
        currentStep: 6,
        appName: settingsRow?.appName || installRow.appName || DEFAULT_APP_NAME,
        companyName: settingsRow?.companyName || DEFAULT_COMPANY_NAME,
        logoUrl: settingsRow?.logoUrl || null,
        appVersion: installRow.appVersion || APP_VERSION,
        timezone: settingsRow?.timezone,
        dateFormat: settingsRow?.dateFormat,
        currency: settingsRow?.currency,
        defaultLanguage: settingsRow?.defaultLanguage || 'en',
        completedAt: installRow.completedAt ? new Date(installRow.completedAt).toISOString() : null,
      };
    }

    // Determine exact in-progress resume step
    let computedStep = installRow?.currentStep || 1;
    if (allRequiredTablesExist && adminExists && installRow?.settingsConfigured && installRow?.sampleDataHandled) {
      computedStep = Math.max(computedStep, 6);
    } else if (allRequiredTablesExist && adminExists) {
      computedStep = Math.max(computedStep, 5);
    } else if (allRequiredTablesExist) {
      computedStep = Math.max(computedStep, 4);
    }

    return {
      status: installRow ? 'SETUP_IN_PROGRESS' : 'FRESH_INSTALL',
      isCompleted: false,
      requiresSetup: true,
      databaseReachable: true,
      databaseAuthenticated: true,
      databasePermissionsValid: true,
      databaseExists: true,
      tablesInitialized: allRequiredTablesExist,
      migrationsApplied,
      adminExists,
      settingsConfigured: Boolean(installRow?.settingsConfigured),
      sampleDataHandled: Boolean(installRow?.sampleDataHandled),
      sampleDataChoice: (installRow?.sampleDataChoice as 'PENDING' | 'KEEP' | 'CLEAR') || 'PENDING',
      sampleCounts,
      currentStep: computedStep,
      appName: settingsRow?.appName || installRow?.appName || DEFAULT_APP_NAME,
      companyName: settingsRow?.companyName || DEFAULT_COMPANY_NAME,
      logoUrl: settingsRow?.logoUrl || null,
      appVersion: installRow?.appVersion || APP_VERSION,
      timezone: settingsRow?.timezone || 'Asia/Kolkata',
      dateFormat: settingsRow?.dateFormat || 'DD-MM-YYYY',
      currency: settingsRow?.currency || 'INR',
      defaultLanguage: settingsRow?.defaultLanguage || 'en',
      completedAt: null,
    };
  } catch (err) {
    return baseDisconnected(
      'DB_UNAVAILABLE',
      'DB_INSPECTION_FAILED',
      sanitizeDatabaseErrorMessage(err, 'Unable to inspect database installation state.')
    );
  } finally {
    await client.end().catch(() => {});
  }
}
