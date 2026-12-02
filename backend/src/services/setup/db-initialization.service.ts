import { createRequire } from 'module';
import { AppError } from '../../middleware/errorHandler';
import {
  buildMaintenanceConnectionConfig,
  parseConfiguredDatabaseUrl,
  validateDatabaseConnection,
} from './db-connection.service';
import { sanitizeDatabaseErrorMessage } from './setup-lock.service';

export interface DatabaseInitResult {
  databaseName: string;
  created: boolean;
  alreadyExisted: boolean;
}

function quotePgIdentifier(identifier: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_-]{0,62}$/.test(identifier)) {
    throw new AppError('Invalid database identifier.', 400, 'INVALID_DB_IDENTIFIER');
  }
  return `"${identifier.replace(/"/g, '""')}"`;
}

/**
 * Ensures the target PostgreSQL database exists.
 * Never drops, overwrites, or resets an existing database.
 */
export async function ensureTargetDatabaseExists(overrideUrl?: string): Promise<DatabaseInitResult> {
  const connCheck = await validateDatabaseConnection(overrideUrl);

  if (connCheck.serverStatus !== 'CONNECTED') {
    throw new AppError(
      connCheck.errorMessage || 'Database server is unreachable.',
      503,
      connCheck.errorCode || 'DB_UNAVAILABLE'
    );
  }
  if (connCheck.authStatus !== 'SUCCESSFUL') {
    throw new AppError(
      connCheck.errorMessage || 'Database authentication failed.',
      401,
      connCheck.errorCode || 'DB_AUTH_FAILED'
    );
  }

  const cfg = parseConfiguredDatabaseUrl(overrideUrl);
  if (connCheck.databaseExists) {
    if (!connCheck.canWriteSchema) {
      throw new AppError(
        connCheck.errorMessage || 'Insufficient database schema permissions.',
        403,
        'INSUFFICIENT_PRIVILEGES'
      );
    }
    return {
      databaseName: cfg.database,
      created: false,
      alreadyExisted: true,
    };
  }

  if (!connCheck.canCreateDatabase) {
    throw new AppError(
      'Database does not exist and configured database user lacks CREATEDB permission.',
      403,
      'MISSING_CREATEDB_PRIVILEGE'
    );
  }

  const req = createRequire(__filename);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { Client } = req('pg') as typeof import('pg');

  let lastErr: unknown;
  for (const maintDb of ['postgres', 'template1']) {
    const client = new Client(buildMaintenanceConnectionConfig(cfg, maintDb));
    try {
      await client.connect();
      const existsRes = await client.query<{ exists: number }>(
        'SELECT 1 AS exists FROM pg_database WHERE datname = $1',
        [cfg.database]
      );
      if ((existsRes.rowCount ?? 0) > 0) {
        return {
          databaseName: cfg.database,
          created: false,
          alreadyExisted: true,
        };
      }

      const quotedDb = quotePgIdentifier(cfg.database);
      await client.query(`CREATE DATABASE ${quotedDb}`);
      return {
        databaseName: cfg.database,
        created: true,
        alreadyExisted: false,
      };
    } catch (err) {
      lastErr = err;
      const pgErr = err as { code?: string };
      // Concurrent race or already created
      if (pgErr.code === '42P04') {
        return {
          databaseName: cfg.database,
          created: false,
          alreadyExisted: true,
        };
      }
      if (pgErr.code === '3D000' && maintDb === 'postgres') {
        continue;
      }
      throw new AppError(
        sanitizeDatabaseErrorMessage(err, 'Failed to create target database.'),
        500,
        pgErr.code || 'DB_CREATION_FAILED'
      );
    } finally {
      await client.end().catch(() => {});
    }
  }

  throw new AppError(
    sanitizeDatabaseErrorMessage(lastErr, 'Failed to create target database.'),
    500,
    'DB_CREATION_FAILED'
  );
}
