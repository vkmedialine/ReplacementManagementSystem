import dayjs from 'dayjs';
import { DeviceCategory, JobPriority, JobStatus, PrismaClient, ReplacementStatus } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/prisma';
import { AppError } from '../../middleware/errorHandler';

export interface SampleDataCounts {
  customers: number;
  devices: number;
  inventory: number;
  jobs: number;
  replacements: number;
  total: number;
}

export interface ClearSampleDataSummary {
  jobs: number;
  devices: number;
  customers: number;
  inventory: number;
  replacements: number;
  conversations: number;
  contacts: number;
}

export async function getSampleDataCounts(db: PrismaClient = defaultPrisma): Promise<SampleDataCounts> {
  const [customers, devices, inventory, jobs, replacements] = await Promise.all([
    db.customer.count({ where: { isSampleData: true } }),
    db.device.count({ where: { isSampleData: true } }),
    db.inventory.count({ where: { isSampleData: true } }),
    db.jobCard.count({ where: { isSampleData: true } }),
    db.replacement.count({ where: { isSampleData: true } }),
  ]);

  return {
    customers,
    devices,
    inventory,
    jobs,
    replacements,
    total: customers + devices + inventory + jobs + replacements,
  };
}

/**
 * Safely deletes ONLY predefined sample/demo business records (`isSampleData: true`).
 * Preserves database structure, real customer/job data, administrators, users, roles,
 * permissions, system settings, and essential templates.
 */
export async function clearSampleDataRecords(
  db: PrismaClient = defaultPrisma
): Promise<ClearSampleDataSummary> {
  return db.$transaction(async (tx) => {
    const [sampleJobs, sampleReplacements, sampleCustomers] = await Promise.all([
      tx.jobCard.findMany({ where: { isSampleData: true }, select: { id: true } }),
      tx.replacement.findMany({ where: { isSampleData: true }, select: { id: true } }),
      tx.customer.findMany({ where: { isSampleData: true }, select: { id: true } }),
    ]);

    const jobIds = sampleJobs.map((j) => j.id);
    const replacementIds = sampleReplacements.map((r) => r.id);
    const customerIds = sampleCustomers.map((c) => c.id);

    if (jobIds.length > 0) {
      await tx.receipt.deleteMany({ where: { jobCardId: { in: jobIds } } });
      await tx.payment.deleteMany({
        where: { OR: [{ isSampleData: true }, { jobCardId: { in: jobIds } }] },
      });
      await tx.whatsappMessage.deleteMany({ where: { jobCardId: { in: jobIds } } });
      await tx.inventoryTransaction.deleteMany({ where: { jobCardId: { in: jobIds } } });
    } else {
      await tx.payment.deleteMany({ where: { isSampleData: true } });
    }

    // Delete portal conversations linked strictly to sample replacements or sample customers
    let deletedConversationsCount = 0;
    let deletedContactsCount = 0;
    if (replacementIds.length > 0 || customerIds.length > 0) {
      const convConditions = [
        ...(replacementIds.length > 0 ? [{ replacementId: { in: replacementIds } }] : []),
        ...(customerIds.length > 0 ? [{ customerId: { in: customerIds } }] : []),
      ];
      const deletedConvs = await tx.whatsAppConversation.deleteMany({
        where: { OR: convConditions },
      });
      deletedConversationsCount = deletedConvs.count;

      if (customerIds.length > 0) {
        const deletedContacts = await tx.whatsAppContact.deleteMany({
          where: {
            customerId: { in: customerIds },
            conversations: { none: {} },
          },
        });
        deletedContactsCount = deletedContacts.count;
      }
    }

    const deletedReplacements = await tx.replacement.deleteMany({ where: { isSampleData: true } });
    const deletedJobs = await tx.jobCard.deleteMany({ where: { isSampleData: true } });
    const deletedDevices = await tx.device.deleteMany({ where: { isSampleData: true } });
    const deletedCustomers = await tx.customer.deleteMany({ where: { isSampleData: true } });
    const deletedInventory = await tx.inventory.deleteMany({ where: { isSampleData: true } });

    return {
      jobs: deletedJobs.count,
      devices: deletedDevices.count,
      customers: deletedCustomers.count,
      inventory: deletedInventory.count,
      replacements: deletedReplacements.count,
      conversations: deletedConversationsCount,
      contacts: deletedContactsCount,
    };
  });
}

/**
 * Inserts lightweight optional evaluation sample data when the user selects "Keep Sample Data"
 * on a completely fresh database. Creates ZERO extra user accounts or default passwords.
 */
async function ensureOptionalSampleBusinessRecords(db: PrismaClient): Promise<void> {
  const existingBusinessRecords = await db.customer.count();
  if (existingBusinessRecords > 0) {
    return;
  }

  const adminUser = await db.user.findFirst({
    where: { role: { name: 'ADMIN' }, isActive: true },
    orderBy: { id: 'asc' },
  });
  if (!adminUser) {
    throw new AppError(
      'Administrator account must exist before initializing sample data.',
      400,
      'ADMIN_REQUIRED'
    );
  }

  const year = dayjs().year();

  await db.$transaction(async (tx) => {
    const cust1 = await tx.customer.create({
      data: {
        customerCode: 'CUST-00001',
        name: 'Arjun Mehta',
        mobile: '9845098450',
        whatsappNumber: '919845098450',
        email: 'arjun.mehta@example.com',
        companyName: 'Mehta Architects',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560038',
        notes: 'Sample evaluation customer',
        isSampleData: true,
      },
    });

    const cust2 = await tx.customer.create({
      data: {
        customerCode: 'CUST-00002',
        name: 'Neha Kapoor',
        mobile: '9900112233',
        whatsappNumber: '919900112233',
        email: 'neha.k@example.com',
        companyName: 'PixelCraft Studio',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560034',
        notes: 'Sample evaluation customer',
        isSampleData: true,
      },
    });

    const dev1 = await tx.device.create({
      data: {
        customerId: cust1.id,
        category: DeviceCategory.LAPTOP,
        brand: 'Dell',
        modelNumber: 'Latitude 7430',
        serialNumber: 'DL7430-SAMPLE-01',
        productDescription: '14-inch Business Laptop',
        accessoriesReceived: 'USB-C Charger',
        physicalCondition: 'Good',
        warrantyStatus: 'Out of Warranty',
        isSampleData: true,
      },
    });

    const dev2 = await tx.device.create({
      data: {
        customerId: cust2.id,
        category: DeviceCategory.PRINTER,
        brand: 'HP',
        modelNumber: 'LaserJet Pro M404dn',
        serialNumber: 'HPLJ-SAMPLE-02',
        productDescription: 'Monochrome Network Laser Printer',
        accessoriesReceived: 'Power Cable',
        physicalCondition: 'Clean',
        warrantyStatus: 'In Warranty',
        isSampleData: true,
      },
    });

    await tx.inventory.createMany({
      data: [
        {
          productCode: 'SP-SSD-512',
          productName: '512GB NVMe M.2 Gen4 SSD',
          category: 'Storage',
          brand: 'Samsung',
          purchasePrice: 2800,
          sellingPrice: 4200,
          gstRate: 18,
          currentStock: 10,
          minStock: 3,
          isSampleData: true,
        },
        {
          productCode: 'SP-RAM-16D4',
          productName: '16GB DDR4 3200MHz RAM',
          category: 'Memory',
          brand: 'Crucial',
          purchasePrice: 2200,
          sellingPrice: 3400,
          gstRate: 18,
          currentStock: 8,
          minStock: 3,
          isSampleData: true,
        },
      ],
      skipDuplicates: true,
    });

    await tx.jobCard.create({
      data: {
        jobNumber: `SC-${year}-00001`,
        customerId: cust1.id,
        deviceId: dev1.id,
        createdById: adminUser.id,
        status: JobStatus.IN_PROGRESS,
        priority: JobPriority.HIGH,
        reportedProblem: 'Battery drains rapidly and SSD SMART warning on boot',
        estimatedCharges: 4500,
        labourCharges: 800,
        subtotal: 4500,
        totalAmount: 4500,
        pendingAmount: 4500,
        isSampleData: true,
        statusHistory: {
          create: {
            toStatus: JobStatus.IN_PROGRESS,
            remarks: 'Sample evaluation job card',
            changedById: adminUser.id,
          },
        },
      },
    });

    await tx.replacement.create({
      data: {
        ticketNumber: `REP-${year}-00001`,
        customerId: cust2.id,
        assignedUserId: adminUser.id,
        createdById: adminUser.id,
        status: ReplacementStatus.UNDER_PROCESS,
        priority: JobPriority.NORMAL,
        productName: 'HP M404 Fuser Assembly Unit',
        brand: 'HP',
        model: 'LaserJet M404dn',
        oldSerialNo: 'HPLJ-FUSER-OLD1',
        reportedIssue: 'Paper jam at fuser roller under warranty replacement',
        replacementReason: 'OEM warranty unit swap',
        warrantyStatus: 'IN_WARRANTY',
        isSampleData: true,
        items: {
          create: {
            itemDescription: 'HP Fuser Assembly Unit',
            oldSerialNo: 'HPLJ-FUSER-OLD1',
            quantity: 1,
            status: 'UNDER_PROCESS',
          },
        },
      },
    });
  });
}

/**
 * Executes Step 5 sample data choice ('KEEP' or 'CLEAR') idempotently.
 */
export async function applySampleDataChoice(
  action: 'KEEP' | 'CLEAR',
  db: PrismaClient = defaultPrisma
) {
  const installation = await db.systemInstallation.findUnique({ where: { id: 1 } });
  if (installation?.isCompleted) {
    throw new AppError(
      'Installation is already completed. Sample data can be managed from Settings.',
      403,
      'SETUP_ALREADY_COMPLETED'
    );
  }

  let deletedSummary: ClearSampleDataSummary | null = null;
  if (action === 'CLEAR') {
    deletedSummary = await clearSampleDataRecords(db);
  } else {
    await ensureOptionalSampleBusinessRecords(db);
  }

  const remainingCounts = await getSampleDataCounts(db);

  if (installation) {
    await db.systemInstallation.update({
      where: { id: 1 },
      data: {
        sampleDataHandled: true,
        sampleDataChoice: action,
        currentStep: Math.max(installation.currentStep, 5),
      },
    });
  }

  return {
    choice: action,
    deletedSummary,
    sampleCounts: remainingCounts,
  };
}
