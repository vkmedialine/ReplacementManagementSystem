import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  AttachmentCategory,
  GstType,
  InventoryTransactionType,
  JobPriority,
  JobStatus,
  PaymentMode,
  PaymentType,
} from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { decryptText, encryptText } from '../utils/crypto';
import { calculateGst, determineGstType } from '../utils/gst';
import { amountToIndianWords } from '../utils/numberToWords';
import { generateJobNumber, generateReceiptNumber } from '../utils/sequence';
import { recalculateJobTotals } from '../services/job.service';
import { triggerJobStatusWhatsapp } from '../services/whatsapp.service';
import { logAudit } from '../utils/audit';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env';

const createJobSchema = z.object({
  customerId: z.coerce.number().int().positive(),
  deviceId: z.coerce.number().int().positive().optional(),
  // Optional inline new device creation
  newDevice: z
    .object({
      category: z.string().trim().min(1).max(60),
      brand: z.string().min(1),
      modelNumber: z.string().min(1),
      serialNumber: z.string().optional().nullable(),
      productDescription: z.string().optional().nullable(),
      warrantyStatus: z.string().optional().nullable(),
    })
    .optional(),
  technicianId: z.coerce.number().int().positive().optional().nullable(),
  priority: z.nativeEnum(JobPriority).optional().default(JobPriority.NORMAL),
  reportedProblem: z.string().min(3, 'Reported problem description is required'),
  physicalCondition: z.string().optional().nullable(),
  accessoriesReceived: z.string().optional().nullable(),
  initialInspection: z.string().optional().nullable(),
  devicePassword: z.string().optional().nullable(),
  expectedDeliveryDate: z.string().optional().nullable(),
  estimatedCharges: z.coerce.number().min(0).default(0),
  labourCharges: z.coerce.number().min(0).default(0),
  gstType: z.nativeEnum(GstType).optional(),
  gstRate: z.coerce.number().min(0).max(50).optional(),
  advancePayment: z.coerce.number().min(0).default(0),
  advancePaymentMode: z.nativeEnum(PaymentMode).optional().default(PaymentMode.CASH),
  advanceTransactionRef: z.string().optional().nullable(),
  customerRemarks: z.string().optional().nullable(),
  internalNotes: z.string().optional().nullable(),
  sendWhatsapp: z.boolean().optional().default(true),
});

const updateJobSchema = z.object({
  technicianId: z.coerce.number().int().positive().optional().nullable(),
  priority: z.nativeEnum(JobPriority).optional(),
  reportedProblem: z.string().min(3).optional(),
  physicalCondition: z.string().optional().nullable(),
  accessoriesReceived: z.string().optional().nullable(),
  initialInspection: z.string().optional().nullable(),
  devicePassword: z.string().optional().nullable(),
  expectedDeliveryDate: z.string().optional().nullable(),
  estimatedCharges: z.coerce.number().min(0).optional(),
  labourCharges: z.coerce.number().min(0).optional(),
  gstType: z.nativeEnum(GstType).optional(),
  gstRate: z.coerce.number().min(0).max(50).optional(),
  customerRemarks: z.string().optional().nullable(),
  internalNotes: z.string().optional().nullable(),
  repairSummary: z.string().optional().nullable(),
});

const updateStatusSchema = z.object({
  status: z.nativeEnum(JobStatus),
  remarks: z.string().optional().nullable(),
  isCustomerVisible: z.boolean().optional().default(true),
  sendWhatsapp: z.boolean().optional().default(true),
  whatsappMode: z.enum(['CLOUD_API', 'WHATSAPP_WEB', 'WHATSAPP_APP']).optional(),
});

const diagnosisSchema = z.object({
  diagnosisTitle: z.string().min(2, 'Title is required'),
  findings: z.string().min(2, 'Findings are required'),
  recommendedSolution: z.string().optional().nullable(),
  estimatedCost: z.coerce.number().min(0).default(0),
  isCustomerVisible: z.boolean().optional().default(true),
});

const addPartSchema = z.object({
  inventoryId: z.coerce.number().int().positive().optional().nullable(),
  partName: z.string().min(1, 'Part name is required').optional(),
  partCode: z.string().optional().nullable(),
  quantity: z.coerce.number().int().positive().default(1),
  unitPrice: z.coerce.number().min(0).optional(),
  gstRate: z.coerce.number().min(0).max(50).optional(),
});

export async function listJobs(req: Request, res: Response, next: NextFunction) {
  try {
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || '').trim();
    const technicianId = req.query.technicianId ? Number(req.query.technicianId) : undefined;
    const customerId = req.query.customerId ? Number(req.query.customerId) : undefined;
    const category = String(req.query.category || '').trim();
    const fromDate = req.query.fromDate ? new Date(String(req.query.fromDate)) : undefined;
    const toDate = req.query.toDate ? new Date(String(req.query.toDate)) : undefined;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};
    if (status && Object.values(JobStatus).includes(status as JobStatus)) where.status = status;
    if (technicianId) where.technicianId = technicianId;
    if (customerId) where.customerId = customerId;
    if (category) {
      where.device = { category };
    }
    if (fromDate || toDate) {
      where.registrationDate = {
        ...(fromDate && { gte: fromDate }),
        ...(toDate && { lte: new Date(toDate.setHours(23, 59, 59, 999)) }),
      };
    }
    if (search) {
      where.OR = [
        { jobNumber: { contains: search, mode: 'insensitive' } },
        { reportedProblem: { contains: search, mode: 'insensitive' } },
        { customer: { name: { contains: search, mode: 'insensitive' } } },
        { customer: { mobile: { contains: search, mode: 'insensitive' } } },
        { device: { brand: { contains: search, mode: 'insensitive' } } },
        { device: { modelNumber: { contains: search, mode: 'insensitive' } } },
        { device: { serialNumber: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [jobs, total] = await Promise.all([
      prisma.jobCard.findMany({
        where,
        skip,
        take: limit,
        orderBy: { registrationDate: 'desc' },
        select: {
          id: true,
          jobNumber: true,
          registrationDate: true,
          status: true,
          priority: true,
          reportedProblem: true,
          expectedDeliveryDate: true,
          estimatedCharges: true,
          totalAmount: true,
          paidAmount: true,
          pendingAmount: true,
          customer: { select: { id: true, customerCode: true, name: true, mobile: true, whatsappNumber: true } },
          device: { select: { id: true, category: true, brand: true, modelNumber: true, serialNumber: true } },
          technician: { select: { id: true, name: true, employeeCode: true } },
          _count: { select: { parts: true, payments: true, attachments: true } },
        },
      }),
      prisma.jobCard.count({ where }),
    ]);

    res.json({
      success: true,
      data: jobs,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
}

export async function getJobById(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const job = await prisma.jobCard.findUnique({
      where: { id },
      include: {
        customer: true,
        device: true,
        technician: true,
        createdBy: { select: { id: true, fullName: true, username: true } },
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          include: { changedBy: { select: { id: true, fullName: true } } },
        },
        assignments: {
          orderBy: { assignedAt: 'desc' },
          include: {
            technician: { select: { id: true, name: true, employeeCode: true } },
            assignedBy: { select: { id: true, fullName: true } },
          },
        },
        diagnoses: {
          orderBy: { createdAt: 'desc' },
          include: {
            technician: { select: { id: true, name: true } },
            createdBy: { select: { id: true, fullName: true } },
          },
        },
        parts: {
          orderBy: { createdAt: 'asc' },
          include: {
            inventory: { select: { id: true, productCode: true, currentStock: true } },
            addedBy: { select: { id: true, fullName: true } },
          },
        },
        attachments: {
          orderBy: { createdAt: 'desc' },
          include: { uploadedBy: { select: { id: true, fullName: true } } },
        },
        payments: {
          orderBy: { paymentDate: 'desc' },
          include: {
            receivedBy: { select: { id: true, fullName: true } },
            receipt: true,
          },
        },
        whatsappMessages: {
          orderBy: { createdAt: 'desc' },
          take: 25,
        },
      },
    });

    if (!job) throw new AppError('Service Job Card not found', 404);

    // Never return the raw encrypted string directly; indicate presence via boolean
    const { devicePasswordEncrypted, ...safeJob } = job;
    res.json({
      success: true,
      data: {
        ...safeJob,
        hasDevicePassword: Boolean(devicePasswordEncrypted),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function revealDevicePassword(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const job = await prisma.jobCard.findUnique({
      where: { id },
      select: { id: true, jobNumber: true, devicePasswordEncrypted: true },
    });
    if (!job) throw new AppError('Job card not found', 404);
    if (!job.devicePasswordEncrypted) {
      return res.json({ success: true, data: { password: null } });
    }

    const password = decryptText(job.devicePasswordEncrypted);

    await logAudit({
      userId: req.user?.id,
      action: 'REVEAL_DEVICE_PASSWORD',
      entity: 'JobCard',
      entityId: job.id,
      details: { jobNumber: job.jobNumber },
      req,
    });

    res.json({ success: true, data: { password } });
  } catch (err) {
    next(err);
  }
}

export async function createJob(req: Request, res: Response, next: NextFunction) {
  try {
    const data = createJobSchema.parse(req.body);

    const customer = await prisma.customer.findUnique({ where: { id: data.customerId } });
    if (!customer) throw new AppError('Selected customer not found', 404);

    const settings = await prisma.companySettings.findUnique({ where: { id: 1 } });

    const result = await prisma.$transaction(async (tx) => {
      let deviceId = data.deviceId;
      if (!deviceId) {
        if (!data.newDevice) {
          throw new AppError('Please select an existing device or enter new device details', 400);
        }
        const createdDevice = await tx.device.create({
          data: {
            customerId: data.customerId,
            category: data.newDevice.category,
            brand: data.newDevice.brand.trim(),
            modelNumber: data.newDevice.modelNumber.trim(),
            serialNumber: data.newDevice.serialNumber?.trim() || null,
            productDescription: data.newDevice.productDescription?.trim() || null,
            warrantyStatus: data.newDevice.warrantyStatus?.trim() || null,
            physicalCondition: data.physicalCondition?.trim() || null,
            accessoriesReceived: data.accessoriesReceived?.trim() || null,
          },
        });
        deviceId = createdDevice.id;
      }

      const jobNumber = await generateJobNumber(tx);
      const gstType = determineGstType(
        settings?.enableGst ?? true,
        settings?.state,
        customer.state,
        data.gstType
      );
      const gstRate = data.gstRate ?? Number(settings?.defaultGstRate ?? 18);

      const baseAmount = data.labourCharges > 0 ? data.labourCharges : data.estimatedCharges;
      const gstCalc = calculateGst(baseAmount, gstRate, gstType);
      const paidAmount = data.advancePayment;
      const pendingAmount = Math.max(0, Number((gstCalc.totalAmount - paidAmount).toFixed(2)));

      const job = await tx.jobCard.create({
        data: {
          jobNumber,
          customerId: data.customerId,
          deviceId,
          technicianId: data.technicianId ?? null,
          createdById: req.user!.id,
          status: JobStatus.RECEIVED,
          priority: data.priority,
          reportedProblem: data.reportedProblem.trim(),
          physicalCondition: data.physicalCondition?.trim() || null,
          accessoriesReceived: data.accessoriesReceived?.trim() || null,
          initialInspection: data.initialInspection?.trim() || null,
          devicePasswordEncrypted: data.devicePassword?.trim()
            ? encryptText(data.devicePassword.trim())
            : null,
          expectedDeliveryDate: data.expectedDeliveryDate ? new Date(data.expectedDeliveryDate) : null,
          estimatedCharges: data.estimatedCharges,
          labourCharges: data.labourCharges,
          subtotal: baseAmount,
          gstType: gstCalc.gstType,
          gstRate: gstCalc.gstRate,
          cgstAmount: gstCalc.cgstAmount,
          sgstAmount: gstCalc.sgstAmount,
          igstAmount: gstCalc.igstAmount,
          totalAmount: gstCalc.totalAmount,
          advancePayment: data.advancePayment,
          paidAmount,
          pendingAmount,
          customerRemarks: data.customerRemarks?.trim() || null,
          internalNotes: data.internalNotes?.trim() || null,
        },
        include: {
          customer: true,
          device: true,
          technician: true,
        },
      });

      await tx.jobStatusHistory.create({
        data: {
          jobCardId: job.id,
          fromStatus: null,
          toStatus: JobStatus.RECEIVED,
          remarks: 'Service job card registered.',
          isCustomerVisible: true,
          changedById: req.user!.id,
        },
      });

      if (data.technicianId) {
        await tx.jobAssignment.create({
          data: {
            jobCardId: job.id,
            technicianId: data.technicianId,
            assignedById: req.user!.id,
            notes: 'Assigned at job registration',
            isCurrent: true,
          },
        });
      }

      if (data.advancePayment > 0) {
        const receiptNumber = await generateReceiptNumber(tx);
        const payment = await tx.payment.create({
          data: {
            receiptNumber,
            jobCardId: job.id,
            customerId: data.customerId,
            amount: data.advancePayment,
            paymentType: PaymentType.ADVANCE,
            paymentMode: data.advancePaymentMode,
            transactionRef: data.advanceTransactionRef?.trim() || null,
            remarks: 'Advance payment received at registration',
            receivedById: req.user!.id,
          },
        });

        await tx.receipt.create({
          data: {
            receiptNumber,
            paymentId: payment.id,
            jobCardId: job.id,
            customerId: data.customerId,
            totalServiceCharges: gstCalc.totalAmount,
            gstType: gstCalc.gstType,
            cgstAmount: gstCalc.cgstAmount,
            sgstAmount: gstCalc.sgstAmount,
            igstAmount: gstCalc.igstAmount,
            advancePaid: data.advancePayment,
            currentPayment: data.advancePayment,
            previousBalance: gstCalc.totalAmount,
            remainingBalance: pendingAmount,
            paymentMode: data.advancePaymentMode,
            amountInWords: amountToIndianWords(data.advancePayment),
          },
        });
      }

      return job;
    });

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE',
      entity: 'JobCard',
      entityId: result.id,
      details: { jobNumber: result.jobNumber, customerId: result.customerId },
      req,
    });

    let whatsappResult = null;
    if (data.sendWhatsapp) {
      whatsappResult = await triggerJobStatusWhatsapp({
        jobCardId: result.id,
        status: JobStatus.RECEIVED,
        sentById: req.user?.id,
      });
    }

    res.status(201).json({
      success: true,
      data: result,
      whatsapp: whatsappResult,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateJob(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = updateJobSchema.parse(req.body);

    const existing = await prisma.jobCard.findUnique({ where: { id } });
    if (!existing) throw new AppError('Job card not found', 404);

    const updated = await prisma.$transaction(async (tx) => {
      // Handle technician reassignment
      if (data.technicianId !== undefined && data.technicianId !== existing.technicianId) {
        await tx.jobAssignment.updateMany({
          where: { jobCardId: id, isCurrent: true },
          data: { isCurrent: false, unassignedAt: new Date() },
        });
        if (data.technicianId) {
          await tx.jobAssignment.create({
            data: {
              jobCardId: id,
              technicianId: data.technicianId,
              assignedById: req.user!.id,
              notes: 'Reassigned technician',
              isCurrent: true,
            },
          });
        }
      }

      await tx.jobCard.update({
        where: { id },
        data: {
          ...(data.technicianId !== undefined && { technicianId: data.technicianId }),
          ...(data.priority !== undefined && { priority: data.priority }),
          ...(data.reportedProblem !== undefined && { reportedProblem: data.reportedProblem.trim() }),
          ...(data.physicalCondition !== undefined && { physicalCondition: data.physicalCondition?.trim() || null }),
          ...(data.accessoriesReceived !== undefined && { accessoriesReceived: data.accessoriesReceived?.trim() || null }),
          ...(data.initialInspection !== undefined && { initialInspection: data.initialInspection?.trim() || null }),
          ...(data.devicePassword !== undefined && {
            devicePasswordEncrypted: data.devicePassword?.trim()
              ? encryptText(data.devicePassword.trim())
              : null,
          }),
          ...(data.expectedDeliveryDate !== undefined && {
            expectedDeliveryDate: data.expectedDeliveryDate ? new Date(data.expectedDeliveryDate) : null,
          }),
          ...(data.estimatedCharges !== undefined && { estimatedCharges: data.estimatedCharges }),
          ...(data.labourCharges !== undefined && { labourCharges: data.labourCharges }),
          ...(data.gstType !== undefined && { gstType: data.gstType }),
          ...(data.gstRate !== undefined && { gstRate: data.gstRate }),
          ...(data.customerRemarks !== undefined && { customerRemarks: data.customerRemarks?.trim() || null }),
          ...(data.internalNotes !== undefined && { internalNotes: data.internalNotes?.trim() || null }),
          ...(data.repairSummary !== undefined && { repairSummary: data.repairSummary?.trim() || null }),
        },
      });

      return recalculateJobTotals(id, tx);
    });

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE',
      entity: 'JobCard',
      entityId: id,
      req,
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function updateJobStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = updateStatusSchema.parse(req.body);

    const existing = await prisma.jobCard.findUnique({ where: { id } });
    if (!existing) throw new AppError('Job card not found', 404);

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const job = await tx.jobCard.update({
        where: { id },
        data: {
          status: data.status,
          ...(data.status === JobStatus.READY_FOR_DELIVERY && !existing.completedAt && { completedAt: now }),
          ...(data.status === JobStatus.DELIVERED && {
            completedAt: existing.completedAt ?? now,
            deliveredAt: now,
          }),
        },
      });

      await tx.jobStatusHistory.create({
        data: {
          jobCardId: id,
          fromStatus: existing.status,
          toStatus: data.status,
          remarks: data.remarks?.trim() || `Status changed from ${existing.status.replace(/_/g, ' ')} to ${data.status.replace(/_/g, ' ')}`,
          isCustomerVisible: data.isCustomerVisible,
          changedById: req.user!.id,
        },
      });

      return job;
    });

    await logAudit({
      userId: req.user?.id,
      action: 'STATUS_CHANGE',
      entity: 'JobCard',
      entityId: id,
      details: { from: existing.status, to: data.status, remarks: data.remarks },
      req,
    });

    let whatsappResult = null;
    if (data.sendWhatsapp) {
      whatsappResult = await triggerJobStatusWhatsapp({
        jobCardId: id,
        status: data.status,
        preferredMode: data.whatsappMode,
        sentById: req.user?.id,
      });
    }

    res.json({ success: true, data: updated, whatsapp: whatsappResult });
  } catch (err) {
    next(err);
  }
}

export async function addDiagnosis(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = diagnosisSchema.parse(req.body);

    const job = await prisma.jobCard.findUnique({ where: { id } });
    if (!job) throw new AppError('Job card not found', 404);

    const diagnosis = await prisma.jobDiagnosis.create({
      data: {
        jobCardId: id,
        technicianId: req.user?.technicianId ?? job.technicianId ?? null,
        createdById: req.user!.id,
        diagnosisTitle: data.diagnosisTitle.trim(),
        findings: data.findings.trim(),
        recommendedSolution: data.recommendedSolution?.trim() || null,
        estimatedCost: data.estimatedCost,
        isCustomerVisible: data.isCustomerVisible,
      },
      include: {
        technician: { select: { id: true, name: true } },
        createdBy: { select: { id: true, fullName: true } },
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'ADD_DIAGNOSIS',
      entity: 'JobCard',
      entityId: id,
      details: { diagnosisId: diagnosis.id, title: diagnosis.diagnosisTitle },
      req,
    });

    res.status(201).json({ success: true, data: diagnosis });
  } catch (err) {
    next(err);
  }
}

export async function deleteDiagnosis(req: Request, res: Response, next: NextFunction) {
  try {
    const diagnosisId = Number(req.params.diagnosisId);
    await prisma.jobDiagnosis.delete({ where: { id: diagnosisId } });
    res.json({ success: true, message: 'Diagnosis removed' });
  } catch (err) {
    next(err);
  }
}

export async function addJobPart(req: Request, res: Response, next: NextFunction) {
  try {
    const jobCardId = Number(req.params.id);
    const data = addPartSchema.parse(req.body);

    const job = await prisma.jobCard.findUnique({ where: { id: jobCardId } });
    if (!job) throw new AppError('Job card not found', 404);

    const createdPart = await prisma.$transaction(async (tx) => {
      let partName = data.partName?.trim() || '';
      let partCode = data.partCode?.trim() || null;
      let unitPrice = data.unitPrice ?? 0;
      let gstRate = data.gstRate ?? Number(job.gstRate);

      if (data.inventoryId) {
        const inv = await tx.inventory.findUnique({ where: { id: data.inventoryId } });
        if (!inv) throw new AppError('Spare part not found in inventory', 404);
        if (inv.currentStock < data.quantity) {
          throw new AppError(
            `Insufficient stock for ${inv.productName}. Available: ${inv.currentStock}, Requested: ${data.quantity}`,
            400
          );
        }

        partName = partName || inv.productName;
        partCode = partCode || inv.productCode;
        unitPrice = data.unitPrice !== undefined ? data.unitPrice : Number(inv.sellingPrice);
        gstRate = data.gstRate !== undefined ? data.gstRate : Number(inv.gstRate);

        const newStock = inv.currentStock - data.quantity;
        await tx.inventory.update({
          where: { id: inv.id },
          data: { currentStock: newStock },
        });

        await tx.inventoryTransaction.create({
          data: {
            inventoryId: inv.id,
            jobCardId,
            type: InventoryTransactionType.JOB_USAGE,
            quantity: data.quantity,
            unitPrice,
            previousStock: inv.currentStock,
            newStock,
            referenceNo: job.jobNumber,
            remarks: `Auto-deducted for Job ${job.jobNumber}`,
            createdById: req.user!.id,
          },
        });
      }

      if (!partName) throw new AppError('Part name is required', 400);

      const totalPrice = Number((unitPrice * data.quantity).toFixed(2));
      const gstAmount = Number(((totalPrice * gstRate) / 100).toFixed(2));

      const part = await tx.jobPart.create({
        data: {
          jobCardId,
          inventoryId: data.inventoryId ?? null,
          partName,
          partCode,
          quantity: data.quantity,
          unitPrice,
          gstRate,
          gstAmount,
          totalPrice,
          addedById: req.user!.id,
        },
      });

      await recalculateJobTotals(jobCardId, tx);
      return part;
    });

    await logAudit({
      userId: req.user?.id,
      action: 'ADD_PART',
      entity: 'JobCard',
      entityId: jobCardId,
      details: { partName: createdPart.partName, quantity: createdPart.quantity },
      req,
    });

    res.status(201).json({ success: true, data: createdPart });
  } catch (err) {
    next(err);
  }
}

export async function removeJobPart(req: Request, res: Response, next: NextFunction) {
  try {
    const jobCardId = Number(req.params.id);
    const partId = Number(req.params.partId);

    const job = await prisma.jobCard.findUnique({ where: { id: jobCardId } });
    if (!job) throw new AppError('Job card not found', 404);

    await prisma.$transaction(async (tx) => {
      const part = await tx.jobPart.findUnique({ where: { id: partId } });
      if (!part || part.jobCardId !== jobCardId) throw new AppError('Part entry not found', 404);

      // Restore inventory stock if linked
      if (part.inventoryId) {
        const inv = await tx.inventory.findUnique({ where: { id: part.inventoryId } });
        if (inv) {
          const newStock = inv.currentStock + part.quantity;
          await tx.inventory.update({
            where: { id: inv.id },
            data: { currentStock: newStock },
          });
          await tx.inventoryTransaction.create({
            data: {
              inventoryId: inv.id,
              jobCardId,
              type: InventoryTransactionType.JOB_RETURN,
              quantity: part.quantity,
              unitPrice: part.unitPrice,
              previousStock: inv.currentStock,
              newStock,
              referenceNo: job.jobNumber,
              remarks: `Restored stock after removing part from Job ${job.jobNumber}`,
              createdById: req.user!.id,
            },
          });
        }
      }

      await tx.jobPart.delete({ where: { id: partId } });
      await recalculateJobTotals(jobCardId, tx);
    });

    res.json({ success: true, message: 'Spare part removed and stock restored' });
  } catch (err) {
    next(err);
  }
}

export async function uploadJobAttachment(req: Request, res: Response, next: NextFunction) {
  try {
    const jobCardId = Number(req.params.id);
    const file = req.file;
    if (!file) throw new AppError('No file uploaded', 400);

    const categoryRaw = String(req.body.category || AttachmentCategory.DEVICE_IMAGE);
    const category = Object.values(AttachmentCategory).includes(categoryRaw as AttachmentCategory)
      ? (categoryRaw as AttachmentCategory)
      : AttachmentCategory.DEVICE_IMAGE;

    const attachment = await prisma.jobAttachment.create({
      data: {
        jobCardId,
        fileName: file.filename,
        originalName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
        fileUrl: `/uploads/${file.filename}`,
        category,
        uploadedById: req.user!.id,
      },
      include: { uploadedBy: { select: { id: true, fullName: true } } },
    });

    res.status(201).json({ success: true, data: attachment });
  } catch (err) {
    next(err);
  }
}

export async function deleteJobAttachment(req: Request, res: Response, next: NextFunction) {
  try {
    const attachmentId = Number(req.params.attachmentId);
    const attachment = await prisma.jobAttachment.findUnique({ where: { id: attachmentId } });
    if (!attachment) throw new AppError('Attachment not found', 404);

    await prisma.jobAttachment.delete({ where: { id: attachmentId } });

    const filePath = path.join(env.UPLOAD_DIR, attachment.fileName);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    res.json({ success: true, message: 'Attachment deleted' });
  } catch (err) {
    next(err);
  }
}

export async function deleteJob(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const paymentCount = await prisma.payment.count({ where: { jobCardId: id } });
    if (paymentCount > 0) {
      throw new AppError(
        'Cannot delete a job card with recorded payments. Please mark it as Cancelled or process a refund instead.',
        400
      );
    }

    const deleted = await prisma.jobCard.delete({ where: { id } });

    await logAudit({
      userId: req.user?.id,
      action: 'DELETE',
      entity: 'JobCard',
      entityId: id,
      details: { jobNumber: deleted.jobNumber },
      req,
    });

    res.json({ success: true, message: 'Job card deleted successfully' });
  } catch (err) {
    next(err);
  }
}
