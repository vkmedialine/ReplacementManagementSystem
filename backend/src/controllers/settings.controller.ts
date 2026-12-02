import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { encryptText } from '../utils/crypto';
import { AppError } from '../middleware/errorHandler';
import { logAudit } from '../utils/audit';
import { clearSampleDataRecords } from '../services/setup/sample-data.service';

const updateSettingsSchema = z.object({
  appName: z.string().trim().min(2, 'Subtitle / Application name must be at least 2 characters').max(100).optional(),
  companyName: z.string().trim().min(2).optional(),
  defaultLanguage: z.string().min(2).max(10).optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  mobile: z.string().optional(),
  whatsappNumber: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  website: z.string().optional().nullable(),
  gstin: z.string().optional().nullable(),
  invoicePrefix: z.string().min(1).max(10).optional(),
  jobCardPrefix: z.string().min(1).max(10).optional(),
  receiptPrefix: z.string().min(1).max(10).optional(),
  termsAndConditions: z.string().optional(),
  currency: z.string().optional(),
  currencySymbol: z.string().optional(),
  dateFormat: z.string().optional(),
  timezone: z.string().optional(),
  defaultGstRate: z.coerce.number().min(0).max(50).optional(),
  enableGst: z.boolean().optional(),
  defaultReceiptFormat: z.enum(['A4', 'THERMAL_80', 'THERMAL_58']).optional(),
  defaultPrinterFormat: z.enum(['A4', 'THERMAL_80', 'THERMAL_58']).optional(),
  whatsappEnabled: z.boolean().optional(),
  whatsappDeliveryMode: z.enum(['CLOUD_API', 'WHATSAPP_WEB', 'WHATSAPP_APP']).optional(),
  whatsappAutoNotify: z.boolean().optional(),
  whatsappPhoneNumberId: z.string().optional().nullable(),
  whatsappBusinessAccountId: z.string().optional().nullable(),
  whatsappAccessToken: z.string().optional().nullable(),
  whatsappWebhookVerifyToken: z.string().optional().nullable(),
  notifyOnStatuses: z.array(z.string()).optional(),
});

const createUserSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  username: z.string().min(3),
  password: z.string().min(6),
  phone: z.string().optional().nullable(),
  roleId: z.coerce.number().int().positive(),
  isActive: z.boolean().optional().default(true),
});

const updateUserSchema = z.object({
  fullName: z.string().min(2).optional(),
  email: z.string().email().optional(),
  username: z.string().min(3).optional(),
  phone: z.string().optional().nullable(),
  roleId: z.coerce.number().int().positive().optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(6).optional().or(z.literal('')),
});

export async function getSettings(_req: Request, res: Response, next: NextFunction) {
  try {
    const settings = await prisma.companySettings.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1 },
    });

    // Never leak raw encrypted WhatsApp token to frontend
    const { whatsappAccessTokenEncrypted, ...safe } = settings;
    res.json({
      success: true,
      data: {
        ...safe,
        hasWhatsappAccessToken: Boolean(whatsappAccessTokenEncrypted),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const data = updateSettingsSchema.parse(req.body);
    const { whatsappAccessToken, notifyOnStatuses, ...rest } = data;

    const updateData: Prisma.CompanySettingsUpdateInput = {
      ...rest,
      ...(notifyOnStatuses !== undefined && {
        notifyOnStatuses: notifyOnStatuses as Prisma.InputJsonValue,
      }),
      ...(whatsappAccessToken && whatsappAccessToken.trim().length > 0 && {
        whatsappAccessTokenEncrypted: encryptText(whatsappAccessToken.trim()),
      }),
    };

    const updated = await prisma.companySettings.upsert({
      where: { id: 1 },
      update: updateData,
      create: { id: 1 },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE_SETTINGS',
      entity: 'CompanySettings',
      entityId: 1,
      req,
    });

    const { whatsappAccessTokenEncrypted, ...safe } = updated;
    res.json({
      success: true,
      data: { ...safe, hasWhatsappAccessToken: Boolean(whatsappAccessTokenEncrypted) },
    });
  } catch (err) {
    next(err);
  }
}

export async function uploadCompanyLogo(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.file) throw new AppError('Logo image file is required', 400);
    const logoUrl = `/uploads/${req.file.filename}`;
    const updated = await prisma.companySettings.update({
      where: { id: 1 },
      data: { logoUrl },
    });
    res.json({ success: true, data: { logoUrl: updated.logoUrl } });
  } catch (err) {
    next(err);
  }
}

export async function listUsers(_req: Request, res: Response, next: NextFunction) {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        phone: true,
        isActive: true,
        roleId: true,
        lastLoginAt: true,
        createdAt: true,
        role: { select: { id: true, name: true, displayName: true } },
      },
    });
    res.json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
}

export async function createUser(req: Request, res: Response, next: NextFunction) {
  try {
    const data = createUserSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await prisma.user.create({
      data: {
        fullName: data.fullName.trim(),
        email: data.email.trim().toLowerCase(),
        username: data.username.trim().toLowerCase(),
        passwordHash,
        phone: data.phone?.trim() || null,
        roleId: data.roleId,
        isActive: data.isActive,
      },
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        phone: true,
        isActive: true,
        roleId: true,
        role: { select: { id: true, name: true, displayName: true } },
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE_USER',
      entity: 'User',
      entityId: user.id,
      details: { username: user.username, role: user.role.name },
      req,
    });

    res.status(201).json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

export async function updateUser(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = updateUserSchema.parse(req.body);

    const existingUser = await prisma.user.findUnique({
      where: { id },
      include: { role: true },
    });

    if (!existingUser) {
      throw new AppError('User account not found', 404);
    }

    // Admin account status protection: Admin accounts cannot be disabled/deactivated
    if (existingUser.role?.name === 'ADMIN' && data.isActive === false) {
      throw new AppError('Administrator accounts cannot be deactivated.', 400);
    }

    // Prevent demoting the last active ADMIN account
    if (existingUser.role?.name === 'ADMIN' && data.roleId !== undefined && data.roleId !== existingUser.roleId) {
      const otherAdmins = await prisma.user.count({
        where: { role: { name: 'ADMIN' }, isActive: true, id: { not: id } },
      });
      if (otherAdmins === 0) {
        throw new AppError('Cannot change the role of the only active Administrator.', 400);
      }
    }

    // Check username collision if changed
    if (data.username && data.username.toLowerCase() !== existingUser.username.toLowerCase()) {
      const collision = await prisma.user.findFirst({
        where: {
          username: { equals: data.username.trim(), mode: 'insensitive' },
          id: { not: id },
        },
      });
      if (collision) {
        throw new AppError('Username is already taken by another account.', 400);
      }
    }

    // Check email collision if changed
    if (data.email && data.email.toLowerCase() !== existingUser.email.toLowerCase()) {
      const collision = await prisma.user.findFirst({
        where: {
          email: { equals: data.email.trim(), mode: 'insensitive' },
          id: { not: id },
        },
      });
      if (collision) {
        throw new AppError('Email address is already in use by another account.', 400);
      }
    }

    const passwordHash =
      data.password && data.password.trim().length >= 6
        ? await bcrypt.hash(data.password.trim(), 10)
        : undefined;

    const user = await prisma.user.update({
      where: { id },
      data: {
        ...(data.fullName !== undefined && { fullName: data.fullName.trim() }),
        ...(data.email !== undefined && { email: data.email.trim().toLowerCase() }),
        ...(data.username !== undefined && { username: data.username.trim() }),
        ...(data.phone !== undefined && { phone: data.phone?.trim() || null }),
        ...(data.roleId !== undefined && { roleId: data.roleId }),
        ...(data.isActive !== undefined && (existingUser.role?.name !== 'ADMIN' || data.isActive === true) && {
          isActive: data.isActive,
        }),
        ...(passwordHash && { passwordHash }),
      },
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        phone: true,
        isActive: true,
        roleId: true,
        role: { select: { id: true, name: true, displayName: true } },
      },
    });

    res.json({ success: true, data: user, message: 'User credentials updated successfully' });
  } catch (err) {
    next(err);
  }
}

export async function deleteUser(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid user ID', 400);
    }

    if (req.user?.id === id) {
      throw new AppError('You cannot delete your own currently logged-in account.', 400);
    }

    const existingUser = await prisma.user.findUnique({
      where: { id },
      include: { role: true },
    });

    if (!existingUser) {
      throw new AppError('User account not found', 404);
    }

    if (existingUser.role?.name === 'ADMIN') {
      const otherAdmins = await prisma.user.count({
        where: { role: { name: 'ADMIN' }, isActive: true, id: { not: id } },
      });
      if (otherAdmins === 0) {
        throw new AppError('Cannot delete the only active Administrator account.', 400);
      }
    }

    const actingUserId = req.user!.id;

    await prisma.$transaction(async (tx) => {
      await Promise.all([
        tx.technician.updateMany({ where: { userId: id }, data: { userId: null } }),
        tx.jobCard.updateMany({ where: { createdById: id }, data: { createdById: actingUserId } }),
        tx.jobStatusHistory.updateMany({ where: { changedById: id }, data: { changedById: actingUserId } }),
        tx.jobAssignment.updateMany({ where: { assignedById: id }, data: { assignedById: actingUserId } }),
        tx.jobDiagnosis.updateMany({ where: { createdById: id }, data: { createdById: actingUserId } }),
        tx.jobPart.updateMany({ where: { addedById: id }, data: { addedById: actingUserId } }),
        tx.jobAttachment.updateMany({ where: { uploadedById: id }, data: { uploadedById: actingUserId } }),
        tx.inventoryTransaction.updateMany({ where: { createdById: id }, data: { createdById: actingUserId } }),
        tx.payment.updateMany({ where: { receivedById: id }, data: { receivedById: actingUserId } }),
        tx.whatsAppAssignment.updateMany({ where: { assignedToId: id }, data: { assignedToId: actingUserId } }),
        tx.whatsAppInternalNote.updateMany({ where: { authorId: id }, data: { authorId: actingUserId } }),
      ]);

      await tx.user.delete({ where: { id } });
    });

    await logAudit({
      userId: req.user?.id,
      action: 'DELETE_USER',
      entity: 'User',
      entityId: id,
      details: { username: existingUser.username, email: existingUser.email, role: existingUser.role?.name },
      req,
    });

    res.json({ success: true, message: 'User account deleted successfully' });
  } catch (err) {
    next(err);
  }
}

export async function listRolesAndPermissions(_req: Request, res: Response, next: NextFunction) {
  try {
    const [roles, permissions] = await Promise.all([
      prisma.role.findMany({
        orderBy: { id: 'asc' },
        include: {
          permissions: { include: { permission: true } },
          _count: { select: { users: true } },
        },
      }),
      prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { code: 'asc' }] }),
    ]);

    res.json({
      success: true,
      data: {
        roles: roles.map((r) => ({
          id: r.id,
          name: r.name,
          displayName: r.displayName,
          description: r.description,
          userCount: r._count.users,
          permissionCodes: r.permissions.map((p) => p.permission.code),
        })),
        permissions,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateRolePermissions(req: Request, res: Response, next: NextFunction) {
  try {
    const roleId = Number(req.params.roleId);
    const { permissionCodes } = z.object({ permissionCodes: z.array(z.string()) }).parse(req.body);

    const role = await prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new AppError('Role not found', 404);
    if (role.name === 'ADMIN') {
      throw new AppError('Administrator role always retains all permissions.', 400);
    }

    const perms = await prisma.permission.findMany({
      where: { code: { in: permissionCodes } },
    });

    await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (perms.length > 0) {
        await tx.rolePermission.createMany({
          data: perms.map((p) => ({ roleId, permissionId: p.id })),
        });
      }
    });

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE_ROLE_PERMISSIONS',
      entity: 'Role',
      entityId: roleId,
      details: { role: role.name, permissionsCount: perms.length },
      req,
    });

    res.json({ success: true, message: 'Role permissions updated successfully' });
  } catch (err) {
    next(err);
  }
}

export async function listAuditLogs(req: Request, res: Response, next: NextFunction) {
  try {
    const limit = Math.min(200, Number(req.query.limit || 50));
    const logs = await prisma.auditLog.findMany({
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, fullName: true, username: true } },
      },
    });
    res.json({ success: true, data: logs });
  } catch (err) {
    next(err);
  }
}

export async function exportDatabaseBackup(req: Request, res: Response, next: NextFunction) {
  try {
    const [
      companySettings,
      customers,
      devices,
      technicians,
      inventory,
      jobCards,
      payments,
      receipts,
      whatsappTemplates,
    ] = await Promise.all([
      prisma.companySettings.findMany(),
      prisma.customer.findMany(),
      prisma.device.findMany(),
      prisma.technician.findMany(),
      prisma.inventory.findMany(),
      prisma.jobCard.findMany({
        include: { statusHistory: true, diagnoses: true, parts: true },
      }),
      prisma.payment.findMany(),
      prisma.receipt.findMany(),
      prisma.whatsappTemplate.findMany(),
    ]);

    const backupPayload = {
      exportedAt: new Date().toISOString(),
      version: '1.0.0',
      system: 'Service Center Management System',
      data: {
        companySettings: companySettings.map(({ whatsappAccessTokenEncrypted: _, ...s }) => s),
        customers,
        devices,
        technicians,
        inventory,
        jobCards: jobCards.map(({ devicePasswordEncrypted: _, ...j }) => j),
        payments,
        receipts,
        whatsappTemplates,
      },
    };

    await logAudit({
      userId: req.user?.id,
      action: 'EXPORT_BACKUP',
      entity: 'System',
      details: { customers: customers.length, jobs: jobCards.length },
      req,
    });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="scms-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(backupPayload, null, 2));
  } catch (err) {
    next(err);
  }
}

export async function clearSampleData(req: Request, res: Response, next: NextFunction) {
  try {
    const counts = await clearSampleDataRecords(prisma);

    await logAudit({
      userId: req.user?.id,
      action: 'CLEAR_SAMPLE_DATA',
      entity: 'System',
      details: counts as unknown as Record<string, unknown>,
      req,
    });

    res.json({ success: true, message: 'Sample development data removed successfully', data: counts });
  } catch (err) {
    next(err);
  }
}

export async function restoreDatabaseBackup(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = req.body;
    if (!payload?.data || !Array.isArray(payload.data.customers)) {
      throw new AppError('Invalid backup JSON format. Expected exported SCMS backup file.', 400);
    }

    const summary = { customersUpserted: 0, inventoryUpserted: 0, templatesUpserted: 0 };

    await prisma.$transaction(async (tx) => {
      if (Array.isArray(payload.data.companySettings) && payload.data.companySettings[0]) {
        const s = payload.data.companySettings[0];
        await tx.companySettings.upsert({
          where: { id: 1 },
          update: {
            companyName: s.companyName,
            address: s.address,
            city: s.city,
            state: s.state,
            pincode: s.pincode,
            mobile: s.mobile,
            whatsappNumber: s.whatsappNumber,
            email: s.email,
            gstin: s.gstin,
            termsAndConditions: s.termsAndConditions,
          },
          create: { id: 1, companyName: s.companyName || 'Service Center' },
        });
      }

      for (const c of payload.data.customers || []) {
        await tx.customer.upsert({
          where: { customerCode: c.customerCode },
          update: {
            name: c.name,
            mobile: c.mobile,
            whatsappNumber: c.whatsappNumber,
            email: c.email,
            companyName: c.companyName,
            gstNumber: c.gstNumber,
            address: c.address,
            city: c.city,
            state: c.state,
            pincode: c.pincode,
            notes: c.notes,
          },
          create: {
            customerCode: c.customerCode,
            name: c.name,
            mobile: c.mobile,
            whatsappNumber: c.whatsappNumber,
            email: c.email,
            companyName: c.companyName,
            gstNumber: c.gstNumber,
            address: c.address,
            city: c.city,
            state: c.state,
            pincode: c.pincode,
            notes: c.notes,
          },
        });
        summary.customersUpserted++;
      }

      for (const inv of payload.data.inventory || []) {
        await tx.inventory.upsert({
          where: { productCode: inv.productCode },
          update: {
            productName: inv.productName,
            category: inv.category,
            brand: inv.brand,
            purchasePrice: inv.purchasePrice,
            sellingPrice: inv.sellingPrice,
            gstRate: inv.gstRate,
            currentStock: inv.currentStock,
            minStock: inv.minStock,
            supplier: inv.supplier,
            stockLocation: inv.stockLocation,
          },
          create: {
            productCode: inv.productCode,
            productName: inv.productName,
            category: inv.category,
            brand: inv.brand,
            purchasePrice: inv.purchasePrice,
            sellingPrice: inv.sellingPrice,
            gstRate: inv.gstRate,
            currentStock: inv.currentStock,
            minStock: inv.minStock,
            supplier: inv.supplier,
            stockLocation: inv.stockLocation,
          },
        });
        summary.inventoryUpserted++;
      }

      for (const tpl of payload.data.whatsappTemplates || []) {
        await tx.whatsappTemplate.upsert({
          where: { code: tpl.code },
          update: { name: tpl.name, body: tpl.body, isActive: tpl.isActive },
          create: {
            code: tpl.code,
            name: tpl.name,
            body: tpl.body,
            metaTemplateName: tpl.metaTemplateName,
            triggerStatus: tpl.triggerStatus,
            isActive: tpl.isActive ?? true,
          },
        });
        summary.templatesUpserted++;
      }
    });

    await logAudit({
      userId: req.user?.id,
      action: 'RESTORE_BACKUP',
      entity: 'System',
      details: summary,
      req,
    });

    res.json({ success: true, message: 'Backup restored successfully', data: summary });
  } catch (err) {
    next(err);
  }
}
