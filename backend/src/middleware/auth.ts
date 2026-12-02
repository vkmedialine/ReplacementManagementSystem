import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { AppError } from './errorHandler';

export interface AuthUser {
  id: number;
  email: string;
  username: string;
  fullName: string;
  roleId: number;
  roleName: string;
  roleDisplayName: string;
  permissions: string[];
  technicianId?: number | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required. Please log in.', 401, 'UNAUTHORIZED');
    }

    const token = authHeader.slice(7);
    let payload: any;
    try {
      payload = jwt.verify(token, env.JWT_SECRET) as any;
    } catch {
      throw new AppError('Session expired or invalid token. Please log in again.', 401, 'INVALID_TOKEN');
    }

    const rawUserId = payload?.userId ?? payload?.id ?? payload?.sub;
    const userId = Number(rawUserId);
    if (!rawUserId || isNaN(userId)) {
      throw new AppError('Session expired or invalid token. Please log in again.', 401, 'INVALID_TOKEN');
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
        technicianProfile: { select: { id: true } },
      },
    });

    if (!user || !user.isActive) {
      throw new AppError('Account is inactive or no longer exists.', 401, 'ACCOUNT_INACTIVE');
    }

    req.user = {
      id: user.id,
      email: user.email,
      username: user.username,
      fullName: user.fullName,
      roleId: user.roleId,
      roleName: user.role.name,
      roleDisplayName: user.role.displayName,
      permissions: user.role.permissions.map((rp) => rp.permission.code),
      technicianId: user.technicianProfile?.id ?? null,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requirePermission(...required: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (req.user.roleName === 'ADMIN') {
      return next();
    }
    const hasAll = required.every((perm) => req.user!.permissions.includes(perm));
    if (!hasAll) {
      return next(
        new AppError(
          `Access denied. Missing required permission: ${required.join(', ')}`,
          403,
          'FORBIDDEN'
        )
      );
    }
    next();
  };
}

export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!roles.includes(req.user.roleName)) {
      return next(new AppError('Insufficient role privileges', 403, 'FORBIDDEN'));
    }
    next();
  };
}
