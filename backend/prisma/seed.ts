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
  { code: 'whatsapp.portal', module: 'WhatsApp Portal', description: 'Access WhatsApp Web portal, manage conversations and reply' },
  { code: 'whatsapp.templates', module: 'WhatsApp Templates', description: 'Create and manage WhatsApp templates and quick replies' },
  { code: 'replacements.read', module: 'Replacements', description: 'View replacement tickets and history' },
  { code: 'replacements.write', module: 'Replacements', description: 'Create and update replacement requests' },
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
      'replacements.read', 'replacements.write',
      'payments.read', 'payments.write',
      'inventory.read',
      'technicians.read',
      'whatsapp.send',
      'whatsapp.send', 'whatsapp.portal', 'whatsapp.templates',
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
      'replacements.read', 'replacements.write',
      'inventory.read',
      'technicians.read',
      'whatsapp.send',
      'whatsapp.send', 'whatsapp.portal',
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
  {
    code: 'THANK_YOU_CONTACTING',
    name: 'Thank You for Contacting Us',
    metaTemplateName: 'thank_you_for_contacting',
    triggerStatus: null,
    body: 'Hello {{customer_name}},\n\nThank you for contacting {{company_name}}! We truly appreciate you reaching out to us.\n\nOur support team has received your inquiry and will assist you promptly. Feel free to share your device model, serial number, or requirement details here for faster assistance.\n\nWarm regards,\n{{company_name}} Support Team',
    isSystem: true,
  },
  {
    code: 'THANK_YOU_SERVICE_INQUIRY',
    name: 'Thank You — Service & Replacement Inquiry',
    metaTemplateName: 'thank_you_service_inquiry',
    triggerStatus: null,
    body: 'Dear {{customer_name}},\n\nThank you for contacting {{company_name}} regarding your {{device_name}}.\n\nReference Number: {{job_number}}\nOur technical team is reviewing your request and will share an update shortly. Track live status anytime: {{tracking_url}}\n\nBest regards,\n{{company_name}}',
    isSystem: true,
  },
  {
    code: 'THANK_YOU_FOLLOWUP',
    name: 'Thank You for Contacting — Follow-Up',
    metaTemplateName: 'thank_you_contact_followup',
    triggerStatus: null,
    body: 'Hello {{customer_name}},\n\nThank you for connecting with {{company_name}} today. We hope our team was able to assist you clearly.\n\nIf you need a repair estimate, warranty replacement update, or pickup scheduling, simply reply to this message anytime.\n\nThank you for choosing {{company_name}}!',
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
    update: {
      companyName: 'VK MEDIALINE',
      email: 'support@vkmedialine.in',
      website: 'https://vkmedialine.in',
      replacementPrefix: 'REP',
    },
    create: {
      id: 1,
      companyName: 'TechCare IT Service Center',
      address: '2nd Floor, Horizon Tech Plaza, MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
      companyName: 'VK MEDIALINE',
      address: '12/4, Commercial Centre, Nehru Place',
      city: 'New Delhi',
      state: 'Delhi',
      pincode: '110019',
      mobile: '+91 9876543210',
      whatsappNumber: '919876543210',
      email: 'support@techcare-it.in',
      website: 'https://techcare-it.in',
      gstin: '29AABCT1234F1Z5',
      email: 'support@vkmedialine.in',
      website: 'https://vkmedialine.in',
      gstin: '07AAAAA0000A1Z5',
      invoicePrefix: 'INV',
      jobCardPrefix: 'SC',
      replacementPrefix: 'REP',
      receiptPrefix: 'REC',
      currency: 'INR',
      currencySymbol: '₹',
      dateFormat: 'DD-MM-YYYY',
      timezone: 'Asia/Kolkata',
      defaultGstRate: 18,
      enableGst: true,
      whatsappDeliveryMode: 'CLOUD_API',
      whatsappApiVersion: 'v21.0',
      whatsappDisplayName: 'VK Medialine',
    },
  });

  // 3b. Seed WhatsApp Account
  const defaultAccount = await prisma.whatsAppAccount.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      name: 'VK Medialine Official WhatsApp',
      metaAppId: '123456789012345',
      wabaId: '109876543210987',
      phoneNumberId: '101234567890123',
      displayPhoneNumber: '+91 98765 43210',
      businessDisplayName: 'VK Medialine',
      apiVersion: 'v21.0',
      isActive: true,
      qualityRating: 'GREEN',
      messagingLimit: 'TIER_1K',
    },
  });

  // 3c. Seed WhatsApp Labels
  const labelsToSeed = [
    { name: 'New Customer', color: '#3B82F6', description: 'First-time customer inquiry' },
    { name: 'Replacement', color: '#8B5CF6', description: 'Product replacement request' },
    { name: 'Warranty', color: '#EC4899', description: 'Warranty claim and verification' },
    { name: 'Technical Support', color: '#F59E0B', description: 'Technical assistance and troubleshooting' },
    { name: 'Payment', color: '#10B981', description: 'Payment and invoice queries' },
    { name: 'Pending Supplier', color: '#EF4444', description: 'Awaiting replacement unit from vendor' },
    { name: 'Urgent', color: '#DC2626', description: 'High-priority VIP replacement' },
    { name: 'Completed', color: '#059669', description: 'Replacement completed and delivered' },
  ];

  for (const lbl of labelsToSeed) {
    await prisma.whatsAppLabel.upsert({
      where: { name: lbl.name },
      update: { color: lbl.color, description: lbl.description },
      create: { ...lbl, isSystem: true },
    });
  }

  // 3d. Seed WhatsApp Quick Replies
  const quickRepliesToSeed = [
    {
      shortcut: '/welcome',
      title: 'Welcome Message',
      category: 'General',
      content: 'Hello {{customer_name}}, welcome to VK MEDIALINE! How can we assist you with your product replacement or service today?',
      variables: ['customer_name'],
    },
    {
      shortcut: '/hours',
      title: 'Working Hours',
      category: 'Office',
      content: 'Our service center and office hours are Monday to Saturday, 9:30 AM to 7:00 PM. We remain closed on Sundays and public holidays.',
      variables: [],
    },
    {
      shortcut: '/status',
      title: 'Replacement Status',
      category: 'Replacement',
      content: 'Dear {{customer_name}}, your replacement ticket {{ticket_number}} for {{product_name}} is currently {{replacement_status}}. We will keep you notified.',
      variables: ['customer_name', 'ticket_number', 'product_name', 'replacement_status'],
    },
    {
      shortcut: '/ready',
      title: 'Product Ready for Collection',
      category: 'Replacement',
      content: 'Dear {{customer_name}}, your replacement product ({{product_name}}, Serial: {{new_serial_number}}) is ready for collection at VK MEDIALINE. Please bring your replacement receipt.',
      variables: ['customer_name', 'product_name', 'new_serial_number'],
    },
    {
      shortcut: '/warranty',
      title: 'Warranty Information',
      category: 'Warranty',
      content: 'At VK MEDIALINE, standard replacement warranty is 90 days from the date of handover, covering manufacturing defects. Original invoice & receipt required.',
      variables: [],
    },
    {
      shortcut: '/bank',
      title: 'Bank & UPI Details',
      category: 'Billing',
      content: 'VK MEDIALINE Bank Details:\nBank: HDFC Bank\nA/C: 50200012345678\nIFSC: HDFC0001234\nUPI: vkmedialine@hdfcbank',
      variables: [],
    },
    {
      shortcut: '/thanks',
      title: 'Thank You Message',
      category: 'General',
      content: 'Thank you for choosing VK MEDIALINE! If you have any further questions, please do not hesitate to contact us.',
      variables: [],
    },
    {
      shortcut: '/holiday',
      title: 'Holiday Notice',
      category: 'Office',
      content: 'Dear customer, please note that VK MEDIALINE will remain closed on upcoming holidays. Regular replacement services will resume on the next business day.',
      variables: [],
    },
  ];

  for (const qr of quickRepliesToSeed) {
    await prisma.whatsAppQuickReply.upsert({
      where: { shortcut: qr.shortcut },
      update: { title: qr.title, category: qr.category, content: qr.content, variables: qr.variables },
      create: { ...qr, isActive: true },
    });
  }

  // 3e. Seed Meta-Approved Portal Templates
  const portalTemplatesToSeed = [
    {
      code: 'product_received',
      name: 'Product Received',
      category: 'UTILITY' as const,
      language: 'en_US',
      headerType: 'TEXT',
      headerContent: 'VK MEDIALINE - Product Received',
      body: 'Dear {{customer_name}},\n\nYour product has been received successfully at VK MEDIALINE.\n\nReplacement Ticket: {{ticket_number}}\nProduct: {{product_name}}\nSerial Number: {{serial_number}}\n\nWe will keep you updated about the replacement process.\n\nThank you.',
      footer: 'VK MEDIALINE Support',
      triggerStatus: 'RECEIVED' as const,
      status: 'APPROVED' as const,
      isSystem: true,
    },
    {
      code: 'replacement_under_process',
      name: 'Replacement Under Process',
      category: 'UTILITY' as const,
      language: 'en_US',
      headerType: 'TEXT',
      headerContent: 'VK MEDIALINE - Status Update',
      body: 'Dear {{customer_name}},\n\nYour replacement request is currently being processed.\n\nTicket Number: {{ticket_number}}\nProduct: {{product_name}}\nStatus: {{replacement_status}}\n\nThank you for choosing VK MEDIALINE.',
      footer: 'VK MEDIALINE Support',
      triggerStatus: 'UNDER_PROCESS' as const,
      status: 'APPROVED' as const,
      isSystem: true,
    },
    {
      code: 'product_ready_for_collection',
      name: 'Product Ready for Collection',
      category: 'UTILITY' as const,
      language: 'en_US',
      headerType: 'TEXT',
      headerContent: 'VK MEDIALINE - Ready for Collection',
      body: 'Dear {{customer_name}},\n\nYour replacement product is ready for collection.\n\nTicket Number: {{ticket_number}}\nProduct: {{product_name}}\nNew Serial Number: {{new_serial_number}}\n\nPlease bring your replacement receipt when visiting our office.\n\nThank you.',
      footer: 'VK MEDIALINE Support',
      triggerStatus: 'READY_FOR_COLLECTION' as const,
      status: 'APPROVED' as const,
      isSystem: true,
    },
    {
      code: 'replacement_completed',
      name: 'Replacement Completed',
      category: 'UTILITY' as const,
      language: 'en_US',
      headerType: 'TEXT',
      headerContent: 'VK MEDIALINE - Completed',
      body: 'Dear {{customer_name}},\n\nYour product replacement has been completed successfully.\n\nTicket Number: {{ticket_number}}\nProduct: {{product_name}}\nNew Serial Number: {{new_serial_number}}\n\nThank you for trusting VK MEDIALINE!',
      footer: 'VK MEDIALINE Support',
      triggerStatus: 'COMPLETED' as const,
      status: 'APPROVED' as const,
      isSystem: true,
    },
    {
      code: 'payment_receipt_notification',
      name: 'Payment Receipt',
      category: 'UTILITY' as const,
      language: 'en_US',
      headerType: 'DOCUMENT',
      body: 'Dear {{customer_name}},\n\nThank you for your payment of {{amount}} for Ticket No: {{ticket_number}}.\n\nYour official receipt is attached herewith.\n\nVK MEDIALINE Accounts',
      footer: 'VK MEDIALINE Support',
      status: 'APPROVED' as const,
      isSystem: true,
    },
    {
      code: 'warranty_information_notice',
      name: 'Warranty Information',
      category: 'UTILITY' as const,
      language: 'en_US',
      headerType: 'TEXT',
      body: 'Dear {{customer_name}},\n\nHere is your warranty information for replacement unit {{product_name}} (Serial: {{new_serial_number}}).\n\nWarranty valid until: {{warranty_expiry}}.\n\nThank you, VK MEDIALINE.',
      footer: 'VK MEDIALINE Support',
      status: 'APPROVED' as const,
      isSystem: true,
    },
  ];

  for (const pt of portalTemplatesToSeed) {
    await prisma.whatsAppTemplate.upsert({
      where: { code: pt.code },
      update: {
        name: pt.name,
        body: pt.body,
        footer: pt.footer,
        triggerStatus: pt.triggerStatus,
        status: pt.status,
      },
      create: {
        ...pt,
        accountId: defaultAccount.id,
      },
    });
  }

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

  // 8. Seed Replacements & WhatsApp Portal Data (idempotent)
  const existingReplacements = await prisma.replacement.count();
  if (existingReplacements === 0) {
    const allCustomers = await prisma.customer.findMany({ take: 6 });
    const admin = await prisma.user.findFirst({ where: { role: { name: 'ADMIN' } } });
    const reception = await prisma.user.findFirst({ where: { role: { name: 'RECEPTIONIST' } } });
    const tech1 = await prisma.user.findFirst({ where: { username: 'amit_tech' } });
    const waAccount = await prisma.whatsAppAccount.findFirst({ where: { id: 1 } });
    const repLabel = await prisma.whatsAppLabel.findUnique({ where: { name: 'Replacement' } });
    const urgentLabel = await prisma.whatsAppLabel.findUnique({ where: { name: 'Urgent' } });
    const newCustLabel = await prisma.whatsAppLabel.findUnique({ where: { name: 'New Customer' } });

    if (allCustomers.length >= 4 && admin && reception && waAccount) {
      const year = dayjs().year();

      // Replacement 1: Ready for collection
      const rep1 = await prisma.replacement.create({
        data: {
          ticketNumber: `REP-${year}-00001`,
          customerId: allCustomers[0].id,
          assignedUserId: tech1?.id || admin.id,
          createdById: reception.id,
          status: 'READY_FOR_COLLECTION',
          priority: 'HIGH',
          productName: 'Dell Latitude 7430 Motherboard Assembly',
          brand: 'Dell',
          model: 'Latitude 7430',
          oldSerialNo: 'DL-MB-88129A',
          newSerialNo: 'DL-MB-99314B',
          reportedIssue: 'Intermittent power-on failures and BSOD error code WHEA_UNCORRECTABLE_ERROR',
          diagnosisRemarks: 'PCH power rail capacitor breakdown confirmed on schematics',
          replacementReason: 'OEM authorized component swap approved by Dell warranty desk',
          warrantyStatus: 'IN_WARRANTY',
          purchaseInvoiceNo: 'INV-VKM-2025-8819',
          purchaseDate: dayjs().subtract(6, 'month').toDate(),
          receivedDate: dayjs().subtract(4, 'day').toDate(),
          expectedDate: dayjs().add(1, 'day').toDate(),
          customerNotes: 'Customer needs unit urgently for architecture blueprint presentation.',
          internalNotes: 'Replacement board tested with 4-hour AIDA64 stress test pass.',
          isSampleData: true,
          items: {
            create: [
              {
                itemDescription: 'Dell Latitude 7430 System Board i7-1265U',
                oldSerialNo: 'DL-MB-88129A',
                newSerialNo: 'DL-MB-99314B',
                quantity: 1,
                status: 'READY_FOR_COLLECTION',
                notes: 'Tested with original RAM and SSD',
              },
            ],
          },
        },
      });

      // Replacement 2: Under Process
      const rep2 = await prisma.replacement.create({
        data: {
          ticketNumber: `REP-${year}-00002`,
          customerId: allCustomers[1].id,
          assignedUserId: tech1?.id || admin.id,
          createdById: reception.id,
          status: 'UNDER_PROCESS',
          priority: 'NORMAL',
          productName: 'Apple MacBook Pro 14 M2 Liquid Retina Display',
          brand: 'Apple',
          model: 'MacBook Pro 14 M2',
          oldSerialNo: 'APL-DSP-7712',
          newSerialNo: 'APL-DSP-8841-PENDING',
          reportedIssue: 'Vertical cyan lines across screen and backlight failure at 60 degree hinge angle',
          diagnosisRemarks: 'Flexgate ribbon cable fracture inside hinge clutch barrel',
          replacementReason: 'Complete upper lid display clamshell replacement required',
          warrantyStatus: 'IN_WARRANTY',
          purchaseInvoiceNo: 'APL-IN-2025-9921',
          purchaseDate: dayjs().subtract(8, 'month').toDate(),
          receivedDate: dayjs().subtract(2, 'day').toDate(),
          expectedDate: dayjs().add(2, 'day').toDate(),
          customerNotes: 'Prefers WhatsApp updates. Please handle with care.',
          internalNotes: 'Replacement display unit arriving from supplier warehouse tomorrow morning.',
          isSampleData: true,
          items: {
            create: [
              {
                itemDescription: '14.2-inch Liquid Retina XDR Screen Assembly (Space Gray)',
                oldSerialNo: 'APL-DSP-7712',
                quantity: 1,
                status: 'WAITING_FOR_PARTS',
                notes: 'Color calibration required after installation',
              },
            ],
          },
        },
      });

      // Replacement 3: Completed
      const rep3 = await prisma.replacement.create({
        data: {
          ticketNumber: `REP-${year}-00003`,
          customerId: allCustomers[2].id,
          assignedUserId: admin.id,
          createdById: reception.id,
          status: 'COMPLETED',
          priority: 'URGENT',
          productName: 'HPE Smart Array RAID Controller P408i-a',
          brand: 'HPE',
          model: 'ProLiant Gen10',
          oldSerialNo: 'HPE-RAID-3310',
          newSerialNo: 'HPE-RAID-4421',
          reportedIssue: 'Supercapacitor battery failure led to write cache disable and RAID volume degraded',
          diagnosisRemarks: 'Smart Storage Battery dead; flash-backed cache module replaced under warranty',
          replacementReason: 'Controller swap with 96W Megacell battery unit',
          warrantyStatus: 'IN_WARRANTY',
          receivedDate: dayjs().subtract(7, 'day').toDate(),
          completedDate: dayjs().subtract(1, 'day').toDate(),
          deliveredDate: dayjs().subtract(1, 'day').toDate(),
          customerNotes: 'Production server offline; enterprise 24-hr turn-around SLA',
          internalNotes: 'Customer confirmed database integrity verified after cache rebuild.',
          isSampleData: true,
          items: {
            create: [
              {
                itemDescription: 'HPE 12G SAS PCIe RAID Controller Card + 96W Battery',
                oldSerialNo: 'HPE-RAID-3310',
                newSerialNo: 'HPE-RAID-4421',
                quantity: 1,
                status: 'COMPLETED',
                notes: 'Rebuilt successfully on RAID 5',
              },
            ],
          },
        },
      });

      // Replacement 4: Received
      const rep4 = await prisma.replacement.create({
        data: {
          ticketNumber: `REP-${year}-00004`,
          customerId: allCustomers[3].id,
          assignedUserId: tech1?.id || admin.id,
          createdById: reception.id,
          status: 'RECEIVED',
          priority: 'NORMAL',
          productName: 'Lenovo ThinkCentre 65W USB-C GaN Adapter',
          brand: 'Lenovo',
          model: 'ThinkCentre Tiny',
          oldSerialNo: 'LN-ADP-2201',
          reportedIssue: 'No DC voltage output, yellow LED flickering',
          diagnosisRemarks: 'Internal short circuit on primary transformer',
          replacementReason: 'Sealed power unit - direct replacement under warranty',
          warrantyStatus: 'IN_WARRANTY',
          receivedDate: dayjs().toDate(),
          expectedDate: dayjs().add(2, 'day').toDate(),
          customerNotes: 'Clinic desktop is currently powered down without adapter.',
          internalNotes: 'Requested stock unit from VK Medialine inventory.',
          isSampleData: true,
          items: {
            create: [
              {
                itemDescription: 'Lenovo 65W Standard Type-C AC Adapter',
                oldSerialNo: 'LN-ADP-2201',
                quantity: 1,
                status: 'RECEIVED',
                notes: 'Checked serial matching on warranty portal',
              },
            ],
          },
        },
      });

      // WhatsApp Contacts
      const contact1 = await prisma.whatsAppContact.upsert({
        where: { phone: '919845098450' },
        update: {},
        create: {
          phone: '919845098450',
          name: allCustomers[0].name,
          customerId: allCustomers[0].id,
          notes: 'Corporate client - Architect Arjun Mehta',
        },
      });

      const contact2 = await prisma.whatsAppContact.upsert({
        where: { phone: '919900112233' },
        update: {},
        create: {
          phone: '919900112233',
          name: allCustomers[1].name,
          customerId: allCustomers[1].id,
          notes: 'Neha Kapoor - PixelCraft Studio',
        },
      });

      const contact3 = await prisma.whatsAppContact.upsert({
        where: { phone: '919820198201' },
        update: {},
        create: {
          phone: '919820198201',
          name: allCustomers[2].name,
          customerId: allCustomers[2].id,
          notes: 'Suresh Iyer - Logistics',
        },
      });

      const contact4 = await prisma.whatsAppContact.upsert({
        where: { phone: '919741234567' },
        update: {},
        create: {
          phone: '919741234567',
          name: allCustomers[3].name,
          customerId: allCustomers[3].id,
          notes: 'Kavitha Rao - Diagnostic Clinic',
        },
      });

      // Conversation 1: Arjun Mehta (Ready for collection, open window)
      const conv1 = await prisma.whatsAppConversation.create({
        data: {
          accountId: waAccount.id,
          contactId: contact1.id,
          customerId: allCustomers[0].id,
          replacementId: rep1.id,
          assignedStaffId: reception.id,
          status: 'OPEN',
          isPinned: true,
          unreadCount: 0,
          lastMessageAt: dayjs().subtract(15, 'minute').toDate(),
          lastMessagePreview: 'Thank you! I will visit your office around 4 PM today.',
          lastMessageDirection: 'INBOUND',
          lastCustomerMessageAt: dayjs().subtract(15, 'minute').toDate(),
          serviceWindowExpiresAt: dayjs().subtract(15, 'minute').add(24, 'hour').toDate(),
        },
      });

      if (repLabel) {
        await prisma.whatsAppConversationLabel.create({
          data: { conversationId: conv1.id, labelId: repLabel.id, assignedById: reception.id },
        });
      }
      if (urgentLabel) {
        await prisma.whatsAppConversationLabel.create({
          data: { conversationId: conv1.id, labelId: urgentLabel.id, assignedById: reception.id },
        });
      }

      // Add messages to Conv 1
      await prisma.whatsAppMessage.create({
        data: {
          conversationId: conv1.id,
          customerId: allCustomers[0].id,
          replacementId: rep1.id,
          senderId: reception.id,
          direction: 'OUTBOUND',
          messageType: 'TEMPLATE',
          templateCode: 'product_received',
          body: `Dear Arjun Mehta,\n\nYour product has been received successfully at VK MEDIALINE.\n\nReplacement Ticket: REP-${year}-00001\nProduct: Dell Latitude 7430 Motherboard Assembly\nSerial Number: DL-MB-88129A\n\nWe will keep you updated about the replacement process.\n\nThank you.`,
          status: 'READ',
          metaMessageId: `wamid.HBgLMTEyMjMzNDQ1NQ==_01`,
          sentAt: dayjs().subtract(3, 'day').toDate(),
          deliveredAt: dayjs().subtract(3, 'day').add(2, 'minute').toDate(),
          readAt: dayjs().subtract(3, 'day').add(5, 'minute').toDate(),
        },
      });

      await prisma.whatsAppMessage.create({
        data: {
          conversationId: conv1.id,
          customerId: allCustomers[0].id,
          replacementId: rep1.id,
          senderId: reception.id,
          direction: 'OUTBOUND',
          messageType: 'TEMPLATE',
          templateCode: 'product_ready_for_collection',
          body: `Dear Arjun Mehta,\n\nYour replacement product is ready for collection.\n\nTicket Number: REP-${year}-00001\nProduct: Dell Latitude 7430 Motherboard Assembly\nNew Serial Number: DL-MB-99314B\n\nPlease bring your replacement receipt when visiting our office.\n\nThank you.`,
          status: 'READ',
          metaMessageId: `wamid.HBgLMTEyMjMzNDQ1NQ==_02`,
          sentAt: dayjs().subtract(2, 'hour').toDate(),
          deliveredAt: dayjs().subtract(2, 'hour').add(1, 'minute').toDate(),
          readAt: dayjs().subtract(1, 'hour').toDate(),
        },
      });

      await prisma.whatsAppMessage.create({
        data: {
          conversationId: conv1.id,
          customerId: allCustomers[0].id,
          replacementId: rep1.id,
          direction: 'INBOUND',
          messageType: 'TEXT',
          body: 'Thank you! I will visit your office around 4 PM today.',
          status: 'DELIVERED',
          metaMessageId: `wamid.HBgLMTEyMjMzNDQ1NQ==_03`,
          createdAt: dayjs().subtract(15, 'minute').toDate(),
        },
      });

      // Internal note on Conv 1
      await prisma.whatsAppInternalNote.create({
        data: {
          conversationId: conv1.id,
          authorId: reception.id,
          note: 'Replacement motherboard unit is packed and kept at front desk shelf A-1 ready with receipt.',
          isPinned: true,
        },
      });

      // Conversation 2: Neha Kapoor (Under process, unread incoming)
      const conv2 = await prisma.whatsAppConversation.create({
        data: {
          accountId: waAccount.id,
          contactId: contact2.id,
          customerId: allCustomers[1].id,
          replacementId: rep2.id,
          assignedStaffId: admin.id,
          status: 'OPEN',
          isPinned: false,
          unreadCount: 1,
          lastMessageAt: dayjs().subtract(45, 'minute').toDate(),
          lastMessagePreview: 'Hi, any update on the MacBook display panel delivery?',
          lastMessageDirection: 'INBOUND',
          lastCustomerMessageAt: dayjs().subtract(45, 'minute').toDate(),
          serviceWindowExpiresAt: dayjs().subtract(45, 'minute').add(24, 'hour').toDate(),
        },
      });

      if (repLabel) {
        await prisma.whatsAppConversationLabel.create({
          data: { conversationId: conv2.id, labelId: repLabel.id, assignedById: admin.id },
        });
      }

      await prisma.whatsAppMessage.create({
        data: {
          conversationId: conv2.id,
          customerId: allCustomers[1].id,
          replacementId: rep2.id,
          senderId: admin.id,
          direction: 'OUTBOUND',
          messageType: 'TEMPLATE',
          templateCode: 'replacement_under_process',
          body: `Dear Neha Kapoor,\n\nYour replacement request is currently being processed.\n\nTicket Number: REP-${year}-00002\nProduct: Apple MacBook Pro 14 M2 Liquid Retina Display\nStatus: UNDER_PROCESS\n\nThank you for choosing VK MEDIALINE.`,
          status: 'READ',
          metaMessageId: `wamid.HBgLMTEyMjMzNDQ1NQ==_11`,
          sentAt: dayjs().subtract(1, 'day').toDate(),
          deliveredAt: dayjs().subtract(1, 'day').add(1, 'minute').toDate(),
          readAt: dayjs().subtract(1, 'day').add(10, 'minute').toDate(),
        },
      });

      await prisma.whatsAppMessage.create({
        data: {
          conversationId: conv2.id,
          customerId: allCustomers[1].id,
          replacementId: rep2.id,
          direction: 'INBOUND',
          messageType: 'TEXT',
          body: 'Hi, any update on the MacBook display panel delivery?',
          status: 'DELIVERED',
          metaMessageId: `wamid.HBgLMTEyMjMzNDQ1NQ==_12`,
          createdAt: dayjs().subtract(45, 'minute').toDate(),
        },
      });

      // Conversation 3: Suresh Iyer (Completed, window expired >24h)
      const conv3 = await prisma.whatsAppConversation.create({
        data: {
          accountId: waAccount.id,
          contactId: contact3.id,
          customerId: allCustomers[2].id,
          replacementId: rep3.id,
          assignedStaffId: admin.id,
          status: 'RESOLVED',
          isPinned: false,
          unreadCount: 0,
          lastMessageAt: dayjs().subtract(30, 'hour').toDate(),
          lastMessagePreview: 'Thank you for trusting VK MEDIALINE!',
          lastMessageDirection: 'OUTBOUND',
          lastCustomerMessageAt: dayjs().subtract(36, 'hour').toDate(), // Expired >24h
          serviceWindowExpiresAt: dayjs().subtract(12, 'hour').toDate(),
        },
      });

      await prisma.whatsAppMessage.create({
        data: {
          conversationId: conv3.id,
          customerId: allCustomers[2].id,
          replacementId: rep3.id,
          senderId: admin.id,
          direction: 'OUTBOUND',
          messageType: 'TEMPLATE',
          templateCode: 'replacement_completed',
          body: `Dear Suresh Iyer,\n\nYour product replacement has been completed successfully.\n\nTicket Number: REP-${year}-00003\nProduct: HPE Smart Array RAID Controller P408i-a\nNew Serial Number: HPE-RAID-4421\n\nThank you for trusting VK MEDIALINE!`,
          status: 'READ',
          metaMessageId: `wamid.HBgLMTEyMjMzNDQ1NQ==_21`,
          sentAt: dayjs().subtract(30, 'hour').toDate(),
          deliveredAt: dayjs().subtract(30, 'hour').add(1, 'minute').toDate(),
          readAt: dayjs().subtract(29, 'hour').toDate(),
        },
      });

      // Conversation 4: Kavitha Rao (Unassigned, new replacement intake)
      const conv4 = await prisma.whatsAppConversation.create({
        data: {
          accountId: waAccount.id,
          contactId: contact4.id,
          customerId: allCustomers[3].id,
          replacementId: rep4.id,
          assignedStaffId: null, // UNASSIGNED!
          status: 'OPEN',
          isPinned: false,
          unreadCount: 1,
          lastMessageAt: dayjs().subtract(10, 'minute').toDate(),
          lastMessagePreview: 'Good morning, I dropped off the ThinkCentre adapter at reception. Please confirm receipt.',
          lastMessageDirection: 'INBOUND',
          lastCustomerMessageAt: dayjs().subtract(10, 'minute').toDate(),
          serviceWindowExpiresAt: dayjs().subtract(10, 'minute').add(24, 'hour').toDate(),
        },
      });

      if (newCustLabel) {
        await prisma.whatsAppConversationLabel.create({
          data: { conversationId: conv4.id, labelId: newCustLabel.id, assignedById: admin.id },
        });
      }

      await prisma.whatsAppMessage.create({
        data: {
          conversationId: conv4.id,
          customerId: allCustomers[3].id,
          replacementId: rep4.id,
          direction: 'INBOUND',
          messageType: 'TEXT',
          body: 'Good morning, I dropped off the ThinkCentre adapter at reception. Please confirm receipt.',
          status: 'DELIVERED',
          metaMessageId: `wamid.HBgLMTEyMjMzNDQ1NQ==_31`,
          createdAt: dayjs().subtract(10, 'minute').toDate(),
        },
      });

      console.log('Seeded sample Replacements, WhatsApp Contacts, Conversations, and Messages.');
    }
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
