import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';

const trackSchema = z.object({
  jobNumber: z.string().min(3, 'Job Card Number is required'),
  mobile: z.string().min(7, 'Registered Mobile Number is required'),
});

function last10Digits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.slice(-10);
}

export async function getPublicCompanyInfo(_req: Request, res: Response, next: NextFunction) {
  try {
    const settings = await prisma.companySettings.findUnique({
      where: { id: 1 },
      select: {
        appName: true,
        companyName: true,
        logoUrl: true,
        address: true,
        city: true,
        state: true,
        mobile: true,
        whatsappNumber: true,
        email: true,
        website: true,
        defaultLanguage: true,
      },
    });
    res.json({ success: true, data: settings });
  } catch (err) {
    next(err);
  }
}

export async function trackJobPublic(req: Request, res: Response, next: NextFunction) {
  try {
    const { jobNumber, mobile } = trackSchema.parse(req.body);

    const job = await prisma.jobCard.findFirst({
      where: {
        jobNumber: { equals: jobNumber.trim(), mode: 'insensitive' },
      },
      include: {
        customer: { select: { name: true, mobile: true, whatsappNumber: true } },
        device: { select: { category: true, brand: true, modelNumber: true } },
        statusHistory: {
          where: { isCustomerVisible: true },
          orderBy: { createdAt: 'asc' },
          select: { toStatus: true, remarks: true, createdAt: true },
        },
        diagnoses: {
          where: { isCustomerVisible: true },
          orderBy: { createdAt: 'desc' },
          select: { diagnosisTitle: true, findings: true, recommendedSolution: true, createdAt: true },
        },
      },
    });

    if (!job) {
      throw new AppError('No service job found matching the provided Job Card Number and Mobile Number.', 404);
    }

    const inputMobile = last10Digits(mobile);
    const custMobile = last10Digits(job.customer.mobile);
    const custWa = job.customer.whatsappNumber ? last10Digits(job.customer.whatsappNumber) : '';

    if (!inputMobile || (inputMobile !== custMobile && inputMobile !== custWa)) {
      throw new AppError('No service job found matching the provided Job Card Number and Mobile Number.', 404);
    }

    const totalAmount = Number(job.totalAmount);
    const paidAmount = Number(job.paidAmount);
    const pendingAmount = Number(job.pendingAmount);

    let paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID' = 'UNPAID';
    if (totalAmount > 0 && pendingAmount <= 0) paymentStatus = 'PAID';
    else if (paidAmount > 0) paymentStatus = 'PARTIAL';

    // Strictly sanitized customer-facing payload: NO internal notes, NO passwords, NO private business info
    res.json({
      success: true,
      data: {
        jobNumber: job.jobNumber,
        customerName: job.customer.name,
        deviceName: `${job.device.brand} ${job.device.modelNumber}`,
        deviceCategory: job.device.category.replace(/_/g, ' '),
        registrationDate: job.registrationDate,
        expectedDeliveryDate: job.expectedDeliveryDate,
        currentStatus: job.status,
        repairSummary: job.repairSummary,
        payment: {
          status: paymentStatus,
          totalAmount,
          paidAmount,
          pendingAmount,
        },
        updates: job.statusHistory.map((h) => ({
          status: h.toStatus,
          remarks: h.remarks,
          timestamp: h.createdAt,
        })),
        technicianUpdates: job.diagnoses.map((d) => ({
          title: d.diagnosisTitle,
          findings: d.findings,
          recommendation: d.recommendedSolution,
          timestamp: d.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}
