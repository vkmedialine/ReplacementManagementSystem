import { Request, Response, NextFunction } from 'express';
import dayjs from 'dayjs';
import { JobStatus, PaymentType } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middleware/errorHandler';

export async function generateReport(req: Request, res: Response, next: NextFunction) {
  try {
    const type = String(req.params.type || '').toLowerCase();
    const fromDate = req.query.fromDate
      ? dayjs(String(req.query.fromDate)).startOf('day').toDate()
      : dayjs().startOf('month').toDate();
    const toDate = req.query.toDate
      ? dayjs(String(req.query.toDate)).endOf('day').toDate()
      : dayjs().endOf('day').toDate();
    const search = String(req.query.search || '').trim().toLowerCase();

    const matchesSearch = (obj: Record<string, unknown>) => {
      if (!search) return true;
      return Object.values(obj).some((v) => String(v ?? '').toLowerCase().includes(search));
    };

    switch (type) {
      case 'daily-jobs':
      case 'monthly-jobs':
      case 'pending-jobs':
      case 'completed-jobs':
      case 'delivered-jobs':
      case 'cancelled-jobs': {
        const where: Record<string, unknown> = {
          registrationDate: { gte: fromDate, lte: toDate },
        };
        if (type === 'pending-jobs') {
          where.status = {
            in: [
              JobStatus.RECEIVED,
              JobStatus.UNDER_INSPECTION,
              JobStatus.ESTIMATE_PENDING,
              JobStatus.WAITING_FOR_APPROVAL,
              JobStatus.WAITING_FOR_PARTS,
              JobStatus.IN_PROGRESS,
              JobStatus.TESTING,
            ],
          };
        } else if (type === 'completed-jobs') {
          where.status = { in: [JobStatus.READY_FOR_DELIVERY, JobStatus.DELIVERED] };
        } else if (type === 'delivered-jobs') {
          where.status = JobStatus.DELIVERED;
        } else if (type === 'cancelled-jobs') {
          where.status = JobStatus.CANCELLED;
        }

        const jobs = await prisma.jobCard.findMany({
          where,
          orderBy: { registrationDate: 'desc' },
          include: {
            customer: { select: { name: true, mobile: true, city: true } },
            device: { select: { category: true, brand: true, modelNumber: true, serialNumber: true } },
            technician: { select: { name: true } },
          },
        });

        const rows = jobs
          .map((j) => ({
            jobNumber: j.jobNumber,
            date: dayjs(j.registrationDate).format('DD-MM-YYYY'),
            customer: j.customer.name,
            mobile: j.customer.mobile,
            device: `${j.device.brand} ${j.device.modelNumber}`,
            category: j.device.category.replace(/_/g, ' '),
            technician: j.technician?.name || 'Unassigned',
            status: j.status.replace(/_/g, ' '),
            totalAmount: Number(j.totalAmount),
            paidAmount: Number(j.paidAmount),
            pendingAmount: Number(j.pendingAmount),
          }))
          .filter(matchesSearch);

        return res.json({
          success: true,
          data: {
            title: type.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) + ' Report',
            columns: [
              { key: 'jobNumber', label: 'Job No' },
              { key: 'date', label: 'Date' },
              { key: 'customer', label: 'Customer' },
              { key: 'mobile', label: 'Mobile' },
              { key: 'device', label: 'Device' },
              { key: 'technician', label: 'Technician' },
              { key: 'status', label: 'Status' },
              { key: 'totalAmount', label: 'Total (₹)', isCurrency: true },
              { key: 'paidAmount', label: 'Paid (₹)', isCurrency: true },
              { key: 'pendingAmount', label: 'Pending (₹)', isCurrency: true },
            ],
            rows,
            summary: {
              totalRecords: rows.length,
              totalAmount: Number(rows.reduce((s, r) => s + r.totalAmount, 0).toFixed(2)),
              totalPaid: Number(rows.reduce((s, r) => s + r.paidAmount, 0).toFixed(2)),
              totalPending: Number(rows.reduce((s, r) => s + r.pendingAmount, 0).toFixed(2)),
            },
          },
        });
      }

      case 'customers': {
        const customers = await prisma.customer.findMany({
          orderBy: { createdAt: 'desc' },
          include: {
            _count: { select: { devices: true, jobCards: true } },
            jobCards: {
              where: { status: { not: JobStatus.CANCELLED } },
              select: { totalAmount: true, paidAmount: true, pendingAmount: true },
            },
          },
        });

        const rows = customers
          .map((c) => ({
            customerCode: c.customerCode,
            name: c.name,
            mobile: c.mobile,
            company: c.companyName || '-',
            city: c.city || '-',
            devices: c._count.devices,
            jobs: c._count.jobCards,
            totalBilled: Number(c.jobCards.reduce((s, j) => s + Number(j.totalAmount), 0).toFixed(2)),
            outstanding: Number(c.jobCards.reduce((s, j) => s + Number(j.pendingAmount), 0).toFixed(2)),
          }))
          .filter(matchesSearch);

        return res.json({
          success: true,
          data: {
            title: 'Customer Report',
            columns: [
              { key: 'customerCode', label: 'Code' },
              { key: 'name', label: 'Customer Name' },
              { key: 'mobile', label: 'Mobile' },
              { key: 'company', label: 'Company' },
              { key: 'city', label: 'City' },
              { key: 'devices', label: 'Devices' },
              { key: 'jobs', label: 'Jobs' },
              { key: 'totalBilled', label: 'Total Billed (₹)', isCurrency: true },
              { key: 'outstanding', label: 'Outstanding (₹)', isCurrency: true },
            ],
            rows,
            summary: {
              totalRecords: rows.length,
              totalBilled: Number(rows.reduce((s, r) => s + r.totalBilled, 0).toFixed(2)),
              totalOutstanding: Number(rows.reduce((s, r) => s + r.outstanding, 0).toFixed(2)),
            },
          },
        });
      }

      case 'technician-performance': {
        const techs = await prisma.technician.findMany({
          include: {
            assignedJobs: {
              where: { registrationDate: { gte: fromDate, lte: toDate } },
            },
          },
        });

        const rows = techs
          .map((t) => {
            const total = t.assignedJobs.length;
            const completed = t.assignedJobs.filter(
              (j) => j.status === JobStatus.READY_FOR_DELIVERY || j.status === JobStatus.DELIVERED
            ).length;
            const pending = t.assignedJobs.filter(
              (j) =>
                j.status !== JobStatus.READY_FOR_DELIVERY &&
                j.status !== JobStatus.DELIVERED &&
                j.status !== JobStatus.CANCELLED
            ).length;
            const revenue = t.assignedJobs
              .filter((j) => j.status !== JobStatus.CANCELLED)
              .reduce((s, j) => s + Number(j.totalAmount), 0);

            return {
              employeeCode: t.employeeCode,
              name: t.name,
              specialization: t.specialization || '-',
              totalJobs: total,
              completedJobs: completed,
              pendingJobs: pending,
              completionRate: total > 0 ? `${Math.round((completed / total) * 100)}%` : '0%',
              revenue: Number(revenue.toFixed(2)),
            };
          })
          .filter(matchesSearch);

        return res.json({
          success: true,
          data: {
            title: 'Technician Performance Report',
            columns: [
              { key: 'employeeCode', label: 'Code' },
              { key: 'name', label: 'Technician' },
              { key: 'specialization', label: 'Specialization' },
              { key: 'totalJobs', label: 'Assigned' },
              { key: 'completedJobs', label: 'Completed' },
              { key: 'pendingJobs', label: 'Pending' },
              { key: 'completionRate', label: 'Completion %' },
              { key: 'revenue', label: 'Revenue (₹)', isCurrency: true },
            ],
            rows,
            summary: {
              totalRecords: rows.length,
              totalRevenue: Number(rows.reduce((s, r) => s + r.revenue, 0).toFixed(2)),
            },
          },
        });
      }

      case 'device-categories': {
        const jobs = await prisma.jobCard.findMany({
          where: { registrationDate: { gte: fromDate, lte: toDate } },
          include: { device: { select: { category: true } } },
        });
        const map = new Map<string, { jobs: number; delivered: number; revenue: number }>();
        for (const j of jobs) {
          const cat = j.device.category.replace(/_/g, ' ');
          const entry = map.get(cat) || { jobs: 0, delivered: 0, revenue: 0 };
          entry.jobs += 1;
          if (j.status === JobStatus.DELIVERED) entry.delivered += 1;
          if (j.status !== JobStatus.CANCELLED) entry.revenue += Number(j.totalAmount);
          map.set(cat, entry);
        }

        const rows = Array.from(map.entries())
          .map(([category, v]) => ({
            category,
            totalJobs: v.jobs,
            deliveredJobs: v.delivered,
            revenue: Number(v.revenue.toFixed(2)),
          }))
          .filter(matchesSearch);

        return res.json({
          success: true,
          data: {
            title: 'Device Category Report',
            columns: [
              { key: 'category', label: 'Device Category' },
              { key: 'totalJobs', label: 'Total Jobs' },
              { key: 'deliveredJobs', label: 'Delivered' },
              { key: 'revenue', label: 'Revenue (₹)', isCurrency: true },
            ],
            rows,
            summary: {
              totalRecords: rows.length,
              totalRevenue: Number(rows.reduce((s, r) => s + r.revenue, 0).toFixed(2)),
            },
          },
        });
      }

      case 'daily-collections':
      case 'monthly-revenue': {
        const payments = await prisma.payment.findMany({
          where: { paymentDate: { gte: fromDate, lte: toDate } },
          orderBy: { paymentDate: 'desc' },
          include: {
            customer: { select: { name: true, mobile: true } },
            jobCard: { select: { jobNumber: true } },
            receivedBy: { select: { fullName: true } },
          },
        });

        const rows = payments
          .map((p) => ({
            receiptNumber: p.receiptNumber,
            date: dayjs(p.paymentDate).format('DD-MM-YYYY HH:mm'),
            jobNumber: p.jobCard.jobNumber,
            customer: p.customer.name,
            paymentType: p.paymentType,
            paymentMode: p.paymentMode.replace(/_/g, ' '),
            reference: p.transactionRef || '-',
            receivedBy: p.receivedBy.fullName,
            amount:
              p.paymentType === PaymentType.REFUND ? -Math.abs(Number(p.amount)) : Number(p.amount),
          }))
          .filter(matchesSearch);

        return res.json({
          success: true,
          data: {
            title: type === 'daily-collections' ? 'Daily Collection Report' : 'Monthly Revenue Report',
            columns: [
              { key: 'receiptNumber', label: 'Receipt No' },
              { key: 'date', label: 'Date & Time' },
              { key: 'jobNumber', label: 'Job No' },
              { key: 'customer', label: 'Customer' },
              { key: 'paymentType', label: 'Type' },
              { key: 'paymentMode', label: 'Mode' },
              { key: 'reference', label: 'Ref No' },
              { key: 'amount', label: 'Amount (₹)', isCurrency: true },
            ],
            rows,
            summary: {
              totalRecords: rows.length,
              netCollected: Number(rows.reduce((s, r) => s + r.amount, 0).toFixed(2)),
            },
          },
        });
      }

      case 'outstanding-payments': {
        const jobs = await prisma.jobCard.findMany({
          where: {
            pendingAmount: { gt: 0 },
            status: { not: JobStatus.CANCELLED },
          },
          orderBy: { pendingAmount: 'desc' },
          include: {
            customer: { select: { name: true, mobile: true } },
            device: { select: { brand: true, modelNumber: true } },
          },
        });

        const rows = jobs
          .map((j) => ({
            jobNumber: j.jobNumber,
            date: dayjs(j.registrationDate).format('DD-MM-YYYY'),
            customer: j.customer.name,
            mobile: j.customer.mobile,
            device: `${j.device.brand} ${j.device.modelNumber}`,
            status: j.status.replace(/_/g, ' '),
            totalAmount: Number(j.totalAmount),
            paidAmount: Number(j.paidAmount),
            pendingAmount: Number(j.pendingAmount),
          }))
          .filter(matchesSearch);

        return res.json({
          success: true,
          data: {
            title: 'Outstanding Payment Report',
            columns: [
              { key: 'jobNumber', label: 'Job No' },
              { key: 'date', label: 'Date' },
              { key: 'customer', label: 'Customer' },
              { key: 'mobile', label: 'Mobile' },
              { key: 'device', label: 'Device' },
              { key: 'status', label: 'Status' },
              { key: 'totalAmount', label: 'Total (₹)', isCurrency: true },
              { key: 'paidAmount', label: 'Paid (₹)', isCurrency: true },
              { key: 'pendingAmount', label: 'Pending (₹)', isCurrency: true },
            ],
            rows,
            summary: {
              totalRecords: rows.length,
              totalOutstanding: Number(rows.reduce((s, r) => s + r.pendingAmount, 0).toFixed(2)),
            },
          },
        });
      }

      case 'spare-parts': {
        const parts = await prisma.jobPart.findMany({
          where: { createdAt: { gte: fromDate, lte: toDate } },
          orderBy: { createdAt: 'desc' },
          include: {
            jobCard: { select: { jobNumber: true } },
            inventory: { select: { currentStock: true, purchasePrice: true } },
          },
        });

        const rows = parts
          .map((p) => ({
            date: dayjs(p.createdAt).format('DD-MM-YYYY'),
            jobNumber: p.jobCard.jobNumber,
            partCode: p.partCode || '-',
            partName: p.partName,
            quantity: p.quantity,
            unitPrice: Number(p.unitPrice),
            totalPrice: Number(p.totalPrice),
            currentStock: p.inventory?.currentStock ?? '-',
          }))
          .filter(matchesSearch);

        return res.json({
          success: true,
          data: {
            title: 'Spare Parts Usage Report',
            columns: [
              { key: 'date', label: 'Date' },
              { key: 'jobNumber', label: 'Job No' },
              { key: 'partCode', label: 'Part Code' },
              { key: 'partName', label: 'Part Name' },
              { key: 'quantity', label: 'Qty' },
              { key: 'unitPrice', label: 'Unit Price (₹)', isCurrency: true },
              { key: 'totalPrice', label: 'Total (₹)', isCurrency: true },
              { key: 'currentStock', label: 'Current Stock' },
            ],
            rows,
            summary: {
              totalRecords: rows.length,
              totalQuantity: rows.reduce((s, r) => s + r.quantity, 0),
              totalValue: Number(rows.reduce((s, r) => s + r.totalPrice, 0).toFixed(2)),
            },
          },
        });
      }

      case 'gst': {
        const jobs = await prisma.jobCard.findMany({
          where: {
            registrationDate: { gte: fromDate, lte: toDate },
            status: { not: JobStatus.CANCELLED },
          },
          orderBy: { registrationDate: 'desc' },
          include: {
            customer: { select: { name: true, gstNumber: true, state: true } },
          },
        });

        const rows = jobs
          .map((j) => ({
            jobNumber: j.jobNumber,
            date: dayjs(j.registrationDate).format('DD-MM-YYYY'),
            customer: j.customer.name,
            gstin: j.customer.gstNumber || 'Unregistered',
            state: j.customer.state || '-',
            taxableValue: Number(j.subtotal),
            gstType: j.gstType.replace(/_/g, '+'),
            cgst: Number(j.cgstAmount),
            sgst: Number(j.sgstAmount),
            igst: Number(j.igstAmount),
            totalTax: Number((Number(j.cgstAmount) + Number(j.sgstAmount) + Number(j.igstAmount)).toFixed(2)),
            invoiceTotal: Number(j.totalAmount),
          }))
          .filter(matchesSearch);

        return res.json({
          success: true,
          data: {
            title: 'GST Tax Summary Report',
            columns: [
              { key: 'jobNumber', label: 'Job / Inv No' },
              { key: 'date', label: 'Date' },
              { key: 'customer', label: 'Customer' },
              { key: 'gstin', label: 'Customer GSTIN' },
              { key: 'taxableValue', label: 'Taxable (₹)', isCurrency: true },
              { key: 'gstType', label: 'Tax Type' },
              { key: 'cgst', label: 'CGST (₹)', isCurrency: true },
              { key: 'sgst', label: 'SGST (₹)', isCurrency: true },
              { key: 'igst', label: 'IGST (₹)', isCurrency: true },
              { key: 'invoiceTotal', label: 'Grand Total (₹)', isCurrency: true },
            ],
            rows,
            summary: {
              totalRecords: rows.length,
              taxableTotal: Number(rows.reduce((s, r) => s + r.taxableValue, 0).toFixed(2)),
              cgstTotal: Number(rows.reduce((s, r) => s + r.cgst, 0).toFixed(2)),
              sgstTotal: Number(rows.reduce((s, r) => s + r.sgst, 0).toFixed(2)),
              igstTotal: Number(rows.reduce((s, r) => s + r.igst, 0).toFixed(2)),
              grandTotal: Number(rows.reduce((s, r) => s + r.invoiceTotal, 0).toFixed(2)),
            },
          },
        });
      }

      default:
        throw new AppError(`Unknown report type: ${type}`, 400);
    }
  } catch (err) {
    next(err);
  }
}
