import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { InventoryTransactionType } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { logAudit } from '../utils/audit';

const inventorySchema = z.object({
  productCode: z.string().min(2, 'Product code is required'),
  productName: z.string().min(2, 'Product name is required'),
  category: z.string().min(1, 'Category is required'),
  brand: z.string().optional().nullable(),
  purchasePrice: z.coerce.number().min(0).default(0),
  sellingPrice: z.coerce.number().min(0).default(0),
  gstRate: z.coerce.number().min(0).max(50).default(18),
  currentStock: z.coerce.number().int().min(0).default(0),
  minStock: z.coerce.number().int().min(0).default(5),
  supplier: z.string().optional().nullable(),
  stockLocation: z.string().optional().nullable(),
  unit: z.string().default('PCS'),
});

const stockAdjustSchema = z.object({
  type: z.enum(['STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT']),
  quantity: z.coerce.number().int().positive('Quantity must be positive'),
  unitPrice: z.coerce.number().min(0).optional(),
  referenceNo: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
});

export async function listInventory(req: Request, res: Response, next: NextFunction) {
  try {
    const search = String(req.query.search || '').trim();
    const category = String(req.query.category || '').trim();
    const lowStockOnly = req.query.lowStockOnly === 'true';

    const where: Record<string, unknown> = { isActive: true };
    if (category) where.category = { equals: category, mode: 'insensitive' };
    if (search) {
      where.OR = [
        { productCode: { contains: search, mode: 'insensitive' } },
        { productName: { contains: search, mode: 'insensitive' } },
        { brand: { contains: search, mode: 'insensitive' } },
        { supplier: { contains: search, mode: 'insensitive' } },
        { stockLocation: { contains: search, mode: 'insensitive' } },
      ];
    }

    const items = await prisma.inventory.findMany({
      where,
      orderBy: [{ currentStock: 'asc' }, { productName: 'asc' }],
      include: {
        _count: { select: { jobParts: true, transactions: true } },
      },
    });

    const filtered = lowStockOnly ? items.filter((i) => i.currentStock <= i.minStock) : items;
    const lowStockCount = items.filter((i) => i.currentStock <= i.minStock).length;
    const totalValuation = items.reduce((s, i) => s + i.currentStock * Number(i.purchasePrice), 0);

    res.json({
      success: true,
      data: filtered,
      summary: {
        totalItems: items.length,
        lowStockCount,
        totalValuation: Number(totalValuation.toFixed(2)),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getInventoryTransactions(req: Request, res: Response, next: NextFunction) {
  try {
    const inventoryId = req.query.inventoryId ? Number(req.query.inventoryId) : undefined;
    const limit = Math.min(200, Number(req.query.limit || 50));

    const transactions = await prisma.inventoryTransaction.findMany({
      where: inventoryId ? { inventoryId } : undefined,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        inventory: { select: { id: true, productCode: true, productName: true } },
        jobCard: { select: { id: true, jobNumber: true } },
        createdBy: { select: { id: true, fullName: true } },
      },
    });

    res.json({ success: true, data: transactions });
  } catch (err) {
    next(err);
  }
}

export async function createInventoryItem(req: Request, res: Response, next: NextFunction) {
  try {
    const data = inventorySchema.parse(req.body);
    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.inventory.create({
        data: {
          productCode: data.productCode.trim().toUpperCase(),
          productName: data.productName.trim(),
          category: data.category.trim(),
          brand: data.brand?.trim() || null,
          purchasePrice: data.purchasePrice,
          sellingPrice: data.sellingPrice,
          gstRate: data.gstRate,
          currentStock: data.currentStock,
          minStock: data.minStock,
          supplier: data.supplier?.trim() || null,
          stockLocation: data.stockLocation?.trim() || null,
          unit: data.unit.trim() || 'PCS',
        },
      });

      if (data.currentStock > 0) {
        await tx.inventoryTransaction.create({
          data: {
            inventoryId: created.id,
            type: InventoryTransactionType.STOCK_IN,
            quantity: data.currentStock,
            unitPrice: data.purchasePrice,
            previousStock: 0,
            newStock: data.currentStock,
            remarks: 'Initial opening stock',
            createdById: req.user!.id,
          },
        });
      }

      return created;
    });

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE',
      entity: 'Inventory',
      entityId: item.id,
      details: { productCode: item.productCode, productName: item.productName },
      req,
    });

    res.status(201).json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
}

export async function updateInventoryItem(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = inventorySchema.partial().parse(req.body);

    const item = await prisma.inventory.update({
      where: { id },
      data: {
        ...(data.productCode !== undefined && { productCode: data.productCode.trim().toUpperCase() }),
        ...(data.productName !== undefined && { productName: data.productName.trim() }),
        ...(data.category !== undefined && { category: data.category.trim() }),
        ...(data.brand !== undefined && { brand: data.brand?.trim() || null }),
        ...(data.purchasePrice !== undefined && { purchasePrice: data.purchasePrice }),
        ...(data.sellingPrice !== undefined && { sellingPrice: data.sellingPrice }),
        ...(data.gstRate !== undefined && { gstRate: data.gstRate }),
        ...(data.minStock !== undefined && { minStock: data.minStock }),
        ...(data.supplier !== undefined && { supplier: data.supplier?.trim() || null }),
        ...(data.stockLocation !== undefined && { stockLocation: data.stockLocation?.trim() || null }),
        ...(data.unit !== undefined && { unit: data.unit.trim() }),
      },
    });

    res.json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
}

export async function adjustInventoryStock(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = stockAdjustSchema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const inv = await tx.inventory.findUnique({ where: { id } });
      if (!inv) throw new AppError('Inventory item not found', 404);

      const previousStock = inv.currentStock;
      let newStock = previousStock;

      if (data.type === 'STOCK_IN') {
        newStock = previousStock + data.quantity;
      } else if (data.type === 'STOCK_OUT') {
        if (previousStock < data.quantity) {
          throw new AppError(`Cannot deduct ${data.quantity}. Only ${previousStock} in stock.`, 400);
        }
        newStock = previousStock - data.quantity;
      } else {
        newStock = data.quantity;
      }

      const saved = await tx.inventory.update({
        where: { id },
        data: { currentStock: newStock },
      });

      await tx.inventoryTransaction.create({
        data: {
          inventoryId: id,
          type: data.type as InventoryTransactionType,
          quantity: data.quantity,
          unitPrice: data.unitPrice ?? Number(inv.purchasePrice),
          previousStock,
          newStock,
          referenceNo: data.referenceNo?.trim() || null,
          remarks: data.remarks?.trim() || null,
          createdById: req.user!.id,
        },
      });

      return saved;
    });

    await logAudit({
      userId: req.user?.id,
      action: data.type,
      entity: 'Inventory',
      entityId: id,
      details: { quantity: data.quantity, newStock: updated.currentStock },
      req,
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function deleteInventoryItem(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    await prisma.inventory.update({
      where: { id },
      data: { isActive: false },
    });
    res.json({ success: true, message: 'Inventory item archived' });
  } catch (err) {
    next(err);
  }
}
