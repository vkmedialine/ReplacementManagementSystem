import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import dayjs from 'dayjs';
import { PaymentMode, PaymentType } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';
import { generateReceiptNumber } from '../utils/sequence';
import { amountToIndianWords } from '../utils/numberToWords';
import { recalculateJobTotals } from '../services/job.service';
import { logAudit } from '../utils/audit';

const createPaymentSchema = z.object({
  jobCardId: z.coerce.number().int().positive(),
  amount: z.coerce.number().positive('Payment amount must be greater than zero'),
  paymentType: z.nativeEnum(PaymentType).default(PaymentType.PARTIAL),
  paymentMode: z.nativeEnum(PaymentMode).default(PaymentMode.CASH),
  paymentDate: z.string().optional(),
  transactionRef: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
});

const refundSchema = z.object({
  jobCardId: z.coerce.number().int().positive(),
  amount: z.coerce.number().positive('Refund amount must be greater than zero'),
  paymentMode: z.nativeEnum(PaymentMode).default(PaymentMode.CASH),
  transactionRef: z.string().optional().nullable(),
  remarks: z.string().min(3, 'Refund reason/remarks required'),
});

export async function listPayments(req: Request, res: Response, next: NextFunction) {
  try {
    const search = String(req.query.search || '').trim();
    const paymentMode = String(req.query.paymentMode || '').trim();
    const paymentType = String(req.query.paymentType || '').trim();
    const jobCardId = req.query.jobCardId ? Number(req.query.jobCardId) : undefined;
    const customerId = req.query.customerId ? Number(req.query.customerId) : undefined;
    const fromDate = req.query.fromDate ? new Date(String(req.query.fromDate)) : undefined;
    const toDate = req.query.toDate ? new Date(String(req.query.toDate)) : undefined;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};
    if (jobCardId) where.jobCardId = jobCardId;
    if (customerId) where.customerId = customerId;
    if (paymentMode && Object.values(PaymentMode).includes(paymentMode as PaymentMode)) {
      where.paymentMode = paymentMode;
    }
    if (paymentType && Object.values(PaymentType).includes(paymentType as PaymentType)) {
      where.paymentType = paymentType;
    }
    if (fromDate || toDate) {
      where.paymentDate = {
        ...(fromDate && { gte: fromDate }),
        ...(toDate && { lte: new Date(toDate.setHours(23, 59, 59, 999)) }),
      };
    }
    if (search) {
      where.OR = [
        { receiptNumber: { contains: search, mode: 'insensitive' } },
        { transactionRef: { contains: search, mode: 'insensitive' } },
        { customer: { name: { contains: search, mode: 'insensitive' } } },
        { customer: { mobile: { contains: search, mode: 'insensitive' } } },
        { jobCard: { jobNumber: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [payments, total, todayPayments, pendingAgg] = await Promise.all([
      prisma.payment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { paymentDate: 'desc' },
        include: {
          customer: { select: { id: true, customerCode: true, name: true, mobile: true, whatsappNumber: true } },
          jobCard: {
            select: {
              id: true,
              jobNumber: true,
              totalAmount: true,
              paidAmount: true,
              pendingAmount: true,
              device: { select: { brand: true, modelNumber: true } },
            },
          },
          receivedBy: { select: { id: true, fullName: true } },
          receipt: { select: { id: true, receiptNumber: true } },
        },
      }),
      prisma.payment.count({ where }),
      prisma.payment.findMany({
        where: { paymentDate: { gte: dayjs().startOf('day').toDate() } },
        select: { amount: true, paymentType: true, paymentMode: true },
      }),
      prisma.jobCard.aggregate({
        where: { status: { not: 'CANCELLED' } },
        _sum: { pendingAmount: true },
      }),
    ]);

    const todayTotal = todayPayments.reduce(
      (sum, p) => sum + (p.paymentType === PaymentType.REFUND ? -Math.abs(Number(p.amount)) : Number(p.amount)),
      0
    );

    const byMode: Record<string, number> = {};
    for (const p of todayPayments) {
      const delta = p.paymentType === PaymentType.REFUND ? -Math.abs(Number(p.amount)) : Number(p.amount);
      byMode[p.paymentMode] = Number(((byMode[p.paymentMode] || 0) + delta).toFixed(2));
    }

    res.json({
      success: true,
      data: payments,
      summary: {
        todayCollection: Number(todayTotal.toFixed(2)),
        todayByMode: byMode,
        totalOutstanding: Number(pendingAgg._sum.pendingAmount || 0),
      },
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
}

export async function createPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const data = createPaymentSchema.parse(req.body);
    if (data.paymentType === PaymentType.REFUND) {
      throw new AppError('Use the refund endpoint to issue refunds', 400);
    }

    const result = await prisma.$transaction(async (tx) => {
      const job = await tx.jobCard.findUnique({
        where: { id: data.jobCardId },
        include: { customer: true },
      });
      if (!job) throw new AppError('Service Job Card not found', 404);

      const previousBalance = Number(job.pendingAmount);
      const receiptNumber = await generateReceiptNumber(tx);
      const paymentDate = data.paymentDate ? new Date(data.paymentDate) : new Date();

      const payment = await tx.payment.create({
        data: {
          receiptNumber,
          jobCardId: job.id,
          customerId: job.customerId,
          paymentDate,
          amount: data.amount,
          paymentType: data.paymentType,
          paymentMode: data.paymentMode,
          transactionRef: data.transactionRef?.trim() || null,
          remarks: data.remarks?.trim() || null,
          receivedById: req.user!.id,
        },
      });

      const updatedJob = await recalculateJobTotals(job.id, tx);
      const remainingBalance = Number(updatedJob?.pendingAmount || 0);

      const receipt = await tx.receipt.create({
        data: {
          receiptNumber,
          paymentId: payment.id,
          jobCardId: job.id,
          customerId: job.customerId,
          receiptDate: paymentDate,
          totalServiceCharges: updatedJob?.totalAmount ?? job.totalAmount,
          gstType: job.gstType,
          cgstAmount: updatedJob?.cgstAmount ?? job.cgstAmount,
          sgstAmount: updatedJob?.sgstAmount ?? job.sgstAmount,
          igstAmount: updatedJob?.igstAmount ?? job.igstAmount,
          advancePaid: updatedJob?.advancePayment ?? job.advancePayment,
          currentPayment: data.amount,
          previousBalance,
          remainingBalance,
          paymentMode: data.paymentMode,
          amountInWords: amountToIndianWords(data.amount),
        },
      });

      return { payment, receipt, job: updatedJob };
    });

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE_PAYMENT',
      entity: 'Payment',
      entityId: result.payment.id,
      details: { receiptNumber: result.payment.receiptNumber, amount: data.amount, mode: data.paymentMode },
      req,
    });

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createRefund(req: Request, res: Response, next: NextFunction) {
  try {
    const data = refundSchema.parse(req.body);

    const result = await prisma.$transaction(async (tx) => {
      const job = await tx.jobCard.findUnique({ where: { id: data.jobCardId } });
      if (!job) throw new AppError('Job card not found', 404);
      if (data.amount > Number(job.paidAmount)) {
        throw new AppError(
          `Refund amount (₹${data.amount}) exceeds total paid amount (₹${job.paidAmount})`,
          400
        );
      }

      const receiptNumber = await generateReceiptNumber(tx);
      const payment = await tx.payment.create({
        data: {
          receiptNumber,
          jobCardId: job.id,
          customerId: job.customerId,
          amount: data.amount,
          paymentType: PaymentType.REFUND,
          paymentMode: data.paymentMode,
          transactionRef: data.transactionRef?.trim() || null,
          remarks: `REFUND: ${data.remarks.trim()}`,
          receivedById: req.user!.id,
        },
      });

      const updatedJob = await recalculateJobTotals(job.id, tx);

      const receipt = await tx.receipt.create({
        data: {
          receiptNumber,
          paymentId: payment.id,
          jobCardId: job.id,
          customerId: job.customerId,
          totalServiceCharges: updatedJob?.totalAmount ?? job.totalAmount,
          gstType: job.gstType,
          cgstAmount: updatedJob?.cgstAmount ?? job.cgstAmount,
          sgstAmount: updatedJob?.sgstAmount ?? job.sgstAmount,
          igstAmount: updatedJob?.igstAmount ?? job.igstAmount,
          advancePaid: updatedJob?.advancePayment ?? job.advancePayment,
          currentPayment: -data.amount,
          previousBalance: Number(job.pendingAmount),
          remainingBalance: Number(updatedJob?.pendingAmount || 0),
          paymentMode: data.paymentMode,
          amountInWords: `Refund ${amountToIndianWords(data.amount)}`,
        },
      });

      return { payment, receipt, job: updatedJob };
    });

    await logAudit({
      userId: req.user?.id,
      action: 'REFUND_PAYMENT',
      entity: 'Payment',
      entityId: result.payment.id,
      details: { receiptNumber: result.payment.receiptNumber, amount: data.amount, remarks: data.remarks },
      req,
    });

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getReceiptById(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const receipt = await prisma.receipt.findFirst({
      where: { OR: [{ id }, { paymentId: id }] },
      include: {
        payment: {
          include: { receivedBy: { select: { id: true, fullName: true } } },
        },
        customer: true,
        jobCard: {
          include: {
            device: true,
            parts: true,
            technician: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!receipt) throw new AppError('Receipt not found', 404);

    const company = await prisma.companySettings.findUnique({ where: { id: 1 } });

    res.json({
      success: true,
      data: {
        ...receipt,
        company,
      },
    });
  } catch (err) {
    next(err);
  }
}
