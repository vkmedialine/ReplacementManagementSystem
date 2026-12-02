import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { JobStatus, PaymentType } from '@prisma/client';
import { prisma } from '../config/prisma';
import { generateCustomerCode } from '../utils/sequence';
import { AppError } from '../middleware/errorHandler';
import { logAudit } from '../utils/audit';

const customerSchema = z.object({
  name: z.string().min(2, 'Customer name is required'),
  mobile: z.string().min(7, 'Valid mobile number is required').max(20),
  whatsappNumber: z.string().max(20).optional().nullable(),
  alternateNumber: z.string().max(20).optional().nullable(),
  email: z.string().email('Invalid email').optional().or(z.literal('')).nullable(),
  gstNumber: z.string().max(25).optional().nullable(),
  companyName: z.string().max(120).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  city: z.string().max(80).optional().nullable(),
  state: z.string().max(80).optional().nullable(),
  pincode: z.string().max(15).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

export async function listCustomers(req: Request, res: Response, next: NextFunction) {
  try {
    const search = String(req.query.search || '').trim();
    const mobile = String(req.query.mobile || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};
    if (mobile) {
      where.OR = [
        { mobile: { contains: mobile, mode: 'insensitive' } },
        { whatsappNumber: { contains: mobile, mode: 'insensitive' } },
        { alternateNumber: { contains: mobile, mode: 'insensitive' } },
      ];
    } else if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { mobile: { contains: search, mode: 'insensitive' } },
        { customerCode: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { companyName: { contains: search, mode: 'insensitive' } },
        { city: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [customers, total] = await Promise.all([
      prisma.customer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { devices: true, jobCards: true, payments: true } },
          jobCards: {
            where: { status: { not: JobStatus.CANCELLED } },
            select: { totalAmount: true, paidAmount: true, pendingAmount: true },
          },
        },
      }),
      prisma.customer.count({ where }),
    ]);

    const enriched = customers.map((c) => {
      const outstandingBalance = c.jobCards.reduce((sum, j) => sum + Number(j.pendingAmount), 0);
      const totalBilled = c.jobCards.reduce((sum, j) => sum + Number(j.totalAmount), 0);
      const { jobCards: _ignored, ...rest } = c;
      return {
        ...rest,
        outstandingBalance: Number(outstandingBalance.toFixed(2)),
        totalBilled: Number(totalBilled.toFixed(2)),
      };
    });

    res.json({
      success: true,
      data: enriched,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
}

export async function getCustomerById(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const customer = await prisma.customer.findUnique({
      where: { id },
      include: {
        devices: { orderBy: { createdAt: 'desc' } },
        jobCards: {
          orderBy: { registrationDate: 'desc' },
          include: {
            device: { select: { id: true, category: true, brand: true, modelNumber: true, serialNumber: true } },
            technician: { select: { id: true, name: true } },
          },
        },
        payments: {
          orderBy: { paymentDate: 'desc' },
          include: {
            jobCard: { select: { id: true, jobNumber: true } },
            receivedBy: { select: { fullName: true } },
          },
        },
        whatsappMessages: {
          take: 20,
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!customer) throw new AppError('Customer not found', 404);

    const activeJobs = customer.jobCards.filter((j) => j.status !== JobStatus.CANCELLED);
    const totalBilled = activeJobs.reduce((sum, j) => sum + Number(j.totalAmount), 0);
    const totalPaid = customer.payments.reduce(
      (sum, p) => sum + (p.paymentType === PaymentType.REFUND ? -Math.abs(Number(p.amount)) : Number(p.amount)),
      0
    );
    const outstandingBalance = activeJobs.reduce((sum, j) => sum + Number(j.pendingAmount), 0);

    res.json({
      success: true,
      data: {
        ...customer,
        financials: {
          totalBilled: Number(totalBilled.toFixed(2)),
          totalPaid: Number(Math.max(0, totalPaid).toFixed(2)),
          outstandingBalance: Number(outstandingBalance.toFixed(2)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createCustomer(req: Request, res: Response, next: NextFunction) {
  try {
    const data = customerSchema.parse(req.body);
    const customerCode = await generateCustomerCode();

    const customer = await prisma.customer.create({
      data: {
        customerCode,
        name: data.name.trim(),
        mobile: data.mobile.trim(),
        whatsappNumber: data.whatsappNumber?.trim() || data.mobile.trim(),
        alternateNumber: data.alternateNumber?.trim() || null,
        email: data.email?.trim() || null,
        gstNumber: data.gstNumber?.trim().toUpperCase() || null,
        companyName: data.companyName?.trim() || null,
        address: data.address?.trim() || null,
        city: data.city?.trim() || null,
        state: data.state?.trim() || null,
        pincode: data.pincode?.trim() || null,
        notes: data.notes?.trim() || null,
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE',
      entity: 'Customer',
      entityId: customer.id,
      details: { customerCode: customer.customerCode, name: customer.name },
      req,
    });

    res.status(201).json({ success: true, data: customer });
  } catch (err) {
    next(err);
  }
}

export async function updateCustomer(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const data = customerSchema.partial().parse(req.body);

    const customer = await prisma.customer.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name.trim() }),
        ...(data.mobile !== undefined && { mobile: data.mobile.trim() }),
        ...(data.whatsappNumber !== undefined && { whatsappNumber: data.whatsappNumber?.trim() || null }),
        ...(data.alternateNumber !== undefined && { alternateNumber: data.alternateNumber?.trim() || null }),
        ...(data.email !== undefined && { email: data.email?.trim() || null }),
        ...(data.gstNumber !== undefined && { gstNumber: data.gstNumber?.trim().toUpperCase() || null }),
        ...(data.companyName !== undefined && { companyName: data.companyName?.trim() || null }),
        ...(data.address !== undefined && { address: data.address?.trim() || null }),
        ...(data.city !== undefined && { city: data.city?.trim() || null }),
        ...(data.state !== undefined && { state: data.state?.trim() || null }),
        ...(data.pincode !== undefined && { pincode: data.pincode?.trim() || null }),
        ...(data.notes !== undefined && { notes: data.notes?.trim() || null }),
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE',
      entity: 'Customer',
      entityId: customer.id,
      details: { name: customer.name },
      req,
    });

    res.json({ success: true, data: customer });
  } catch (err) {
    next(err);
  }
}

export async function deleteCustomer(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const jobCount = await prisma.jobCard.count({ where: { customerId: id } });
    if (jobCount > 0) {
      throw new AppError(
        `Cannot delete customer with ${jobCount} existing service job card(s). Archive or cancel jobs first.`,
        400
      );
    }

    const deleted = await prisma.customer.delete({ where: { id } });

    await logAudit({
      userId: req.user?.id,
      action: 'DELETE',
      entity: 'Customer',
      entityId: id,
      details: { customerCode: deleted.customerCode, name: deleted.name },
      req,
    });

    res.json({ success: true, message: 'Customer deleted successfully' });
  } catch (err) {
    next(err);
  }
}
