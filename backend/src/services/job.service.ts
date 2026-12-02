import { Prisma, PaymentType } from '@prisma/client';
import { prisma } from '../config/prisma';
import { calculateGst } from '../utils/gst';

type DbClient = Prisma.TransactionClient | typeof prisma;

export async function recalculateJobTotals(jobCardId: number, db: DbClient = prisma) {
  const job = await db.jobCard.findUnique({
    where: { id: jobCardId },
    include: {
      parts: true,
      payments: true,
    },
  });

  if (!job) return null;

  const partsTotal = job.parts.reduce((acc, p) => acc + Number(p.totalPrice), 0);
  const labourCharges = Number(job.labourCharges);
  const estimatedCharges = Number(job.estimatedCharges);

  // If actual parts or labour are entered, base subtotal on them; otherwise use estimatedCharges
  const actualBase = Number((partsTotal + labourCharges).toFixed(2));
  const subtotal = actualBase > 0 ? actualBase : estimatedCharges;

  const gstCalc = calculateGst(subtotal, Number(job.gstRate), job.gstType);

  let paidAmount = 0;
  let advancePayment = 0;
  for (const pay of job.payments) {
    const amt = Number(pay.amount);
    if (pay.paymentType === PaymentType.REFUND) {
      paidAmount -= Math.abs(amt);
    } else {
      paidAmount += amt;
      if (pay.paymentType === PaymentType.ADVANCE) {
        advancePayment += amt;
      }
    }
  }
  paidAmount = Number(Math.max(0, paidAmount).toFixed(2));
  advancePayment = Number(advancePayment.toFixed(2));

  const pendingAmount = Number(Math.max(0, gstCalc.totalAmount - paidAmount).toFixed(2));

  return db.jobCard.update({
    where: { id: jobCardId },
    data: {
      partsTotal: Number(partsTotal.toFixed(2)),
      subtotal: Number(subtotal.toFixed(2)),
      cgstAmount: gstCalc.cgstAmount,
      sgstAmount: gstCalc.sgstAmount,
      igstAmount: gstCalc.igstAmount,
      totalAmount: gstCalc.totalAmount,
      advancePayment,
      paidAmount,
      pendingAmount,
    },
  });
}
