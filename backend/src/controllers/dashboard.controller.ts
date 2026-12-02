import { Request, Response, NextFunction } from 'express';
import dayjs from 'dayjs';
import { JobStatus, PaymentType } from '@prisma/client';
import { prisma } from '../config/prisma';

export async function getDashboardData(_req: Request, res: Response, next: NextFunction) {
  try {
    const startOfToday = dayjs().startOf('day').toDate();
    const startOfMonth = dayjs().startOf('month').toDate();
    const sixMonthsAgo = dayjs().subtract(5, 'month').startOf('month').toDate();

    const [
      totalCustomers,
      totalDevices,
      totalJobCards,
      jobsByStatus,
      allJobsPendingPayments,
      todayPayments,
      monthPayments,
      sixMonthPayments,
      sixMonthJobs,
      devicesByCategory,
      technicians,
      recentJobs,
      recentDelivered,
      recentPayments,
      recentCustomers,
      lowStockItems,
    ] = await Promise.all([
      prisma.customer.count(),
      prisma.device.count(),
      prisma.jobCard.count(),
      prisma.jobCard.groupBy({
        by: ['status'],
        _count: { id: true },
      }),
      prisma.jobCard.aggregate({
        where: { status: { not: JobStatus.CANCELLED } },
        _sum: { pendingAmount: true },
      }),
      prisma.payment.findMany({
        where: { paymentDate: { gte: startOfToday } },
        select: { amount: true, paymentType: true },
      }),
      prisma.payment.findMany({
        where: { paymentDate: { gte: startOfMonth } },
        select: { amount: true, paymentType: true },
      }),
      prisma.payment.findMany({
        where: { paymentDate: { gte: sixMonthsAgo } },
        select: { amount: true, paymentType: true, paymentDate: true },
      }),
      prisma.jobCard.findMany({
        where: { registrationDate: { gte: sixMonthsAgo } },
        select: { registrationDate: true, status: true },
      }),
      prisma.device.groupBy({
        by: ['category'],
        _count: { id: true },
      }),
      prisma.technician.findMany({
        where: { isActive: true },
        include: {
          assignedJobs: {
            select: { status: true, totalAmount: true },
          },
        },
      }),
      prisma.jobCard.findMany({
        take: 6,
        orderBy: { registrationDate: 'desc' },
        include: {
          customer: { select: { id: true, name: true, mobile: true } },
          device: { select: { category: true, brand: true, modelNumber: true } },
          technician: { select: { id: true, name: true } },
        },
      }),
      prisma.jobCard.findMany({
        where: { status: JobStatus.DELIVERED },
        take: 6,
        orderBy: { deliveredAt: 'desc' },
        include: {
          customer: { select: { id: true, name: true, mobile: true } },
          device: { select: { brand: true, modelNumber: true } },
        },
      }),
      prisma.payment.findMany({
        take: 6,
        orderBy: { paymentDate: 'desc' },
        include: {
          customer: { select: { id: true, name: true } },
          jobCard: { select: { id: true, jobNumber: true } },
        },
      }),
      prisma.customer.findMany({
        take: 6,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { devices: true, jobCards: true } },
        },
      }),
      prisma.inventory.findMany({
        where: { isActive: true },
        select: { id: true, productCode: true, productName: true, currentStock: true, minStock: true },
      }),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const row of jobsByStatus) {
      statusCounts[row.status] = row._count.id;
    }

    const pendingStatuses: JobStatus[] = [
      JobStatus.RECEIVED,
      JobStatus.UNDER_INSPECTION,
      JobStatus.ESTIMATE_PENDING,
      JobStatus.WAITING_FOR_APPROVAL,
      JobStatus.WAITING_FOR_PARTS,
    ];
    const inProgressStatuses: JobStatus[] = [JobStatus.IN_PROGRESS, JobStatus.TESTING];

    const pendingJobs = pendingStatuses.reduce((sum, s) => sum + (statusCounts[s] || 0), 0);
    const inProgressJobs = inProgressStatuses.reduce((sum, s) => sum + (statusCounts[s] || 0), 0);
    const completedJobs = (statusCounts[JobStatus.READY_FOR_DELIVERY] || 0) + (statusCounts[JobStatus.DELIVERED] || 0);
    const deliveredJobs = statusCounts[JobStatus.DELIVERED] || 0;

    const sumPayments = (rows: { amount: unknown; paymentType: PaymentType }[]) =>
      Number(
        rows
          .reduce(
            (sum, p) =>
              sum + (p.paymentType === PaymentType.REFUND ? -Math.abs(Number(p.amount)) : Number(p.amount)),
            0
          )
          .toFixed(2)
      );

    const todaysCollections = sumPayments(todayPayments);
    const monthlyRevenue = sumPayments(monthPayments);
    const pendingPayments = Number(allJobsPendingPayments._sum.pendingAmount || 0);

    // Monthly Service Revenue & Monthly Job Registration (last 6 months)
    const months: { key: string; label: string; revenue: number; jobs: number; delivered: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const m = dayjs().subtract(i, 'month');
      months.push({
        key: m.format('YYYY-MM'),
        label: m.format('MMM YYYY'),
        revenue: 0,
        jobs: 0,
        delivered: 0,
      });
    }
    const monthIndex = new Map(months.map((m) => [m.key, m]));

    for (const p of sixMonthPayments) {
      const k = dayjs(p.paymentDate).format('YYYY-MM');
      const bucket = monthIndex.get(k);
      if (bucket) {
        const delta = p.paymentType === PaymentType.REFUND ? -Math.abs(Number(p.amount)) : Number(p.amount);
        bucket.revenue = Number((bucket.revenue + delta).toFixed(2));
      }
    }

    for (const j of sixMonthJobs) {
      const k = dayjs(j.registrationDate).format('YYYY-MM');
      const bucket = monthIndex.get(k);
      if (bucket) {
        bucket.jobs += 1;
        if (j.status === JobStatus.DELIVERED) bucket.delivered += 1;
      }
    }

    const jobStatusChart = Object.entries(statusCounts).map(([status, count]) => ({
      status,
      label: status.replace(/_/g, ' '),
      count,
    }));

    const deviceCategoryChart = devicesByCategory
      .map((d) => ({
        category: d.category,
        label: d.category.replace(/_/g, ' '),
        count: d._count.id,
      }))
      .sort((a, b) => b.count - a.count);

    const technicianPerformance = technicians.map((t) => {
      const total = t.assignedJobs.length;
      const completed = t.assignedJobs.filter(
        (j) => j.status === JobStatus.READY_FOR_DELIVERY || j.status === JobStatus.DELIVERED
      ).length;
      const active = t.assignedJobs.filter(
        (j) =>
          j.status !== JobStatus.DELIVERED &&
          j.status !== JobStatus.CANCELLED &&
          j.status !== JobStatus.READY_FOR_DELIVERY
      ).length;
      const revenue = t.assignedJobs
        .filter((j) => j.status !== JobStatus.CANCELLED)
        .reduce((sum, j) => sum + Number(j.totalAmount), 0);
      return {
        id: t.id,
        name: t.name,
        totalJobs: total,
        completedJobs: completed,
        activeJobs: active,
        revenue: Number(revenue.toFixed(2)),
      };
    });

    const lowStockCount = lowStockItems.filter((i) => i.currentStock <= i.minStock).length;

    res.json({
      success: true,
      data: {
        summary: {
          totalCustomers,
          totalDevices,
          totalJobCards,
          pendingJobs,
          inProgressJobs,
          completedJobs,
          deliveredJobs,
          todaysCollections,
          pendingPayments,
          monthlyRevenue,
          lowStockCount,
        },
        charts: {
          monthlyRevenue: months,
          jobStatusOverview: jobStatusChart,
          deviceCategoryStats: deviceCategoryChart,
          technicianPerformance,
          monthlyJobRegistration: months,
        },
        recentActivities: {
          recentJobs,
          recentDelivered,
          recentPayments,
          recentCustomers,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}
