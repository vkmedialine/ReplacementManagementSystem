import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { CURRENCY_MAP, SUPPORTED_DATE_FORMATS, SUPPORTED_LANGUAGES } from '../constants/systemDefaults';
import { validateDatabaseConnection } from '../services/setup/db-connection.service';
import { ensureTargetDatabaseExists } from '../services/setup/db-initialization.service';
import { runSafeDatabaseMigrations } from '../services/setup/db-migration.service';
import { createInitialAdministrator } from '../services/setup/admin-setup.service';
import { saveInitialSystemSettings } from '../services/setup/initial-config.service';
import { applySampleDataChoice, getSampleDataCounts } from '../services/setup/sample-data.service';
import { detectInstallationStatus } from '../services/setup/installation-status.service';
import { completeInstallation, verifyInstallationState } from '../services/setup/installation-completion.service';
import { withSetupLock } from '../services/setup/setup-lock.service';

const sampleDataSchema = z.object({
  action: z.enum(['KEEP', 'CLEAR']),
});

/**
 * Safe public endpoint returning current installation status for startup routing.
 * Exposes ZERO database credentials or internal connection details.
 */
export async function getSetupStatus(_req: Request, res: Response, next: NextFunction) {
  try {
    const status = await detectInstallationStatus();

    const safePayload = status.isCompleted
      ? {
          status: status.status,
          isCompleted: true,
          requiresSetup: false,
          appName: status.appName,
          companyName: status.companyName,
          logoUrl: status.logoUrl,
          appVersion: status.appVersion,
          completedAt: status.completedAt,
        }
      : {
          ...status,
          supportedOptions: {
            currencies: Object.entries(CURRENCY_MAP).map(([code, info]) => ({
              code,
              label: info.label,
              symbol: info.symbol,
            })),
            dateFormats: SUPPORTED_DATE_FORMATS,
            languages: SUPPORTED_LANGUAGES,
          },
        };

    res.json({ success: true, data: safePayload });
  } catch (err) {
    next(err);
  }
}

export async function checkDatabaseConnection(_req: Request, res: Response, next: NextFunction) {
  try {
    const result = await validateDatabaseConnection();
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function initializeDatabase(_req: Request, res: Response, next: NextFunction) {
  try {
    const result = await withSetupLock('initialize-database', async () => {
      const dbResult = await ensureTargetDatabaseExists();
      const migrationResult = await runSafeDatabaseMigrations();
      const sampleCounts = await getSampleDataCounts();
      const status = await detectInstallationStatus();
      return {
        database: dbResult,
        migrations: migrationResult,
        sampleCounts,
        status,
      };
    });

    res.json({
      success: true,
      message: 'Database initialized and verified successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function createAdminAccount(req: Request, res: Response, next: NextFunction) {
  try {
    const admin = await withSetupLock('create-admin', () => createInitialAdministrator(req.body));
    res.status(201).json({
      success: true,
      message: 'Super Administrator account created successfully.',
      data: admin,
    });
  } catch (err) {
    next(err);
  }
}

export async function saveInitialConfig(req: Request, res: Response, next: NextFunction) {
  try {
    const settings = await withSetupLock('save-initial-settings', () => saveInitialSystemSettings(req.body));
    res.json({
      success: true,
      message: 'Initial system configuration saved successfully.',
      data: settings,
    });
  } catch (err) {
    next(err);
  }
}

export async function handleSampleData(req: Request, res: Response, next: NextFunction) {
  try {
    const { action } = sampleDataSchema.parse(req.body);
    const result = await withSetupLock('sample-data', () => applySampleDataChoice(action));
    res.json({
      success: true,
      message:
        action === 'CLEAR'
          ? 'Sample data cleared while preserving administrator account and system settings.'
          : 'Sample evaluation data configured successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyInstallation(_req: Request, res: Response, next: NextFunction) {
  try {
    const result = await verifyInstallationState();
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function finishInstallation(_req: Request, res: Response, next: NextFunction) {
  try {
    const result = await withSetupLock('complete-installation', () => completeInstallation());
    res.json({
      success: true,
      message: 'Installation completed successfully. Launching application...',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
