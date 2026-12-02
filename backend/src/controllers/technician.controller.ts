import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { JobStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { generateTechnicianCode } from '../utils/sequence';
import { AppError } from '../middleware/errorHandler';
import { logAudit } from '../utils/audit';

const baseTechnicianSchema = z.object({
  name: z.string().min(2, 'Technician name is required'),
  mobile: z.string().min(7, 'Mobile number is required'),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  specialization: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  isActive: z.boolean().optional().default(true),
  createLoginAccount: z.boolean().optional().default(false),
  updateLoginCredentials: z.boolean().optional().default(false),
  username: z.string().optional().or(z.literal('')).nullable(),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters')
    .optional()
    .or(z.literal(''))
    .nullable(),
});

const technicianSchema = baseTechnicianSchema.superRefine((data, ctx) => {
  if (data.createLoginAccount) {
    if (!data.username || data.username.trim().length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['username'],
        message: 'Username must be at least 3 characters when creating a login account',
      });
    }
    if (!data.password || data.password.trim().length < 6) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['password'],
        message: 'Password must be at least 6 characters',
      });
    }
  }
});

type DbTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function createTechnicianLoginUser(
  tx: DbTx,
  params: {
    username: string;
    email?: string | null;
    password: string;
    fullName: string;
    phone: string;
    isActive: boolean;
  }
): Promise<number> {
  const cleanUsername = params.username.trim().toLowerCase();
  const cleanEmail = params.email?.trim().toLowerCase() || `${cleanUsername}@technician.local`;

  const [usernameTaken, emailTaken, techRole] = await Promise.all([
    tx.user.findFirst({
      where: { username: { equals: cleanUsername, mode: 'insensitive' } },
      select: { id: true },
    }),
    tx.user.findFirst({
      where: { email: { equals: cleanEmail, mode: 'insensitive' } },
      select: { id: true },
    }),
    tx.role.findUnique({ where: { name: 'TECHNICIAN' } }),
  ]);

  if (usernameTaken) {
    throw new AppError('Username is already taken by another account.', 409);
  }
  if (emailTaken) {
    throw new AppError('Email address is already in use by another account.', 409);
  }
  if (!techRole) {
    throw new AppError('Technician role not configured', 500);
  }

  const user = await tx.user.create({
    data: {
      email: cleanEmail,
      username: cleanUsername,
      passwordHash: await bcrypt.hash(params.password.trim(), 10),
      fullName: params.fullName.trim(),
      phone: params.phone.trim(),
      roleId: techRole.id,
      isActive: params.isActive,
    },
  });

  return user.id;
}

export async function listTechnicians(_req: Request, res: Response, next: NextFunction) {
  try {
    const technicians = await prisma.technician.findMany({
      orderBy: { name: 'asc' },
      include: {
        user: { select: { id: true, username: true, email: true, isActive: true } },
        assignedJobs: {
          select: {
            id: true,
            jobNumber: true,
            status: true,
            totalAmount: true,
            registrationDate: true,
            completedAt: true,
            deliveredAt: true,
          },
        },
      },
    });

    const enriched = technicians.map((t) => {
      const totalAssigned = t.assignedJobs.length;
      const completed = t.assignedJobs.filter(
        (j) => j.status === JobStatus.READY_FOR_DELIVERY || j.status === JobStatus.DELIVERED
      ).length;
      const pending = t.assignedJobs.filter(
        (j) =>
          j.status !== JobStatus.READY_FOR_DELIVERY &&
          j.status !== JobStatus.DELIVERED &&
          j.status !== JobStatus.CANCELLED
      ).length;
      const cancelled = t.assignedJobs.filter((j) => j.status === JobStatus.CANCELLED).length;
      const revenueGenerated = t.assignedJobs
        .filter((j) => j.status !== JobStatus.CANCELLED)
        .reduce((s, j) => s + Number(j.totalAmount), 0);
      const completionRate = totalAssigned > 0 ? Math.round((completed / totalAssigned) * 100) : 0;

      const { assignedJobs: _jobs, ...profile } = t;
      return {
        ...profile,
        stats: {
          totalAssigned,
          completed,
          pending,
          cancelled,
          completionRate,
          revenueGenerated: Number(revenueGenerated.toFixed(2)),
        },
      };
    });

    res.json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
}

export async function getTechnicianById(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const technician = await prisma.technician.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, username: true, email: true, isActive: true } },
        assignedJobs: {
          orderBy: { registrationDate: 'desc' },
          include: {
            customer: { select: { id: true, name: true, mobile: true } },
            device: { select: { category: true, brand: true, modelNumber: true } },
          },
        },
        diagnoses: {
          take: 20,
          orderBy: { createdAt: 'desc' },
          include: { jobCard: { select: { id: true, jobNumber: true } } },
        },
      },
    });

    if (!technician) throw new AppError('Technician not found', 404);
    res.json({ success: true, data: technician });
  } catch (err) {
    next(err);
  }
}

export async function createTechnician(req: Request, res: Response, next: NextFunction) {
  try {
    const data = technicianSchema.parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      let userId: number | null = null;
      if (data.createLoginAccount && data.username && data.password) {
        userId = await createTechnicianLoginUser(tx, {
          username: data.username,
          email: data.email,
          password: data.password,
          fullName: data.name,
          phone: data.mobile,
          isActive: data.isActive ?? true,
        });
      }

      const employeeCode = await generateTechnicianCode(tx);
      return tx.technician.create({
        data: {
          userId,
          employeeCode,
          name: data.name.trim(),
          mobile: data.mobile.trim(),
          email: data.email?.trim() || null,
          specialization: data.specialization?.trim() || null,
          notes: data.notes?.trim() || null,
          isActive: data.isActive,
        },
        include: {
          user: { select: { id: true, username: true, email: true, isActive: true } },
        },
      });
    });

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE',
      entity: 'Technician',
      entityId: created.id,
      details: {
        employeeCode: created.employeeCode,
        name: created.name,
        hasLoginAccount: Boolean(created.userId),
      },
      req,
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
}

export async function updateTechnician(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid technician ID', 400);
    }
    const existing = await prisma.technician.findUnique({
      where: { id },
      include: { user: { select: { id: true, username: true, email: true } } },
    });
    if (!existing) throw new AppError('Technician not found', 404);

    const data = baseTechnicianSchema.partial().parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      let linkedUserId = existing.userId;

      // Option 1: Existing technician has no login account yet, create one if checkbox checked
      if (!linkedUserId && data.createLoginAccount) {
        const cleanUname = data.username?.trim() || '';
        const cleanPass = data.password?.trim() || '';
        if (cleanUname.length < 3) {
          throw new AppError('Username must be at least 3 characters when creating a login account.', 400);
        }
        if (cleanPass.length < 6) {
          throw new AppError('Password must be at least 6 characters when creating a login account.', 400);
        }
        linkedUserId = await createTechnicianLoginUser(tx, {
          username: cleanUname,
          email: data.email !== undefined ? data.email : existing.email,
          password: cleanPass,
          fullName: data.name ?? existing.name,
          phone: data.mobile ?? existing.mobile,
          isActive: data.isActive ?? existing.isActive,
        });
      }

      // Option 2: Existing technician already has a login account, update credentials if requested
      if (existing.userId && data.updateLoginCredentials) {
        const cleanUname = data.username?.trim().toLowerCase();
        if (cleanUname !== undefined) {
          if (cleanUname.length < 3) {
            throw new AppError('Username must be at least 3 characters.', 400);
          }
          if (cleanUname !== existing.user?.username.toLowerCase()) {
            const collision = await tx.user.findFirst({
              where: {
                username: { equals: cleanUname, mode: 'insensitive' },
                id: { not: existing.userId },
              },
              select: { id: true },
            });
            if (collision) {
              throw new AppError('Username is already taken by another account.', 409);
            }
          }
        }

        const cleanEmail = data.email?.trim().toLowerCase();
        if (cleanEmail && cleanEmail !== existing.user?.email.toLowerCase()) {
          const emailCollision = await tx.user.findFirst({
            where: {
              email: { equals: cleanEmail, mode: 'insensitive' },
              id: { not: existing.userId },
            },
            select: { id: true },
          });
          if (emailCollision) {
            throw new AppError('Email address is already in use by another account.', 409);
          }
        }

        const nextPasswordHash =
          data.password && data.password.trim().length >= 6
            ? await bcrypt.hash(data.password.trim(), 10)
            : undefined;

        await tx.user.update({
          where: { id: existing.userId },
          data: {
            ...(cleanUname && { username: cleanUname }),
            ...(cleanEmail && { email: cleanEmail }),
            ...(data.name !== undefined && { fullName: data.name.trim() }),
            ...(data.mobile !== undefined && { phone: data.mobile.trim() }),
            ...(data.isActive !== undefined && { isActive: data.isActive }),
            ...(nextPasswordHash && { passwordHash: nextPasswordHash }),
          },
        });
      }

      return tx.technician.update({
        where: { id },
        data: {
          ...(linkedUserId !== existing.userId && { userId: linkedUserId }),
          ...(data.name !== undefined && { name: data.name.trim() }),
          ...(data.mobile !== undefined && { mobile: data.mobile.trim() }),
          ...(data.email !== undefined && { email: data.email?.trim() || null }),
          ...(data.specialization !== undefined && { specialization: data.specialization?.trim() || null }),
          ...(data.notes !== undefined && { notes: data.notes?.trim() || null }),
          ...(data.isActive !== undefined && { isActive: data.isActive }),
        },
        include: {
          user: { select: { id: true, username: true, email: true, isActive: true } },
        },
      });
    });

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE',
      entity: 'Technician',
      entityId: updated.id,
      details: {
        employeeCode: updated.employeeCode,
        name: updated.name,
        isActive: updated.isActive,
        hasLoginAccount: Boolean(updated.userId),
      },
      req,
    });

    res.json({ success: true, data: updated, message: 'Technician updated successfully' });
  } catch (err) {
    next(err);
  }
}

export async function deleteTechnician(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid technician ID', 400);
    }

    const existing = await prisma.technician.findUnique({ where: { id } });
    if (!existing) throw new AppError('Technician not found', 404);

    await prisma.$transaction(async (tx) => {
      await tx.jobCard.updateMany({ where: { technicianId: id }, data: { technicianId: null } });
      await tx.jobDiagnosis.updateMany({ where: { technicianId: id }, data: { technicianId: null } });
      await tx.jobAssignment.deleteMany({ where: { technicianId: id } });
      await tx.technician.delete({ where: { id } });
    });

    await logAudit({
      userId: req.user?.id,
      action: 'DELETE',
      entity: 'Technician',
      entityId: id,
      details: { employeeCode: existing.employeeCode, name: existing.name },
      req,
    });

    res.json({ success: true, message: 'Technician deleted successfully' });
  } catch (err) {
    next(err);
  }
}
