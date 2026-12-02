import { Request } from 'express';
import { prisma } from '../config/prisma';
import { Prisma } from '@prisma/client';

export async function logAudit(params: {
  userId?: number | null;
  action: string;
  entity: string;
  entityId?: string | number | null;
  details?: Record<string, unknown>;
  req?: Request;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId ?? null,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId != null ? String(params.entityId) : null,
        details: (params.details ?? {}) as Prisma.InputJsonValue,
        ipAddress: params.req?.ip || params.req?.socket?.remoteAddress || null,
        userAgent: params.req?.headers['user-agent'] || null,
      },
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}
