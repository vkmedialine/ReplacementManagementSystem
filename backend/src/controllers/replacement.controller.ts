import { Request, Response } from 'express';
import dayjs from 'dayjs';
import { z } from 'zod';
import { ReplacementStatus, JobPriority } from '@prisma/client';
import { prisma } from '../config/prisma';
import { WhatsAppPortalService } from '../services/whatsapp-portal.service';

/**
 * List Replacements with Search and Filters
 */
export async function listReplacements(req: Request, res: Response) {
  try {
    const {
      status,
      customerId,
      search,
      priority,
      limit = '50',
      offset = '0',
    } = req.query;

    const where: any = {};

    if (status && Object.values(ReplacementStatus).includes(status as ReplacementStatus)) {
      where.status = status;
    }

    if (priority && Object.values(JobPriority).includes(priority as JobPriority)) {
      where.priority = priority;
    }

    if (customerId) {
      where.customerId = Number(customerId);
    }

    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim();
      where.OR = [
        { ticketNumber: { contains: q, mode: 'insensitive' } },
        { productName: { contains: q, mode: 'insensitive' } },
        { brand: { contains: q, mode: 'insensitive' } },
        { oldSerialNo: { contains: q, mode: 'insensitive' } },
        { newSerialNo: { contains: q, mode: 'insensitive' } },
        { customer: { name: { contains: q, mode: 'insensitive' } } },
        { customer: { mobile: { contains: q } } },
      ];
    }

    const [replacements, total] = await Promise.all([
      prisma.replacement.findMany({
        where,
        include: {
          customer: {
            select: {
              id: true,
              customerCode: true,
              name: true,
              mobile: true,
              whatsappNumber: true,
              email: true,
            },
          },
          assignedUser: {
            select: { id: true, fullName: true, username: true },
          },
          items: true,
          _count: {
            select: { messages: true, conversations: true },
          },
        },
        orderBy: [{ createdAt: 'desc' }],
        take: Number(limit),
        skip: Number(offset),
      }),
      prisma.replacement.count({ where }),
    ]);

    return res.json({
      success: true,
      data: replacements,
      meta: { total, limit: Number(limit), offset: Number(offset) },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Get Single Replacement by ID
 */
export async function getReplacementById(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const replacement = await prisma.replacement.findUnique({
      where: { id },
      include: {
        customer: true,
        assignedUser: { select: { id: true, fullName: true, username: true, email: true } },
        createdBy: { select: { id: true, fullName: true, username: true } },
        items: true,
        conversations: {
          include: {
            contact: true,
            assignedStaff: { select: { id: true, fullName: true } },
          },
        },
        messages: {
          take: 20,
          orderBy: { createdAt: 'desc' },
          include: { media: true },
        },
      },
    });

    if (!replacement) {
      return res.status(404).json({ success: false, message: 'Replacement ticket not found' });
    }

    return res.json({ success: true, data: replacement });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Create Replacement Request
 */
export async function createReplacement(req: Request, res: Response) {
  try {
    const userId = (req as any).user.id;

    const schema = z.object({
      customerId: z.number(),
      assignedUserId: z.number().optional().nullable(),
      priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
      productName: z.string().min(1, 'Product name is required'),
      brand: z.string().optional().nullable(),
      model: z.string().optional().nullable(),
      oldSerialNo: z.string().optional().nullable(),
      newSerialNo: z.string().optional().nullable(),
      reportedIssue: z.string().min(1, 'Reported issue is required'),
      diagnosisRemarks: z.string().optional().nullable(),
      replacementReason: z.string().optional().nullable(),
      warrantyStatus: z.string().default('IN_WARRANTY'),
      purchaseInvoiceNo: z.string().optional().nullable(),
      purchaseDate: z.string().optional().nullable(),
      expectedDate: z.string().optional().nullable(),
      customerNotes: z.string().optional().nullable(),
      internalNotes: z.string().optional().nullable(),
      notifyOnWhatsApp: z.boolean().default(true),
      items: z
        .array(
          z.object({
            itemDescription: z.string(),
            oldSerialNo: z.string().optional().nullable(),
            newSerialNo: z.string().optional().nullable(),
            quantity: z.number().default(1),
            notes: z.string().optional().nullable(),
          })
        )
        .optional(),
    });

    const parsed = schema.parse(req.body);

    // Auto-generate ticket number REP-YYYY-00001
    const year = dayjs().year();
    const count = await prisma.replacement.count();
    const ticketNumber = `REP-${year}-${String(count + 1).padStart(5, '0')}`;

    const created = await prisma.replacement.create({
      data: {
        ticketNumber,
        customerId: parsed.customerId,
        assignedUserId: parsed.assignedUserId || null,
        createdById: userId,
        status: 'RECEIVED',
        priority: parsed.priority as JobPriority,
        productName: parsed.productName,
        brand: parsed.brand || null,
        model: parsed.model || null,
        oldSerialNo: parsed.oldSerialNo || null,
        newSerialNo: parsed.newSerialNo || null,
        reportedIssue: parsed.reportedIssue,
        diagnosisRemarks: parsed.diagnosisRemarks || null,
        replacementReason: parsed.replacementReason || null,
        warrantyStatus: parsed.warrantyStatus,
        purchaseInvoiceNo: parsed.purchaseInvoiceNo || null,
        purchaseDate: parsed.purchaseDate ? new Date(parsed.purchaseDate) : null,
        expectedDate: parsed.expectedDate ? new Date(parsed.expectedDate) : null,
        customerNotes: parsed.customerNotes || null,
        internalNotes: parsed.internalNotes || null,
        ...(parsed.items && parsed.items.length > 0
          ? {
              items: {
                create: parsed.items.map((i) => ({
                  itemDescription: i.itemDescription,
                  oldSerialNo: i.oldSerialNo || null,
                  newSerialNo: i.newSerialNo || null,
                  quantity: i.quantity || 1,
                  notes: i.notes || null,
                })),
              },
            }
          : {}),
      },
      include: {
        customer: true,
        items: true,
      },
    });

    // Automated WhatsApp Product Received Notification
    let waResult = null;
    if (parsed.notifyOnWhatsApp) {
      try {
        waResult = await WhatsAppPortalService.sendReplacementNotification({
          replacementId: created.id,
          triggerStatus: 'RECEIVED',
          userId,
        });
      } catch (err: any) {
        console.warn('[Replacement] WhatsApp auto-notification failed:', err.message);
      }
    }

    return res.status(201).json({
      success: true,
      data: created,
      whatsapp: waResult,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err.message });
  }
}

/**
 * Update Replacement Status & Details
 */
export async function updateReplacement(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const userId = (req as any).user.id;

    const existing = await prisma.replacement.findUnique({
      where: { id },
      include: { customer: true },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Replacement not found' });
    }

    const schema = z.object({
      status: z
        .enum([
          'RECEIVED',
          'UNDER_INSPECTION',
          'UNDER_PROCESS',
          'WAITING_FOR_APPROVAL',
          'WAITING_FOR_PARTS',
          'READY_FOR_COLLECTION',
          'COMPLETED',
          'DELIVERED',
          'CANCELLED',
        ])
        .optional(),
      priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(),
      productName: z.string().optional(),
      brand: z.string().optional().nullable(),
      model: z.string().optional().nullable(),
      oldSerialNo: z.string().optional().nullable(),
      newSerialNo: z.string().optional().nullable(),
      reportedIssue: z.string().optional(),
      diagnosisRemarks: z.string().optional().nullable(),
      replacementReason: z.string().optional().nullable(),
      warrantyStatus: z.string().optional(),
      purchaseInvoiceNo: z.string().optional().nullable(),
      expectedDate: z.string().optional().nullable(),
      customerNotes: z.string().optional().nullable(),
      internalNotes: z.string().optional().nullable(),
      assignedUserId: z.number().optional().nullable(),
      notifyOnWhatsApp: z.boolean().default(true),
    });

    const parsed = schema.parse(req.body);

    const isStatusChanged = parsed.status && parsed.status !== existing.status;

    const data: any = { ...parsed };
    delete data.notifyOnWhatsApp;

    if (parsed.status === 'COMPLETED' && !existing.completedDate) {
      data.completedDate = new Date();
    }
    if (parsed.status === 'DELIVERED' && !existing.deliveredDate) {
      data.deliveredDate = new Date();
    }
    if (parsed.expectedDate) {
      data.expectedDate = new Date(parsed.expectedDate);
    }

    const updated = await prisma.replacement.update({
      where: { id },
      data,
      include: {
        customer: true,
        items: true,
        assignedUser: { select: { id: true, fullName: true, username: true } },
      },
    });

    // Trigger WhatsApp notification on status transition
    let waResult = null;
    if (isStatusChanged && parsed.notifyOnWhatsApp && parsed.status) {
      try {
        waResult = await WhatsAppPortalService.sendReplacementNotification({
          replacementId: id,
          triggerStatus: parsed.status as ReplacementStatus,
          userId,
        });
      } catch (err: any) {
        console.warn('[Replacement] WhatsApp status notification failed:', err.message);
      }
    }

    return res.json({
      success: true,
      data: updated,
      whatsapp: waResult,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err.message });
  }
}

/**
 * Delete Replacement
 */
export async function deleteReplacement(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    await prisma.replacement.delete({ where: { id } });
    return res.json({ success: true, message: 'Replacement ticket deleted' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}
