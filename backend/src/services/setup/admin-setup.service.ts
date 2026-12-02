import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/prisma';
import { AppError } from '../../middleware/errorHandler';
import { SYSTEM_PERMISSIONS, SYSTEM_ROLE_DEFS } from '../../constants/systemDefaults';

export const STRONG_PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;

export const createInitialAdminSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(100, 'Full name must be at most 100 characters'),
    username: z
      .string()
      .trim()
      .min(3, 'Username must be at least 3 characters')
      .max(30, 'Username must be at most 30 characters')
      .regex(
        /^[a-zA-Z0-9._-]+$/,
        'Username can only contain letters, numbers, dots, underscores, and hyphens'
      ),
    email: z.string().trim().email('Please enter a valid email address').max(150),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters long')
      .max(128, 'Password is too long')
      .regex(
        STRONG_PASSWORD_REGEX,
        'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'
      ),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type CreateInitialAdminInput = z.infer<typeof createInitialAdminSchema>;

export interface CreatedAdminSummary {
  id: number;
  fullName: string;
  username: string;
  email: string;
  roleName: string;
  roleDisplayName: string;
}

/**
 * Creates the initial Super Administrator account once during first-time setup.
 * Prevents duplicate admin creation and enforces strong password hashing.
 */
export async function createInitialAdministrator(
  payload: unknown,
  db: PrismaClient = defaultPrisma
): Promise<CreatedAdminSummary> {
  const input = createInitialAdminSchema.parse(payload);
  const normalizedUsername = input.username.trim().toLowerCase();
  const normalizedEmail = input.email.trim().toLowerCase();
  const cleanFullName = input.fullName.trim();

  const passwordHash = await bcrypt.hash(input.password, 12);

  const created = await db.$transaction(async (tx) => {
    const installation = await tx.systemInstallation.findUnique({ where: { id: 1 } });
    if (installation?.isCompleted) {
      throw new AppError(
        'Installation is already completed. Administrator creation is locked.',
        403,
        'SETUP_ALREADY_COMPLETED'
      );
    }

    const existingAdmin = await tx.user.findFirst({
      where: {
        role: { name: 'ADMIN' },
      },
      select: { id: true },
    });

    if (existingAdmin) {
      throw new AppError(
        'An administrator account already exists. Duplicate administrator creation via setup is not permitted.',
        409,
        'ADMIN_ALREADY_EXISTS'
      );
    }

    const [usernameCollision, emailCollision] = await Promise.all([
      tx.user.findFirst({
        where: { username: { equals: normalizedUsername, mode: 'insensitive' } },
        select: { id: true },
      }),
      tx.user.findFirst({
        where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
        select: { id: true },
      }),
    ]);

    if (usernameCollision) {
      throw new AppError('This username is already taken.', 409, 'USERNAME_TAKEN');
    }
    if (emailCollision) {
      throw new AppError('This email address is already registered.', 409, 'EMAIL_TAKEN');
    }

    let adminRole = await tx.role.findUnique({ where: { name: 'ADMIN' } });
    if (!adminRole) {
      adminRole = await tx.role.create({
        data: {
          name: 'ADMIN',
          displayName: SYSTEM_ROLE_DEFS.ADMIN.displayName,
          description: SYSTEM_ROLE_DEFS.ADMIN.description,
          isSystem: true,
        },
      });
      for (const perm of SYSTEM_PERMISSIONS) {
        const p = await tx.permission.upsert({
          where: { code: perm.code },
          update: {},
          create: perm,
        });
        await tx.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: adminRole.id, permissionId: p.id } },
          update: {},
          create: { roleId: adminRole.id, permissionId: p.id },
        });
      }
    }

    const user = await tx.user.create({
      data: {
        fullName: cleanFullName,
        username: normalizedUsername,
        email: normalizedEmail,
        passwordHash,
        roleId: adminRole.id,
        isActive: true,
      },
      include: { role: true },
    });

    if (installation) {
      await tx.systemInstallation.update({
        where: { id: 1 },
        data: {
          adminCreated: true,
          completedByUserId: user.id,
          currentStep: Math.max(installation.currentStep, 4),
        },
      });
    }

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: 'SETUP_ADMIN_CREATED',
        entity: 'User',
        entityId: String(user.id),
        details: { username: user.username, role: user.role.name },
      },
    });

    return {
      id: user.id,
      fullName: user.fullName,
      username: user.username,
      email: user.email,
      roleName: user.role.name,
      roleDisplayName: user.role.displayName,
    };
  });

  return created;
}
