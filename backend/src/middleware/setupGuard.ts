import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { detectInstallationStatus } from '../services/setup/installation-status.service';
import { assertSafeSetupRequestOrigin } from '../services/setup/setup-lock.service';

/**
 * Blocks access to setup mutation/execution routes once installation is completed.
 * Also applies Origin/Referer CSRF verification on mutating setup requests.
 */
export async function requireSetupIncomplete(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      assertSafeSetupRequestOrigin(req);
    }

    const status = await detectInstallationStatus();
    if (status.isCompleted) {
      throw new AppError(
        'Setup wizard is locked because system installation has already been completed.',
        403,
        'SETUP_ALREADY_COMPLETED'
      );
    }

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Prevents accessing main application API routes before first-time setup is finished.
 * Uses pooled Prisma query for the fast path once installed, falling back to full detection.
 */
export async function requireSetupCompleted(
  _req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    try {
      const inst = await prisma.systemInstallation.findUnique({
        where: { id: 1 },
        select: { isCompleted: true },
      });
      if (inst?.isCompleted) {
        return next();
      }
    } catch {
      // Table or DB may not exist yet; fall through to full diagnostic check
    }

    const status = await detectInstallationStatus();
    if (!status.isCompleted) {
      throw new AppError(
        status.errorMessage ||
          'System setup is incomplete. Complete first-time setup before accessing the application.',
        503,
        status.status === 'DB_UNAVAILABLE' ||
          status.status === 'DB_AUTH_FAILED' ||
          status.status === 'DB_PERMISSION_ERROR'
          ? status.status
          : 'SETUP_REQUIRED'
      );
    }
    return next();
  } catch (err) {
    return next(err);
  }
}
