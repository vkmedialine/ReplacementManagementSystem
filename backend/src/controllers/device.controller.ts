import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { SYSTEM_DEVICE_CATEGORIES } from '../constants/systemDefaults';
import { AppError } from '../middleware/errorHandler';
import { logAudit } from '../utils/audit';

const deviceSchema = z.object({
  customerId: z.coerce.number().int().positive('Customer is required'),
  category: z.string().trim().min(1, 'Device category is required').max(60),
  brand: z.string().min(1, 'Brand is required'),
  modelNumber: z.string().min(1, 'Model number is required'),
  serialNumber: z.string().optional().nullable(),
  productDescription: z.string().optional().nullable(),
  accessoriesReceived: z.string().optional().nullable(),
  physicalCondition: z.string().optional().nullable(),
  warrantyStatus: z.string().optional().nullable(),
  purchaseDate: z.string().optional().nullable(),
});

const createCategorySchema = z.object({
  label: z
    .string()
    .trim()
    .min(2, 'Category name must be at least 2 characters')
    .max(50, 'Category name must be at most 50 characters'),
});

let systemCategoriesEnsured = false;

async function ensureDefaultDeviceCategories() {
  if (systemCategoriesEnsured) return;
  for (const cat of SYSTEM_DEVICE_CATEGORIES) {
    await prisma.deviceCategoryOption.upsert({
      where: { code: cat.code },
      update: {},
      create: { code: cat.code, label: cat.label, isSystem: true, isActive: true },
    });
  }
  systemCategoriesEnsured = true;
}

export async function listDeviceCategories(_req: Request, res: Response, next: NextFunction) {
  try {
    await ensureDefaultDeviceCategories();
    const categories = await prisma.deviceCategoryOption.findMany({
      where: { isActive: true },
      orderBy: [{ isSystem: 'desc' }, { id: 'asc' }],
    });
    res.json({
      success: true,
      data: categories.map((c) => ({
        id: c.id,
        value: c.code,
        label: c.label,
        isSystem: c.isSystem,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function createDeviceCategory(req: Request, res: Response, next: NextFunction) {
  try {
    await ensureDefaultDeviceCategories();
    const { label } = createCategorySchema.parse(req.body);
    const cleanLabel = label.trim().replace(/\s+/g, ' ');
    const code = cleanLabel
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

    if (!code || code.length < 2) {
      throw new AppError('Please enter a valid category name with letters or numbers.', 400);
    }

    const existing = await prisma.deviceCategoryOption.findFirst({
      where: {
        OR: [
          { code },
          { label: { equals: cleanLabel, mode: 'insensitive' } },
        ],
      },
    });

    if (existing) {
      if (!existing.isActive) {
        const reactivated = await prisma.deviceCategoryOption.update({
          where: { id: existing.id },
          data: { isActive: true, label: cleanLabel },
        });
        return res.status(200).json({
          success: true,
          message: 'Category restored successfully',
          data: {
            id: reactivated.id,
            value: reactivated.code,
            label: reactivated.label,
            isSystem: reactivated.isSystem,
          },
        });
      }
      throw new AppError(`Category "${existing.label}" already exists.`, 409);
    }

    const created = await prisma.deviceCategoryOption.create({
      data: {
        code,
        label: cleanLabel,
        isSystem: false,
        isActive: true,
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE_CATEGORY',
      entity: 'DeviceCategoryOption',
      entityId: created.id,
      details: { code: created.code, label: created.label },
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Device category created successfully',
      data: {
        id: created.id,
        value: created.code,
        label: created.label,
        isSystem: created.isSystem,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function listDevices(req: Request, res: Response, next: NextFunction) {
  try {
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();
    const customerId = req.query.customerId ? Number(req.query.customerId) : undefined;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};
    if (customerId) where.customerId = customerId;
    if (category) {
      where.category = category;
    }
    if (search) {
      where.OR = [
        { brand: { contains: search, mode: 'insensitive' } },
        { modelNumber: { contains: search, mode: 'insensitive' } },
        { serialNumber: { contains: search, mode: 'insensitive' } },
        { productDescription: { contains: search, mode: 'insensitive' } },
        { customer: { name: { contains: search, mode: 'insensitive' } } },
        { customer: { mobile: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [devices, total] = await Promise.all([
      prisma.device.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { id: true, customerCode: true, name: true, mobile: true } },
          _count: { select: { jobCards: true } },
        },
      }),
      prisma.device.count({ where }),
    ]);

    res.json({
      success: true,
      data: devices,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
}

export async function getDeviceById(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const device = await prisma.device.findUnique({
      where: { id },
      include: {
        customer: true,
        jobCards: {
          orderBy: { registrationDate: 'desc' },
          include: { technician: { select: { id: true, name: true } } },
        },
      },
    });
    if (!device) throw new AppError('Device not found', 404);
    res.json({ success: true, data: device });
  } catch (err) {
    next(err);
  }
}

export async function createDevice(req: Request, res: Response, next: NextFunction) {
  try {
    const data = deviceSchema.parse(req.body);
    const device = await prisma.device.create({
      data: {
        customerId: data.customerId,
        category: data.category,
        brand: data.brand.trim(),
        modelNumber: data.modelNumber.trim(),
        serialNumber: data.serialNumber?.trim() || null,
        productDescription: data.productDescription?.trim() || null,
        accessoriesReceived: data.accessoriesReceived?.trim() || null,
        physicalCondition: data.physicalCondition?.trim() || null,
        warrantyStatus: data.warrantyStatus?.trim() || null,
        purchaseDate: data.purchaseDate ? new Date(data.purchaseDate) : null,
      },
      include: {
        customer: { select: { id: true, customerCode: true, name: true, mobile: true } },
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE',
      entity: 'Device',
      entityId: device.id,
      details: { brand: device.brand, model: device.modelNumber, serialNumber: device.serialNumber },
      req,
    });

    res.status(201).json({ success: true, data: device });
  } catch (err) {
    next(err);
  }
}

export async function updateDevice(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = deviceSchema.partial().parse(req.body);

    const device = await prisma.device.update({
      where: { id },
      data: {
        ...(data.customerId !== undefined && { customerId: data.customerId }),
        ...(data.category !== undefined && { category: data.category }),
        ...(data.brand !== undefined && { brand: data.brand.trim() }),
        ...(data.modelNumber !== undefined && { modelNumber: data.modelNumber.trim() }),
        ...(data.serialNumber !== undefined && { serialNumber: data.serialNumber?.trim() || null }),
        ...(data.productDescription !== undefined && { productDescription: data.productDescription?.trim() || null }),
        ...(data.accessoriesReceived !== undefined && { accessoriesReceived: data.accessoriesReceived?.trim() || null }),
        ...(data.physicalCondition !== undefined && { physicalCondition: data.physicalCondition?.trim() || null }),
        ...(data.warrantyStatus !== undefined && { warrantyStatus: data.warrantyStatus?.trim() || null }),
        ...(data.purchaseDate !== undefined && {
          purchaseDate: data.purchaseDate ? new Date(data.purchaseDate) : null,
        }),
      },
      include: {
        customer: { select: { id: true, customerCode: true, name: true, mobile: true } },
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE',
      entity: 'Device',
      entityId: device.id,
      req,
    });

    res.json({ success: true, data: device });
  } catch (err) {
    next(err);
  }
}

export async function deleteDevice(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const jobCount = await prisma.jobCard.count({ where: { deviceId: id } });
    if (jobCount > 0) {
      throw new AppError(`Cannot delete device linked to ${jobCount} service job card(s).`, 400);
    }

    await prisma.device.delete({ where: { id } });

    await logAudit({
      userId: req.user?.id,
      action: 'DELETE',
      entity: 'Device',
      entityId: id,
      req,
    });

    res.json({ success: true, message: 'Device deleted successfully' });
  } catch (err) {
    next(err);
  }
}
