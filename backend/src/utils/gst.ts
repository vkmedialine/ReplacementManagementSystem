import { GstType } from '@prisma/client';

export interface GstCalculation {
  gstType: GstType;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalGst: number;
  totalAmount: number;
}

export function determineGstType(
  enableGst: boolean,
  companyState?: string | null,
  customerState?: string | null,
  explicitType?: GstType
): GstType {
  if (!enableGst) return GstType.NONE;
  if (explicitType) return explicitType;
  if (!companyState || !customerState) return GstType.CGST_SGST;
  return companyState.trim().toLowerCase() === customerState.trim().toLowerCase()
    ? GstType.CGST_SGST
    : GstType.IGST;
}

export function calculateGst(
  subtotal: number,
  gstRate: number,
  gstType: GstType
): GstCalculation {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const safeRate = gstType === GstType.NONE ? 0 : Math.max(0, Number(gstRate) || 0);

  const totalGst = Number(((safeSubtotal * safeRate) / 100).toFixed(2));
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (gstType === GstType.CGST_SGST) {
    cgstAmount = Number((totalGst / 2).toFixed(2));
    sgstAmount = Number((totalGst - cgstAmount).toFixed(2));
  } else if (gstType === GstType.IGST) {
    igstAmount = totalGst;
  }

  return {
    gstType,
    gstRate: safeRate,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalGst,
    totalAmount: Number((safeSubtotal + totalGst).toFixed(2)),
  };
}
