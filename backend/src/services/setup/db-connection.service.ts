import net from 'net';
import { createRequire } from 'module';
import { env } from '../../config/env';
import { sanitizeDatabaseErrorMessage } from './setup-lock.service';

export type ServerStatus = 'CONNECTED' | 'FAILED';
export type AuthStatus = 'SUCCESSFUL' | 'FAILED';
export type PermissionsStatus = 'VALID' | 'INVALID';

export interface ParsedDatabaseConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  connectionString: string;
  ssl: boolean;
}

export interface DatabaseValidationResult {
  serverStatus: ServerStatus;
  authStatus: AuthStatus;
  permissionsStatus: PermissionsStatus;
  databaseExists: boolean;
  canCreateDatabase: boolean;
  canWriteSchema: boolean;
  latencyMs: number;
  errorCode?: string;
  errorMessage?: string;
  checkedAt: string;
}

function loadPgClient(): typeof import('pg').Client | null {
  try {
    const req = createRequire(__filename);
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const pg = req('pg') as typeof import('pg');
    return pg.Client;
  } catch {
    return null;
  }
}

export function parseConfiguredDatabaseUrl(rawUrl = env.DATABASE_URL): ParsedDatabaseConfig {
  if (!rawUrl || !rawUrl.trim()) {
    throw new Error('DATABASE_URL is not configured.');
  }

  const parsed = new URL(rawUrl.trim());
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'postgresql:' && protocol !== 'postgres:') {
    throw new Error('Unsupported database protocol in configuration.');
  }

  const dbName = parsed.pathname.replace(/^\/+/, '').trim() || 'service_center_db';
  if (!/^[a-zA-Z_][a-zA-Z0-9_-]{0,62}$/.test(dbName)) {
    throw new Error('Configured database name contains invalid characters.');
  }

  const sslMode = parsed.searchParams.get('sslmode');
  const ssl = sslMode === 'require' || sslMode === 'verify-full' || sslMode === 'verify-ca';

  return {
    host: parsed.hostname || 'localhost',
    port: Number(parsed.port || 5432),
    database: dbName,
    user: decodeURIComponent(parsed.username || 'postgres'),
    password: decodeURIComponent(parsed.password || ''),
    connectionString: rawUrl.trim(),
    ssl,
  };
}

export function buildMaintenanceConnectionConfig(cfg: ParsedDatabaseConfig, maintenanceDb = 'postgres') {
  return {
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: maintenanceDb,
    connectionTimeoutMillis: 4000,
    query_timeout: 5000,
    ...(cfg.ssl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

function checkTcpHostPort(host: string, port: number, timeoutMs = 2500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (ok: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function isTcpServerReachable(host: string, port: number): Promise<boolean> {
  if (await checkTcpHostPort(host, port)) return true;
  if (host.toLowerCase() === 'localhost') {
    if (await checkTcpHostPort('127.0.0.1', port)) return true;
    if (await checkTcpHostPort('::1', port)) return true;
  }
  return false;
}

/**
 * Validates database server connectivity, authentication credentials, and DDL privileges
 * strictly from server-side configuration without leaking credentials.
 */
export async function validateDatabaseConnection(
  overrideUrl?: string
): Promise<DatabaseValidationResult> {
  const start = Date.now();
  const checkedAt = new Date().toISOString();

  let cfg: ParsedDatabaseConfig;
  try {
    cfg = parseConfiguredDatabaseUrl(overrideUrl ?? env.DATABASE_URL);
  } catch (err) {
    return {
      serverStatus: 'FAILED',
      authStatus: 'FAILED',
      permissionsStatus: 'INVALID',
      databaseExists: false,
      canCreateDatabase: false,
      canWriteSchema: false,
      latencyMs: Date.now() - start,
      errorCode: 'DB_CONFIG_INVALID',
      errorMessage: sanitizeDatabaseErrorMessage(err, 'Database configuration is missing or invalid.'),
      checkedAt,
    };
  }

  const reachable = await isTcpServerReachable(cfg.host, cfg.port);
  if (!reachable) {
    return {
      serverStatus: 'FAILED',
      authStatus: 'FAILED',
      permissionsStatus: 'INVALID',
      databaseExists: false,
      canCreateDatabase: false,
      canWriteSchema: false,
      latencyMs: Date.now() - start,
      errorCode: 'ECONNREFUSED',
      errorMessage: 'Unable to reach the configured database server. Verify that PostgreSQL is running.',
      checkedAt,
    };
  }

  const PgClient = loadPgClient();
  if (!PgClient) {
    return {
      serverStatus: 'FAILED',
      authStatus: 'FAILED',
      permissionsStatus: 'INVALID',
      databaseExists: false,
      canCreateDatabase: false,
      canWriteSchema: false,
      latencyMs: Date.now() - start,
      errorCode: 'PG_DRIVER_MISSING',
      errorMessage: 'PostgreSQL client driver is not available on the server.',
      checkedAt,
    };
  }

  // Stage 1: Try connecting directly to target database
  const targetClient = new PgClient(buildMaintenanceConnectionConfig(cfg, cfg.database));
  try {
    await targetClient.connect();
    const privRes = await targetClient.query<{
      can_use_schema: boolean;
      can_create_schema: boolean;
      can_create_db: boolean;
      is_super: boolean;
    }>(`
      SELECT
        has_schema_privilege(current_user, 'public', 'USAGE') AS can_use_schema,
        has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_schema,
        has_database_privilege(current_user, current_database(), 'CREATE') AS can_create_db,
        (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS is_super
    `);
    const row = privRes.rows[0];
    const canWriteSchema = Boolean(
      row && (row.is_super || (row.can_use_schema && row.can_create_schema))
    );

    const roleRes = await targetClient.query<{ rolsuper: boolean; rolcreatedb: boolean }>(
      `SELECT rolsuper, rolcreatedb FROM pg_roles WHERE rolname = current_user`
    );
    const canCreateDatabase = Boolean(
      roleRes.rows[0] && (roleRes.rows[0].rolsuper || roleRes.rows[0].rolcreatedb)
    );

    return {
      serverStatus: 'CONNECTED',
      authStatus: 'SUCCESSFUL',
      permissionsStatus: canWriteSchema ? 'VALID' : 'INVALID',
      databaseExists: true,
      canCreateDatabase,
      canWriteSchema,
      latencyMs: Date.now() - start,
      ...(canWriteSchema
        ? {}
        : {
            errorCode: 'INSUFFICIENT_PRIVILEGES',
            errorMessage: 'Database user does not have CREATE/USAGE privileges on schema public.',
          }),
      checkedAt,
    };
  } catch (err) {
    const pgErr = err as { code?: string; message?: string };

    // 3D000 = database does not exist yet (auth may still be valid -> verify via maintenance DB)
    if (pgErr.code !== '3D000') {
      const isAuthErr =
        pgErr.code === '28P01' ||
        pgErr.code === '28000' ||
        /password authentication failed/i.test(pgErr.message || '');

      return {
        serverStatus: 'CONNECTED',
        authStatus: isAuthErr ? 'FAILED' : 'FAILED',
        permissionsStatus: 'INVALID',
        databaseExists: false,
        canCreateDatabase: false,
        canWriteSchema: false,
        latencyMs: Date.now() - start,
        errorCode: pgErr.code || 'DB_AUTH_FAILED',
        errorMessage: isAuthErr
          ? 'Database authentication failed. Check the configured database username and password.'
          : sanitizeDatabaseErrorMessage(err, 'Failed to connect to database.'),
        checkedAt,
      };
    }
  } finally {
    await targetClient.end().catch(() => {});
  }

  // Stage 2: Target DB does not exist yet; authenticate against maintenance DB ('postgres' or 'template1')
  for (const maintDb of ['postgres', 'template1']) {
    const maintClient = new PgClient(buildMaintenanceConnectionConfig(cfg, maintDb));
    try {
      await maintClient.connect();
      const roleRes = await maintClient.query<{ rolsuper: boolean; rolcreatedb: boolean }>(
        `SELECT rolsuper, rolcreatedb FROM pg_roles WHERE rolname = current_user`
      );
      const canCreateDb = Boolean(
        roleRes.rows[0] && (roleRes.rows[0].rolsuper || roleRes.rows[0].rolcreatedb)
      );

      return {
        serverStatus: 'CONNECTED',
        authStatus: 'SUCCESSFUL',
        permissionsStatus: canCreateDb ? 'VALID' : 'INVALID',
        databaseExists: false,
        canCreateDatabase: canCreateDb,
        canWriteSchema: canCreateDb,
        latencyMs: Date.now() - start,
        ...(canCreateDb
          ? {}
          : {
              errorCode: 'MISSING_CREATEDB_PRIVILEGE',
              errorMessage:
                'Target database does not exist and configured database user lacks CREATEDB permission.',
            }),
        checkedAt,
      };
    } catch (err) {
      const pgErr = err as { code?: string; message?: string };
      if (pgErr.code === '3D000' && maintDb === 'postgres') {
        continue;
      }
      const isAuthErr =
        pgErr.code === '28P01' ||
        pgErr.code === '28000' ||
        /password authentication failed/i.test(pgErr.message || '');

      return {
        serverStatus: 'CONNECTED',
        authStatus: 'FAILED',
        permissionsStatus: 'INVALID',
        databaseExists: false,
        canCreateDatabase: false,
        canWriteSchema: false,
        latencyMs: Date.now() - start,
        errorCode: pgErr.code || 'DB_AUTH_FAILED',
        errorMessage: isAuthErr
          ? 'Database authentication failed. Check the configured database username and password.'
          : sanitizeDatabaseErrorMessage(err, 'Database authentication check failed.'),
        checkedAt,
      };
    } finally {
      await maintClient.end().catch(() => {});
    }
  }

  return {
    serverStatus: 'CONNECTED',
    authStatus: 'FAILED',
    permissionsStatus: 'INVALID',
    databaseExists: false,
    canCreateDatabase: false,
    canWriteSchema: false,
    latencyMs: Date.now() - start,
    errorCode: 'DB_UNVERIFIED',
    errorMessage: 'Unable to authenticate against maintenance database.',
    checkedAt,
  };
}
