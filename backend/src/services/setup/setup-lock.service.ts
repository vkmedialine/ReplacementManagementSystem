import fs from 'fs';
import os from 'os';
import path from 'path';
import { Request } from 'express';
import { AppError } from '../../middleware/errorHandler';
import { isAllowedCorsOrigin } from '../../config/env';

const LOCK_TTL_MS = 2 * 60 * 1000; // 2 minutes stale-lock protection
let inMemoryOperationLock: string | null = null;

function resolveLockFilePath(): string {
  const candidates = [
    path.resolve(process.cwd(), '.setup-wizard.lock'),
    path.join(os.tmpdir(), 'scms-setup-wizard.lock'),
  ];
  for (const candidate of candidates) {
    try {
      fs.accessSync(path.dirname(candidate), fs.constants.W_OK);
      return candidate;
    } catch {
      // try next path
    }
  }
  return candidates[1];
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function acquireFileLock(operation: string): string | null {
  const lockPath = resolveLockFilePath();
  const payload = JSON.stringify({
    pid: process.pid,
    operation,
    acquiredAt: Date.now(),
  });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(lockPath, 'wx', 0o600);
      fs.writeFileSync(fd, payload, 'utf8');
      fs.closeSync(fd);
      return lockPath;
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr.code !== 'EEXIST') {
        return null;
      }
      try {
        const existingRaw = fs.readFileSync(lockPath, 'utf8');
        const existing = JSON.parse(existingRaw) as { pid?: number; acquiredAt?: number };
        const ageMs = Date.now() - (existing.acquiredAt || 0);
        const ownerAlive = existing.pid ? isPidAlive(existing.pid) : false;
        if (ageMs > LOCK_TTL_MS || !ownerAlive) {
          fs.unlinkSync(lockPath);
          continue;
        }
      } catch {
        // Corrupt or racing lock file; check mtime before giving up
        try {
          const stat = fs.statSync(lockPath);
          if (Date.now() - stat.mtimeMs > LOCK_TTL_MS) {
            fs.unlinkSync(lockPath);
            continue;
          }
        } catch {
          continue;
        }
      }
      throw new AppError(
        'Another setup operation is already in progress. Please wait for it to finish.',
        409,
        'SETUP_LOCKED'
      );
    }
  }
  return null;
}

function releaseFileLock(lockPath: string | null) {
  if (!lockPath) return;
  try {
    if (fs.existsSync(lockPath)) {
      fs.unlinkSync(lockPath);
    }
  } catch {
    // non-fatal cleanup error
  }
}

/**
 * Ensures only one setup mutation runs at a time across requests and processes.
 */
export async function withSetupLock<T>(operation: string, task: () => Promise<T>): Promise<T> {
  if (inMemoryOperationLock) {
    throw new AppError(
      'Another setup operation is already in progress. Please wait for it to finish.',
      409,
      'SETUP_LOCKED'
    );
  }

  inMemoryOperationLock = operation;
  const lockPath = acquireFileLock(operation);

  try {
    return await task();
  } finally {
    releaseFileLock(lockPath);
    inMemoryOperationLock = null;
  }
}

/**
 * Validates same-origin / allowed origin for state-changing setup endpoints (CSRF protection).
 */
export function assertSafeSetupRequestOrigin(req: Request): void {
  const origin = req.headers.origin;
  const referer = req.headers.referer;

  if (origin) {
    const requestHost = req.get('host');
    try {
      const originUrl = new URL(origin);
      const matchesHost = Boolean(requestHost && originUrl.host === requestHost);
      if (!matchesHost && !isAllowedCorsOrigin(origin)) {
        throw new AppError('Cross-origin setup requests are not permitted.', 403, 'CSRF_ORIGIN_BLOCKED');
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('Invalid request origin header.', 403, 'CSRF_ORIGIN_BLOCKED');
    }
    return;
  }

  if (referer) {
    try {
      const refUrl = new URL(referer);
      const requestHost = req.get('host');
      if (requestHost && refUrl.host !== requestHost && !isAllowedCorsOrigin(refUrl.origin)) {
        throw new AppError('Cross-origin setup requests are not permitted.', 403, 'CSRF_ORIGIN_BLOCKED');
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('Invalid request referer header.', 403, 'CSRF_ORIGIN_BLOCKED');
    }
  }
}

/**
 * Strips credentials, URLs, and sensitive host/user metadata from database error messages.
 */
export function sanitizeDatabaseErrorMessage(err: unknown, fallback = 'Database operation failed.'): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return fallback;

  return raw
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, 'postgresql://[REDACTED]')
    .replace(/password(?:=|:)\s*[^\s,;)]+/gi, 'password=[REDACTED]')
    .replace(/user\s+"[^"]+"/gi, 'user "[REDACTED]"')
    .replace(/role\s+"[^"]+"/gi, 'role "[REDACTED]"')
    .trim()
    .slice(0, 300) || fallback;
}
