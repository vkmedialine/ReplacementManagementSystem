import { PrismaClient, DeviceCategory, JobStatus, GstType, PaymentMode, PaymentType, InventoryTransactionType } from '@prisma/client';
import bcrypt from 'bcryptjs';
import dayjs from 'dayjs';

const prisma = new PrismaClient();

const PERMISSIONS = [
  { code: 'dashboard.view', module: 'Dashboard', description: 'View dashboard metrics and charts' },
  { code: 'customers.read', module: 'Customers', description: 'View customer directory and history' },
  { code: 'customers.write', module: 'Customers', description: 'Create and edit customers' },
  { code: 'customers.delete', module: 'Customers', description: 'Delete customers' },
  { code: 'devices.read', module: 'Devices', description: 'View registered devices' },
  { code: 'devices.write', module: 'Devices', description: 'Add and edit devices' },
  { code: 'devices.delete', module: 'Devices', description: 'Delete devices' },
  { code: 'jobs.read', module: 'Job Cards', description: 'View service job cards' },
  { code: 'jobs.write', module: 'Job Cards', description: 'Create and edit job cards' },
  { code: 'jobs.delete', module: 'Job Cards', description: 'Delete or cancel job cards' },
  { code: 'jobs.update_status', module: 'Job Cards', description: 'Update job status, diagnosis, and parts' },
  { code: 'jobs.view_password', module: 'Job Cards', description: 'Decrypt and view customer device passwords' },
  { code: 'payments.read', module: 'Payments', description: 'View payments and receipts' },
  { code: 'payments.write', module: 'Payments', description: 'Receive payments and issue receipts' },
  { code: 'payments.refund', module: 'Payments', description: 'Process payment refunds' },
  { code: 'inventory.read', module: 'Inventory', description: 'View spare parts inventory' },
  { code: 'inventory.write', module: 'Inventory', description: 'Add/edit parts and adjust stock' },
  { code: 'technicians.read', module: 'Technicians', description: 'View technician profiles and workload' },
  { code: 'technicians.manage', module: 'Technicians', description: 'Create and manage technicians' },
  { code: 'reports.view', module: 'Reports', description: 'View and export analytical reports' },
  { code: 'whatsapp.send', module: 'WhatsApp', description: 'Send WhatsApp updates and manage templates' },
  { code: 'settings.manage', module: 'Settings', description: 'Configure company, GST, WhatsApp, and system settings' },
  { code: 'users.manage', module: 'Users & Roles', description: 'Manage users, roles, and permissions' },
  { code: 'audit.view', module: 'Security', description: 'View system audit logs and backups' },
];

const ROLE_DEFS: Record<string, { displayName: string; description: string; permissions: string[] }> = {
  ADMIN: {
    displayName: 'Administrator',
    description: 'Full unrestricted access to all modules, security, and settings',
    permissions: PERMISSIONS.map((p) => p.code),
  },
  MANAGER: {
    displayName: 'Manager',
    description: 'Operations management across jobs, customers, technicians, inventory, and reports',
    permissions: PERMISSIONS.map((p) => p.code).filter((c) => c !== 'users.manage'),
  },
  RECEPTIONIST: {
    displayName: 'Receptionist',
    description: 'Front-desk customer intake, job registration, payments, receipts, and WhatsApp updates',
    permissions: [
      'dashboard.view',
      'customers.read', 'customers.write',
      'devices.read', 'devices.write',
      'jobs.read', 'jobs.write', 'jobs.update_status',
      'payments.read', 'payments.write',
      'inventory.read',
      'technicians.read',
      'whatsapp.send',
    ],
  },
  TECHNICIAN: {
    displayName: 'Technician',
    description: 'Diagnose assigned devices, log repair notes, add spare parts, and update job status',
    permissions: [
      'dashboard.view',
      'customers.read',
      'devices.read', 'devices.write',
      'jobs.read', 'jobs.update_status', 'jobs.view_password',
      'inventory.read',
      'technicians.read',
      'whatsapp.send',
    ],
  },
  ACCOUNTANT: {
    displayName: 'Accountant',
    description: 'Manage payments, refunds, GST reports, daily collections, and financial analytics',
    permissions: [
      'dashboard.view',
      'customers.read',
      'jobs.read',
      'payments.read', 'payments.write', 'payments.refund',
      'inventory.read',
      'reports.view',
    ],
  },
};

const WHATSAPP_TEMPLATES = [
  {
    code: 'JOB_RECEIVED',
    name: 'Job Received',
    metaTemplateName: 'job_received_notification',
    triggerStatus: JobStatus.RECEIVED,
    body: 'Dear {{customer_name}},\nYour {{device_name}} has been received successfully for service.\nJob Card No: {{job_number}}\nWe will keep you updated about the repair status.\nThank you for choosing {{company_name}}.',
    isSystem: true,
  },
  {
    code: 'UNDER_INSPECTION',
    name: 'Under Inspection',
    metaTemplateName: 'job_under_inspection',
    triggerStatus: JobStatus.UNDER_INSPECTION,
    body: 'Dear {{customer_name}},\nYour device (Job No: {{job_number}}) is currently under inspection.\nWe will update you shortly.\nThank you.',
    isSystem: true,
  },
  {
    code: 'ESTIMATE_APPROVAL',
    name: 'Estimate Approval',
    metaTemplateName: 'job_estimate_approval',
    triggerStatus: JobStatus.WAITING_FOR_APPROVAL,
    body: 'Dear {{customer_name}},\nThe estimated repair cost for Job No: {{job_number}} is ₹{{amount}}.\nPlease confirm your approval so we can proceed.',
    isSystem: true,
  },
  {
    code: 'REPAIR_IN_PROGRESS',
    name: 'Repair In Progress',
    metaTemplateName: 'job_repair_in_progress',
    triggerStatus: JobStatus.IN_PROGRESS,
    body: 'Dear {{customer_name}},\nRepair work for your {{device_name}} has started.\nJob Card No: {{job_number}}.\nThank you.',
    isSystem: true,
  },
  {
    code: 'WAITING_FOR_PARTS',
    name: 'Waiting for Spare Parts',
    metaTemplateName: 'job_waiting_for_parts',
    triggerStatus: JobStatus.WAITING_FOR_PARTS,
    body: 'Dear {{customer_name}},\nYour device repair is currently waiting for spare parts.\nJob Card No: {{job_number}}.\nWe will update you once the parts arrive.',
    isSystem: true,
  },
  {
    code: 'READY_FOR_DELIVERY',
    name: 'Ready for Delivery',
    metaTemplateName: 'job_ready_for_delivery',
    triggerStatus: JobStatus.READY_FOR_DELIVERY,
    body: 'Dear {{customer_name}},\nGood news! Your device repair is completed.\nJob Card No: {{job_number}}.\nFinal Amount: ₹{{amount}}.\nYour device is ready for collection.\nThank you!',
    isSystem: true,
  },
  {
    code: 'DELIVERED',
    name: 'Delivered',
    metaTemplateName: 'job_delivered_confirmation',
    triggerStatus: JobStatus.DELIVERED,
    body: 'Dear {{customer_name}},\nYour device has been successfully delivered.\nJob Card No: {{job_number}}.\nThank you for choosing {{company_name}}.',
    isSystem: true,
  },
  {
    code: 'PAYMENT_REMINDER',
    name: 'Payment Reminder',
    metaTemplateName: 'payment_reminder',
    triggerStatus: null,
    body: 'Dear {{customer_name}},\nThis is a friendly reminder regarding the pending balance of ₹{{pending_amount}} for Job Card No: {{job_number}} ({{device_name}}).\nTrack your job: {{tracking_url}}\nThank you, {{company_name}}.',
    isSystem: true,
  },
];

async function main() {
  console.log('Seeding Service Center Management System database...');

  // 1. Seed Permissions
  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: perm.code },
      update: { module: perm.module, description: perm.description },
      create: perm,
    });
  }
  const allPerms = await prisma.permission.findMany();
  const permMap = new Map(allPerms.map((p) => [p.code, p.id]));

  // 2. Seed Roles & RolePermissions
  const roleMap = new Map<string, number>();
  for (const [roleName, def] of Object.entries(ROLE_DEFS)) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: { displayName: def.displayName, description: def.description },
      create: { name: roleName, displayName: def.displayName, description: def.description, isSystem: true },
    });
    roleMap.set(roleName, role.id);

    for (const permCode of def.permissions) {
      const permId = permMap.get(permCode);
      if (permId) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: permId } },
          update: {},
          create: { roleId: role.id, permissionId: permId },
        });
      }
    }
  }

  // 3. Seed Company Settings
  await prisma.companySettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      companyName: 'TechCare IT Service Center',
      address: '2nd Floor, Horizon Tech Plaza, MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
      mobile: '+91 9876543210',
      whatsappNumber: '919876543210',
      email: 'support@techcare-it.in',
      website: 'https://techcare-it.in',
      gstin: '29AABCT1234F1Z5',
      invoicePrefix: 'INV',
      jobCardPrefix: 'SC',
      receiptPrefix: 'REC',
      currency: 'INR',
      currencySymbol: '₹',
      dateFormat: 'DD-MM-YYYY',
      timezone: 'Asia/Kolkata',
      defaultGstRate: 18,
      enableGst: true,
    },
  });

  // 4. Seed WhatsApp Templates
  for (const tpl of WHATSAPP_TEMPLATES) {
    await prisma.whatsappTemplate.upsert({
      where: { code: tpl.code },
      update: {},
      create: tpl,
    });
  }

  // 5. Seed Users
  const hash = (pw: string) => bcrypt.hashSync(pw, 10);

  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@techcare.in' },
    update: {},
    create: {
      email: 'admin@techcare.in',
      username: 'admin',
      passwordHash: hash('Admin@123'),
      fullName: 'Rajesh Sharma',
      phone: '9876543210',
      roleId: roleMap.get('ADMIN')!,
    },
  });

  await prisma.user.upsert({
    where: { email: 'manager@techcare.in' },
    update: {},
    create: {
      email: 'manager@techcare.in',
      username: 'manager',
      passwordHash: hash('Manager@123'),
      fullName: 'Priya Nair',
      phone: '9876543211',
      roleId: roleMap.get('MANAGER')!,
    },
  });

  const receptionUser = await prisma.user.upsert({
    where: { email: 'reception@techcare.in' },
    update: {},
    create: {
      email: 'reception@techcare.in',
      username: 'reception',
      passwordHash: hash('Reception@123'),
      fullName: 'Sneha Kulkarni',
      phone: '9876543212',
      roleId: roleMap.get('RECEPTIONIST')!,
    },
  });

  await prisma.user.upsert({
    where: { email: 'accounts@techcare.in' },
    update: {},
    create: {
      email: 'accounts@techcare.in',
      username: 'accounts',
      passwordHash: hash('Accounts@123'),
      fullName: 'Vikram Desai',
      phone: '9876543213',
      roleId: roleMap.get('ACCOUNTANT')!,
    },
  });

  // 6. Seed Technicians
  const techSpecs = [
    { email: 'amit.tech@techcare.in', username: 'amit_tech', name: 'Amit Verma', mobile: '9845011101', code: 'TECH-001', spec: 'Laptop Chip-Level & Motherboard Repair' },
    { email: 'karthik.tech@techcare.in', username: 'karthik_tech', name: 'Karthik Reddy', mobile: '9845011102', code: 'TECH-002', spec: 'Servers, NAS & Enterprise Networking' },
    { email: 'deepak.tech@techcare.in', username: 'deepak_tech', name: 'Deepak Joshi', mobile: '9845011103', code: 'TECH-003', spec: 'Printers, CCTV, DVR/NVR & UPS Systems' },
  ];

  const technicians = [];
  for (const t of techSpecs) {
    const u = await prisma.user.upsert({
      where: { email: t.email },
      update: {},
      create: {
        email: t.email,
        username: t.username,
        passwordHash: hash('Tech@123'),
        fullName: t.name,
        phone: t.mobile,
        roleId: roleMap.get('TECHNICIAN')!,
      },
    });
    const tech = await prisma.technician.upsert({
      where: { employeeCode: t.code },
      update: {},
      create: {
        userId: u.id,
        employeeCode: t.code,
        name: t.name,
        mobile: t.mobile,
        email: t.email,
        specialization: t.spec,
      },
    });
    technicians.push(tech);
  }

  // 7. Seed Realistic Sample Business Data (idempotent check)
  const existingCustomers = await prisma.customer.count();
  if (existingCustomers === 0) {
    const customerData = [
      { customerCode: 'CUST-00001', name: 'Arjun Mehta', mobile: '9845098450', whatsappNumber: '919845098450', email: 'arjun.mehta@gmail.com', companyName: 'Mehta Architects', gstNumber: '29AABCM1234A1Z2', address: '42 Indiranagar 100ft Rd', city: 'Bengaluru', state: 'Karnataka', pincode: '560038', notes: 'Priority AMC corporate client', isSampleData: true },
      { customerCode: 'CUST-00002', name: 'Neha Kapoor', mobile: '9900112233', whatsappNumber: '919900112233', email: 'neha.k@designstudio.in', companyName: 'PixelCraft Studio', address: '18 Koramangala 4th Block', city: 'Bengaluru', state: 'Karnataka', pincode: '560034', notes: 'Prefers WhatsApp updates before calling', isSampleData: true },
      { customerCode: 'CUST-00003', name: 'Suresh Iyer', mobile: '9820198201', whatsappNumber: '919820198201', email: 'suresh@iyerlogistics.com', companyName: 'Iyer Logistics Pvt Ltd', gstNumber: '27AAACI4567B1Z8', address: '12 Andheri East', city: 'Mumbai', state: 'Maharashtra', pincode: '400069', notes: 'Inter-state GST billing (IGST)', isSampleData: true },
      { customerCode: 'CUST-00004', name: 'Kavitha Rao', mobile: '9741234567', whatsappNumber: '919741234567', email: 'kavitha.rao@clinic.in', companyName: 'Sri Sai Diagnostics', address: '88 Jayanagar 3rd Block', city: 'Bengaluru', state: 'Karnataka', pincode: '560011', isSampleData: true },
      { customerCode: 'CUST-00005', name: 'Mohammed Farhan', mobile: '9611223344', whatsappNumber: '919611223344', email: 'farhan@cloudedge.io', companyName: 'CloudEdge Solutions', gstNumber: '29AADCC9988K1Z1', address: '55 Whitefield Main Rd', city: 'Bengaluru', state: 'Karnataka', pincode: '560066', isSampleData: true },
      { customerCode: 'CUST-00006', name: 'Rohan Malhotra', mobile: '9886554433', whatsappNumber: '919886554433', email: 'rohan.m@outlook.com', address: '7 HSR Layout Sector 2', city: 'Bengaluru', state: 'Karnataka', pincode: '560102', isSampleData: true },
    ];

    const customers = [];
    for (const c of customerData) {
      customers.push(await prisma.customer.create({ data: c }));
    }

    // Devices
    const deviceData = [
      { customerId: customers[0].id, category: DeviceCategory.LAPTOP, brand: 'Dell', modelNumber: 'Latitude 7430', serialNumber: 'DL7430-99182', productDescription: '14-inch i7 16GB Business Laptop', accessoriesReceived: '65W USB-C Charger, Laptop Bag', physicalCondition: 'Minor lid scratches', warrantyStatus: 'Out of Warranty', isSampleData: true },
      { customerId: customers[0].id, category: DeviceCategory.PRINTER, brand: 'HP', modelNumber: 'LaserJet Pro M404dn', serialNumber: 'HPLJ-404882', productDescription: 'Monochrome Network Laser Printer', accessoriesReceived: 'Power Cable', physicalCondition: 'Good', warrantyStatus: 'Out of Warranty', isSampleData: true },
      { customerId: customers[1].id, category: DeviceCategory.LAPTOP, brand: 'Apple', modelNumber: 'MacBook Pro 14 M2', serialNumber: 'C02YM442MD6R', productDescription: 'Space Gray 16GB/512GB', accessoriesReceived: 'MagSafe Charger', physicalCondition: 'Clean body, screen flickering', warrantyStatus: 'Expired', isSampleData: true },
      { customerId: customers[2].id, category: DeviceCategory.SERVER, brand: 'HPE', modelNumber: 'ProLiant ML350 Gen10', serialNumber: 'HPE-ML350-7721', productDescription: 'Dual Xeon Tower Server RAID-5', accessoriesReceived: 'Dual Power Cords', physicalCondition: 'Dusty chassis, Drive Bay 2 amber LED', warrantyStatus: 'AMC', isSampleData: true },
      { customerId: customers[3].id, category: DeviceCategory.DESKTOP_COMPUTER, brand: 'Lenovo', modelNumber: 'ThinkCentre M720q', serialNumber: 'LN-M720-5519', productDescription: 'Tiny Desktop PC i5 8GB', accessoriesReceived: '65W Adapter', physicalCondition: 'Good', warrantyStatus: 'Out of Warranty', isSampleData: true },
      { customerId: customers[4].id, category: DeviceCategory.DVR_NVR, brand: 'Hikvision', modelNumber: 'DS-7616NI-K2', serialNumber: 'HIK-NVR-1609', productDescription: '16-Channel 4K NVR', accessoriesReceived: 'Power Adapter, Mouse', physicalCondition: 'No video output on HDMI', warrantyStatus: 'Out of Warranty', isSampleData: true },
      { customerId: customers[5].id, category: DeviceCategory.UPS, brand: 'APC', modelNumber: 'Back-UPS BX1100C-IN', serialNumber: 'APC-1100-4410', productDescription: '1100VA / 660W UPS', accessoriesReceived: 'Unit Only', physicalCondition: 'Battery weak alarm', warrantyStatus: 'Expired', isSampleData: true },
      { customerId: customers[4].id, category: DeviceCategory.ROUTER, brand: 'Cisco', modelNumber: 'RV340 Dual WAN', serialNumber: 'CSC-RV340-812', productDescription: 'Gigabit Dual WAN VPN Router', accessoriesReceived: '12V Adapter', physicalCondition: 'WAN1 port dead', warrantyStatus: 'Out of Warranty', isSampleData: true },
    ];

    const devices = [];
    for (const d of deviceData) {
      devices.push(await prisma.device.create({ data: d }));
    }

    // Inventory Spare Parts
    const inventoryData = [
      { productCode: 'SP-SSD-512', productName: '512GB NVMe M.2 Gen4 SSD', category: 'Storage', brand: 'Samsung', purchasePrice: 2800, sellingPrice: 4200, gstRate: 18, currentStock: 14, minStock: 5, supplier: 'Ingram Micro', stockLocation: 'Rack A1', isSampleData: true },
      { productCode: 'SP-RAM-16D4', productName: '16GB DDR4 3200MHz SO-DIMM RAM', category: 'Memory', brand: 'Crucial', purchasePrice: 2200, sellingPrice: 3400, gstRate: 18, currentStock: 10, minStock: 4, supplier: 'Redington', stockLocation: 'Rack A2', isSampleData: true },
      { productCode: 'SP-BAT-DL74', productName: 'Dell Latitude 7430 4-Cell Battery', category: 'Battery', brand: 'Dell OEM', purchasePrice: 3600, sellingPrice: 5200, gstRate: 18, currentStock: 3, minStock: 5, supplier: 'TechParts India', stockLocation: 'Rack B1', isSampleData: true },
      { productCode: 'SP-LCD-14FHD', productName: '14-inch FHD IPS eDP Display Panel', category: 'Display', brand: 'BOE', purchasePrice: 4100, sellingPrice: 6500, gstRate: 18, currentStock: 6, minStock: 3, supplier: 'ScreenHub', stockLocation: 'Rack B3', isSampleData: true },
      { productCode: 'SP-FUSER-M404', productName: 'HP M404 Fuser Film Sleeve & Roller Kit', category: 'Printer Parts', brand: 'HP Compatible', purchasePrice: 1200, sellingPrice: 2400, gstRate: 18, currentStock: 8, minStock: 3, supplier: 'PrintZone', stockLocation: 'Rack C1', isSampleData: true },
      { productCode: 'SP-HDD-SAS2T', productName: '2TB 10K RPM Enterprise SAS Drive', category: 'Server Storage', brand: 'HPE', purchasePrice: 9500, sellingPrice: 13500, gstRate: 18, currentStock: 2, minStock: 3, supplier: 'Redington', stockLocation: 'Rack D1', isSampleData: true },
      { productCode: 'SP-UPS-12V7A', productName: '12V 7Ah Sealed Lead Acid Battery', category: 'Power', brand: 'Exide', purchasePrice: 750, sellingPrice: 1250, gstRate: 28, currentStock: 18, minStock: 6, supplier: 'PowerMax', stockLocation: 'Rack E1', isSampleData: true },
      { productCode: 'SP-PASTE-MX4', productName: 'Thermal Compound & Cooling Service Kit', category: 'Consumables', brand: 'Arctic', purchasePrice: 350, sellingPrice: 750, gstRate: 18, currentStock: 25, minStock: 5, supplier: 'Ingram Micro', stockLocation: 'Rack A4', isSampleData: true },
      { productCode: 'SP-NVR-SMPS', productName: '12V 5A Heavy Duty NVR Power Supply', category: 'CCTV Parts', brand: 'Hikvision', purchasePrice: 600, sellingPrice: 1150, gstRate: 18, currentStock: 9, minStock: 4, supplier: 'SecuTech', stockLocation: 'Rack C4', isSampleData: true },
      { productCode: 'SP-MB-IC', productName: 'Motherboard Power Management IC (PMIC)', category: 'Chip-Level', brand: 'Texas Instruments', purchasePrice: 450, sellingPrice: 1500, gstRate: 18, currentStock: 12, minStock: 5, supplier: 'ChipSource', stockLocation: 'Rack B2', isSampleData: true },
    ];

    const parts = [];
    for (const item of inventoryData) {
      parts.push(await prisma.inventory.create({ data: item }));
    }

    // Create 8 Job Cards spanning past 2 months and current month
    const year = dayjs().year();
    const jobConfigs = [
      {
        num: `SC-${year}-00001`,
        customer: customers[0],
        device: devices[0],
        tech: technicians[0],
        daysAgo: 18,
        status: JobStatus.DELIVERED,
        problem: 'Battery not holding charge and laptop overheating during CAD rendering',
        inspection: 'Swollen battery detected, clogged heatsink fan',
        labour: 1500,
        partIdx: [2, 7],
        gstType: GstType.CGST_SGST,
        advance: 2000,
        paidFull: true,
        paymentMode: PaymentMode.UPI,
        repairSummary: 'Replaced battery with OEM 4-cell pack, cleaned fan assembly and reapplied thermal paste.',
      },
      {
        num: `SC-${year}-00002`,
        customer: customers[2],
        device: devices[3],
        tech: technicians[1],
        daysAgo: 12,
        status: JobStatus.DELIVERED,
        problem: 'RAID array degraded, Bay 2 SAS drive failing with amber indicator',
        inspection: 'SMART errors confirmed on Bay 2 disk; RAID controller healthy',
        labour: 3500,
        partIdx: [5],
        gstType: GstType.IGST,
        advance: 5000,
        paidFull: true,
        paymentMode: PaymentMode.BANK_TRANSFER,
        repairSummary: 'Replaced failed 2TB SAS HDD, rebuilt RAID-5 array cleanly, verified integrity.',
      },
      {
        num: `SC-${year}-00003`,
        customer: customers[1],
        device: devices[2],
        tech: technicians[0],
        daysAgo: 5,
        status: JobStatus.READY_FOR_DELIVERY,
        problem: 'Intermittent display backlight flickering and USB-C charging drop',
        inspection: 'Display flex cable strain and PMIC voltage ripple found',
        labour: 2500,
        partIdx: [9],
        gstType: GstType.CGST_SGST,
        advance: 1500,
        paidFull: false,
        paymentMode: PaymentMode.UPI,
        repairSummary: 'Replaced PMIC chip and reseated eDP flex harness. Stress tested for 6 hours.',
      },
      {
        num: `SC-${year}-00004`,
        customer: customers[0],
        device: devices[1],
        tech: technicians[2],
        daysAgo: 3,
        status: JobStatus.IN_PROGRESS,
        problem: 'Paper jam near exit tray and smudged print output',
        inspection: 'Torn fuser film sleeve and worn pressure roller',
        labour: 1200,
        partIdx: [4],
        gstType: GstType.CGST_SGST,
        advance: 1000,
        paidFull: false,
        paymentMode: PaymentMode.CASH,
        repairSummary: null,
      },
      {
        num: `SC-${year}-00005`,
        customer: customers[3],
        device: devices[4],
        tech: technicians[0],
        daysAgo: 2,
        status: JobStatus.WAITING_FOR_APPROVAL,
        problem: 'System extremely slow, Windows boot failures',
        inspection: 'Old HDD failing bad sectors; recommend 512GB NVMe SSD + 16GB RAM upgrade',
        labour: 1200,
        partIdx: [],
        estimated: 8800,
        gstType: GstType.CGST_SGST,
        advance: 500,
        paidFull: false,
        paymentMode: PaymentMode.CASH,
        repairSummary: null,
      },
      {
        num: `SC-${year}-00006`,
        customer: customers[4],
        device: devices[5],
        tech: technicians[2],
        daysAgo: 2,
        status: JobStatus.WAITING_FOR_PARTS,
        problem: 'NVR powers on briefly then reboots continuously; no HDMI output',
        inspection: 'Faulty internal power regulator and weak external 12V SMPS',
        labour: 1500,
        partIdx: [8],
        gstType: GstType.CGST_SGST,
        advance: 0,
        paidFull: false,
        paymentMode: PaymentMode.UPI,
        repairSummary: null,
      },
      {
        num: `SC-${year}-00007`,
        customer: customers[5],
        device: devices[6],
        tech: technicians[2],
        daysAgo: 1,
        status: JobStatus.UNDER_INSPECTION,
        problem: 'UPS switches off immediately on power cut with continuous beep',
        inspection: 'Checking dual 12V 7Ah batteries and inverter charging circuit',
        labour: 600,
        partIdx: [],
        estimated: 3100,
        gstType: GstType.CGST_SGST,
        advance: 0,
        paidFull: false,
        paymentMode: PaymentMode.CASH,
        repairSummary: null,
      },
      {
        num: `SC-${year}-00008`,
        customer: customers[4],
        device: devices[7],
        tech: technicians[1],
        daysAgo: 0,
        status: JobStatus.RECEIVED,
        problem: 'WAN1 gigabit port no link light after lightning surge',
        inspection: 'Awaiting bench diagnostics',
        labour: 0,
        partIdx: [],
        estimated: 2500,
        gstType: GstType.CGST_SGST,
        advance: 500,
        paidFull: false,
        paymentMode: PaymentMode.UPI,
        repairSummary: null,
      },
    ];

    let receiptSeq = 1;
    for (const cfg of jobConfigs) {
      const regDate = dayjs().subtract(cfg.daysAgo, 'day').toDate();
      const expDate = dayjs(regDate).add(4, 'day').toDate();

      let partsSum = 0;
      for (const pIdx of cfg.partIdx) {
        partsSum += Number(parts[pIdx].sellingPrice);
      }

      const subtotal = partsSum + cfg.labour;
      const effectiveBase = subtotal > 0 ? subtotal : (cfg.estimated || 0);
      const gstRate = 18;
      const gstTotal = Number(((effectiveBase * gstRate) / 100).toFixed(2));
      const cgst = cfg.gstType === GstType.CGST_SGST ? Number((gstTotal / 2).toFixed(2)) : 0;
      const sgst = cfg.gstType === GstType.CGST_SGST ? Number((gstTotal / 2).toFixed(2)) : 0;
      const igst = cfg.gstType === GstType.IGST ? gstTotal : 0;
      const totalAmount = Number((effectiveBase + cgst + sgst + igst).toFixed(2));

      const paidAmount = cfg.paidFull ? totalAmount : cfg.advance;
      const pendingAmount = Math.max(0, Number((totalAmount - paidAmount).toFixed(2)));

      const job = await prisma.jobCard.create({
        data: {
          jobNumber: cfg.num,
          customerId: cfg.customer.id,
          deviceId: cfg.device.id,
          technicianId: cfg.tech.id,
          createdById: receptionUser.id,
          registrationDate: regDate,
          status: cfg.status,
          reportedProblem: cfg.problem,
          physicalCondition: cfg.device.physicalCondition,
          accessoriesReceived: cfg.device.accessoriesReceived,
          initialInspection: cfg.inspection,
          expectedDeliveryDate: expDate,
          completedAt: cfg.status === JobStatus.DELIVERED || cfg.status === JobStatus.READY_FOR_DELIVERY ? dayjs(regDate).add(2, 'day').toDate() : null,
          deliveredAt: cfg.status === JobStatus.DELIVERED ? dayjs(regDate).add(3, 'day').toDate() : null,
          estimatedCharges: cfg.estimated || effectiveBase,
          labourCharges: cfg.labour,
          partsTotal: partsSum,
          subtotal: effectiveBase,
          gstType: cfg.gstType,
          gstRate,
          cgstAmount: cgst,
          sgstAmount: sgst,
          igstAmount: igst,
          totalAmount,
          advancePayment: cfg.advance,
          paidAmount,
          pendingAmount,
          repairSummary: cfg.repairSummary,
          isSampleData: true,
        },
      });

      // Assignment record
      await prisma.jobAssignment.create({
        data: {
          jobCardId: job.id,
          technicianId: cfg.tech.id,
          assignedById: receptionUser.id,
          assignedAt: regDate,
          isCurrent: true,
        },
      });

      // Status history
      await prisma.jobStatusHistory.create({
        data: {
          jobCardId: job.id,
          fromStatus: null,
          toStatus: JobStatus.RECEIVED,
          remarks: 'Device checked in and Job Card generated.',
          changedById: receptionUser.id,
          createdAt: regDate,
        },
      });

      if (cfg.status !== JobStatus.RECEIVED) {
        await prisma.jobStatusHistory.create({
          data: {
            jobCardId: job.id,
            fromStatus: JobStatus.RECEIVED,
            toStatus: cfg.status,
            remarks: cfg.repairSummary || cfg.inspection,
            changedById: adminUser.id,
            createdAt: dayjs(regDate).add(1, 'day').toDate(),
          },
        });
      }

      // Diagnosis
      if (cfg.status !== JobStatus.RECEIVED) {
        await prisma.jobDiagnosis.create({
          data: {
            jobCardId: job.id,
            technicianId: cfg.tech.id,
            createdById: adminUser.id,
            diagnosisTitle: 'Initial Hardware & System Diagnostic',
            findings: cfg.inspection,
            recommendedSolution: cfg.repairSummary || 'Component replacement & bench burn-in testing',
            estimatedCost: effectiveBase,
            isCustomerVisible: true,
          },
        });
      }

      // Parts used + inventory deduction log
      for (const pIdx of cfg.partIdx) {
        const inv = parts[pIdx];
        const unitPrice = Number(inv.sellingPrice);
        const pGst = Number(((unitPrice * Number(inv.gstRate)) / 100).toFixed(2));
        await prisma.jobPart.create({
          data: {
            jobCardId: job.id,
            inventoryId: inv.id,
            partName: inv.productName,
            partCode: inv.productCode,
            quantity: 1,
            unitPrice,
            gstRate: inv.gstRate,
            gstAmount: pGst,
            totalPrice: unitPrice,
            addedById: adminUser.id,
          },
        });
        await prisma.inventoryTransaction.create({
          data: {
            inventoryId: inv.id,
            jobCardId: job.id,
            type: InventoryTransactionType.JOB_USAGE,
            quantity: 1,
            unitPrice,
            previousStock: inv.currentStock + 1,
            newStock: inv.currentStock,
            referenceNo: cfg.num,
            remarks: `Used in job ${cfg.num}`,
            createdById: adminUser.id,
          },
        });
      }

      // Payments & Receipts
      if (cfg.advance > 0) {
        const recNo = `REC-${year}-${String(receiptSeq++).padStart(5, '0')}`;
        const pay = await prisma.payment.create({
          data: {
            receiptNumber: recNo,
            jobCardId: job.id,
            customerId: cfg.customer.id,
            paymentDate: regDate,
            amount: cfg.advance,
            paymentType: PaymentType.ADVANCE,
            paymentMode: cfg.paymentMode,
            transactionRef: cfg.paymentMode === PaymentMode.CASH ? null : `TXN${Math.floor(100000 + Math.random() * 900000)}`,
            remarks: 'Advance received at job registration',
            receivedById: receptionUser.id,
            isSampleData: true,
          },
        });
        await prisma.receipt.create({
          data: {
            receiptNumber: recNo,
            paymentId: pay.id,
            jobCardId: job.id,
            customerId: cfg.customer.id,
            receiptDate: regDate,
            totalServiceCharges: totalAmount,
            gstType: cfg.gstType,
            cgstAmount: cgst,
            sgstAmount: sgst,
            igstAmount: igst,
            advancePaid: cfg.advance,
            currentPayment: cfg.advance,
            previousBalance: totalAmount,
            remainingBalance: Math.max(0, Number((totalAmount - cfg.advance).toFixed(2))),
            paymentMode: cfg.paymentMode,
            amountInWords: `Rupees ${cfg.advance.toFixed(0)} Only`,
          },
        });
      }

      if (cfg.paidFull && totalAmount > cfg.advance) {
        const remaining = Number((totalAmount - cfg.advance).toFixed(2));
        const recNo = `REC-${year}-${String(receiptSeq++).padStart(5, '0')}`;
        const payDate = dayjs(regDate).add(3, 'day').toDate();
        const pay = await prisma.payment.create({
          data: {
            receiptNumber: recNo,
            jobCardId: job.id,
            customerId: cfg.customer.id,
            paymentDate: payDate,
            amount: remaining,
            paymentType: PaymentType.FINAL,
            paymentMode: cfg.paymentMode,
            transactionRef: `TXN${Math.floor(100000 + Math.random() * 900000)}`,
            remarks: 'Final settlement at device delivery',
            receivedById: receptionUser.id,
            isSampleData: true,
          },
        });
        await prisma.receipt.create({
          data: {
            receiptNumber: recNo,
            paymentId: pay.id,
            jobCardId: job.id,
            customerId: cfg.customer.id,
            receiptDate: payDate,
            totalServiceCharges: totalAmount,
            gstType: cfg.gstType,
            cgstAmount: cgst,
            sgstAmount: sgst,
            igstAmount: igst,
            advancePaid: cfg.advance,
            currentPayment: remaining,
            previousBalance: remaining,
            remainingBalance: 0,
            paymentMode: cfg.paymentMode,
            amountInWords: `Rupees ${Math.round(remaining)} Only`,
          },
        });
      }
    }
    console.log('Sample customers, devices, inventory, jobs, and payments created.');
  }

  console.log('Database seeding completed successfully!');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
