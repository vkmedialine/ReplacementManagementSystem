import dayjs from 'dayjs';
import { prisma } from '../config/prisma';
import { Prisma } from '@prisma/client';

type DbClient = Prisma.TransactionClient | typeof prisma;

export async function generateCustomerCode(db: DbClient = prisma): Promise<string> {
  const last = await db.customer.findFirst({
    orderBy: { id: 'desc' },
    select: { customerCode: true },
  });
  let seq = 1;
  if (last?.customerCode) {
    const match = last.customerCode.match(/(\d+)$/);
    if (match) seq = parseInt(match[1], 10) + 1;
  }
  return `CUST-${String(seq).padStart(5, '0')}`;
}

export async function generateJobNumber(db: DbClient = prisma): Promise<string> {
  const settings = await db.companySettings.findUnique({ where: { id: 1 } });
  const prefix = settings?.jobCardPrefix || 'SC';
  const year = dayjs().year();
  const pattern = `${prefix}-${year}-`;

  const last = await db.jobCard.findFirst({
    where: { jobNumber: { startsWith: pattern } },
    orderBy: { jobNumber: 'desc' },
    select: { jobNumber: true },
  });

  let seq = 1;
  if (last?.jobNumber) {
    const match = last.jobNumber.match(/(\d+)$/);
    if (match) seq = parseInt(match[1], 10) + 1;
  }
  return `${pattern}${String(seq).padStart(5, '0')}`;
}

export async function generateReceiptNumber(db: DbClient = prisma): Promise<string> {
  const settings = await db.companySettings.findUnique({ where: { id: 1 } });
  const prefix = settings?.receiptPrefix || 'REC';
  const year = dayjs().year();
  const pattern = `${prefix}-${year}-`;

  const last = await db.payment.findFirst({
    where: { receiptNumber: { startsWith: pattern } },
    orderBy: { receiptNumber: 'desc' },
    select: { receiptNumber: true },
  });

  let seq = 1;
  if (last?.receiptNumber) {
    const match = last.receiptNumber.match(/(\d+)$/);
    if (match) seq = parseInt(match[1], 10) + 1;
  }
  return `${pattern}${String(seq).padStart(5, '0')}`;
}

export async function generateTechnicianCode(db: DbClient = prisma): Promise<string> {
  const last = await db.technician.findFirst({
    orderBy: { id: 'desc' },
    select: { employeeCode: true },
  });
  let seq = 1;
  if (last?.employeeCode) {
    const match = last.employeeCode.match(/(\d+)$/);
    if (match) seq = parseInt(match[1], 10) + 1;
  }
  return `TECH-${String(seq).padStart(3, '0')}`;
}
