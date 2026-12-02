import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { authenticate, requirePermission } from '../middleware/auth';
import { uploadMiddleware } from '../middleware/upload';

import * as authCtrl from '../controllers/auth.controller';
import * as dashboardCtrl from '../controllers/dashboard.controller';
import * as customerCtrl from '../controllers/customer.controller';
import * as deviceCtrl from '../controllers/device.controller';
import * as jobCtrl from '../controllers/job.controller';
import * as paymentCtrl from '../controllers/payment.controller';
import * as inventoryCtrl from '../controllers/inventory.controller';
import * as technicianCtrl from '../controllers/technician.controller';
import * as whatsappCtrl from '../controllers/whatsapp.controller';
import * as waPortalCtrl from '../controllers/whatsapp-portal.controller';
import * as replacementCtrl from '../controllers/replacement.controller';
import * as reportCtrl from '../controllers/report.controller';
import * as publicCtrl from '../controllers/public.controller';
import * as settingsCtrl from '../controllers/settings.controller';
import * as setupCtrl from '../controllers/setup.controller';
import { requireSetupCompleted, requireSetupIncomplete } from '../middleware/setupGuard';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 30 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'development',
  message: { success: false, message: 'Too many authentication attempts. Try again shortly.' },
});

const publicTrackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'production' ? 40 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'development',
  message: { success: false, message: 'Too many tracking lookups. Please wait a few minutes.' },
});

// Health
router.get('/health', (_req, res) => {
  res.json({ success: true, status: 'ok', timestamp: new Date().toISOString() });
});

// First-Time Installation & Setup Wizard (locked automatically once completed)
router.get('/setup/status', setupCtrl.getSetupStatus);
router.post('/setup/check-database', requireSetupIncomplete, setupCtrl.checkDatabaseConnection);
router.post('/setup/initialize-database', requireSetupIncomplete, setupCtrl.initializeDatabase);
router.post('/setup/create-admin', requireSetupIncomplete, setupCtrl.createAdminAccount);
router.post('/setup/settings', requireSetupIncomplete, setupCtrl.saveInitialConfig);
router.post('/setup/sample-data', requireSetupIncomplete, setupCtrl.handleSampleData);
router.get('/setup/verify', requireSetupIncomplete, setupCtrl.verifyInstallation);
router.post('/setup/complete', requireSetupIncomplete, setupCtrl.finishInstallation);

// Block all main application routes until first-time setup is completed
router.use(requireSetupCompleted);

// Public Customer Portal
router.get('/public/company-info', publicCtrl.getPublicCompanyInfo);
router.post('/public/track-job', publicTrackLimiter, publicCtrl.trackJobPublic);

// Meta WhatsApp Webhook (official verification + event receiver)
router.get('/whatsapp/webhook', waPortalCtrl.verifyWebhook);
router.post('/whatsapp/webhook', waPortalCtrl.receiveWebhook);

// Authentication
router.post('/auth/login', authLimiter, authCtrl.login);
router.get('/auth/login', (_req, res) => {
  res.status(405).json({ success: false, message: 'Method Not Allowed. Use POST /api/auth/login to sign in.' });
});
router.post('/auth/refresh', authCtrl.refresh);
router.get('/auth/me', authenticate, authCtrl.me);
router.post('/auth/change-password', authenticate, authCtrl.changePassword);

// Dashboard
router.get('/dashboard', authenticate, requirePermission('dashboard.view'), dashboardCtrl.getDashboardData);

// Customers
router.get('/customers', authenticate, requirePermission('customers.read'), customerCtrl.listCustomers);
router.get('/customers/:id', authenticate, requirePermission('customers.read'), customerCtrl.getCustomerById);
router.post('/customers', authenticate, requirePermission('customers.write'), customerCtrl.createCustomer);
router.put('/customers/:id', authenticate, requirePermission('customers.write'), customerCtrl.updateCustomer);
router.delete('/customers/:id', authenticate, requirePermission('customers.delete'), customerCtrl.deleteCustomer);

// Devices
router.get('/devices/categories', authenticate, deviceCtrl.listDeviceCategories);
router.post('/devices/categories', authenticate, requirePermission('devices.write'), deviceCtrl.createDeviceCategory);
router.get('/devices', authenticate, requirePermission('devices.read'), deviceCtrl.listDevices);
router.get('/devices/:id', authenticate, requirePermission('devices.read'), deviceCtrl.getDeviceById);
router.post('/devices', authenticate, requirePermission('devices.write'), deviceCtrl.createDevice);
router.put('/devices/:id', authenticate, requirePermission('devices.write'), deviceCtrl.updateDevice);
router.delete('/devices/:id', authenticate, requirePermission('devices.delete'), deviceCtrl.deleteDevice);

// Service Job Cards
router.get('/jobs', authenticate, requirePermission('jobs.read'), jobCtrl.listJobs);
router.get('/jobs/:id', authenticate, requirePermission('jobs.read'), jobCtrl.getJobById);
router.post('/jobs', authenticate, requirePermission('jobs.write'), jobCtrl.createJob);
router.put('/jobs/:id', authenticate, requirePermission('jobs.write'), jobCtrl.updateJob);
router.delete('/jobs/:id', authenticate, requirePermission('jobs.delete'), jobCtrl.deleteJob);
router.patch('/jobs/:id/status', authenticate, requirePermission('jobs.update_status'), jobCtrl.updateJobStatus);
router.get('/jobs/:id/password', authenticate, requirePermission('jobs.view_password'), jobCtrl.revealDevicePassword);
router.post('/jobs/:id/diagnosis', authenticate, requirePermission('jobs.update_status'), jobCtrl.addDiagnosis);
router.delete('/jobs/:id/diagnosis/:diagnosisId', authenticate, requirePermission('jobs.update_status'), jobCtrl.deleteDiagnosis);
router.post('/jobs/:id/parts', authenticate, requirePermission('jobs.update_status'), jobCtrl.addJobPart);
router.delete('/jobs/:id/parts/:partId', authenticate, requirePermission('jobs.update_status'), jobCtrl.removeJobPart);
router.post(
  '/jobs/:id/attachments',
  authenticate,
  requirePermission('jobs.update_status'),
  uploadMiddleware.single('file'),
  jobCtrl.uploadJobAttachment
);
router.delete(
  '/jobs/:id/attachments/:attachmentId',
  authenticate,
  requirePermission('jobs.update_status'),
  jobCtrl.deleteJobAttachment
);

// Payments & Receipts
router.get('/payments', authenticate, requirePermission('payments.read'), paymentCtrl.listPayments);
router.post('/payments', authenticate, requirePermission('payments.write'), paymentCtrl.createPayment);
router.post('/payments/refund', authenticate, requirePermission('payments.refund'), paymentCtrl.createRefund);
router.get('/receipts/:id', authenticate, requirePermission('payments.read'), paymentCtrl.getReceiptById);

// Inventory & Spare Parts
router.get('/inventory', authenticate, requirePermission('inventory.read'), inventoryCtrl.listInventory);
router.get('/inventory/transactions', authenticate, requirePermission('inventory.read'), inventoryCtrl.getInventoryTransactions);
router.post('/inventory', authenticate, requirePermission('inventory.write'), inventoryCtrl.createInventoryItem);
router.put('/inventory/:id', authenticate, requirePermission('inventory.write'), inventoryCtrl.updateInventoryItem);
router.post('/inventory/:id/adjust', authenticate, requirePermission('inventory.write'), inventoryCtrl.adjustInventoryStock);
router.delete('/inventory/:id', authenticate, requirePermission('inventory.write'), inventoryCtrl.deleteInventoryItem);

// Technicians
router.get('/technicians', authenticate, requirePermission('technicians.read'), technicianCtrl.listTechnicians);
router.get('/technicians/:id', authenticate, requirePermission('technicians.read'), technicianCtrl.getTechnicianById);
router.post('/technicians', authenticate, requirePermission('technicians.manage'), technicianCtrl.createTechnician);
router.put('/technicians/:id', authenticate, requirePermission('technicians.manage'), technicianCtrl.updateTechnician);
router.delete('/technicians/:id', authenticate, requirePermission('technicians.manage'), technicianCtrl.deleteTechnician);

// WhatsApp
// WhatsApp Legacy Quick Routes
router.get('/whatsapp/status', authenticate, whatsappCtrl.getStatus);
router.get('/whatsapp/session', authenticate, waPortalCtrl.getSessionStatus);
router.post('/whatsapp/session/start', authenticate, waPortalCtrl.startQrSession);
router.post('/whatsapp/session/link', authenticate, waPortalCtrl.confirmLinkSession);
router.post('/whatsapp/session/disconnect', authenticate, waPortalCtrl.disconnectSession);
router.post('/whatsapp/session/test-message', authenticate, waPortalCtrl.sendTestWebMessage);
router.get('/whatsapp/templates', authenticate, whatsappCtrl.listTemplates);
router.post('/whatsapp/templates', authenticate, requirePermission('whatsapp.send'), whatsappCtrl.upsertTemplate);
router.put('/whatsapp/templates/:id', authenticate, requirePermission('whatsapp.send'), whatsappCtrl.upsertTemplate);
router.delete('/whatsapp/templates/:id', authenticate, requirePermission('whatsapp.send'), whatsappCtrl.deleteTemplate);
router.get('/whatsapp/messages', authenticate, whatsappCtrl.listMessages);
router.post('/whatsapp/send', authenticate, requirePermission('whatsapp.send'), whatsappCtrl.sendManualMessage);
router.post('/whatsapp/job-action', authenticate, requirePermission('whatsapp.send'), whatsappCtrl.sendJobQuickAction);

// WhatsApp Portal Module (WhatsApp Web Style Communication Portal)
router.get('/whatsapp-portal/conversations', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.listConversations);
router.post('/whatsapp-portal/conversations', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.createConversation);
router.get('/whatsapp-portal/conversations/:id', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.getConversation);
router.post('/whatsapp-portal/conversations/:id/messages', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.sendMessage);
router.patch('/whatsapp-portal/conversations/:id/read', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.markAsRead);
router.patch('/whatsapp-portal/conversations/:id/assign', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.assignStaff);
router.patch('/whatsapp-portal/conversations/:id/meta', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.updateConversationMeta);
router.post('/whatsapp-portal/conversations/:id/link-replacement', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.linkReplacement);
router.post('/whatsapp-portal/conversations/:id/notes', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.addInternalNote);
router.delete('/whatsapp-portal/conversations/:id/notes/:noteId', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.deleteInternalNote);
router.post('/whatsapp-portal/conversations/:id/labels', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.addConversationLabel);
router.delete('/whatsapp-portal/conversations/:id/labels/:labelId', authenticate, requirePermission('whatsapp.portal'), waPortalCtrl.removeConversationLabel);

// WhatsApp Portal Templates & Quick Replies
router.get('/whatsapp-portal/templates', authenticate, waPortalCtrl.listTemplates);
router.post('/whatsapp-portal/templates', authenticate, requirePermission('whatsapp.templates'), waPortalCtrl.upsertTemplate);
router.put('/whatsapp-portal/templates/:id', authenticate, requirePermission('whatsapp.templates'), waPortalCtrl.upsertTemplate);
router.delete('/whatsapp-portal/templates/:id', authenticate, requirePermission('whatsapp.templates'), waPortalCtrl.deleteTemplate);
router.get('/whatsapp-portal/quick-replies', authenticate, waPortalCtrl.listQuickReplies);
router.post('/whatsapp-portal/quick-replies', authenticate, waPortalCtrl.upsertQuickReply);
router.put('/whatsapp-portal/quick-replies/:id', authenticate, waPortalCtrl.upsertQuickReply);
router.delete('/whatsapp-portal/quick-replies/:id', authenticate, waPortalCtrl.deleteQuickReply);
router.get('/whatsapp-portal/labels', authenticate, waPortalCtrl.listLabels);

// WhatsApp Contacts
router.get('/whatsapp-portal/contacts', authenticate, waPortalCtrl.listContacts);
router.post('/whatsapp-portal/contacts', authenticate, waPortalCtrl.createContact);
router.post('/whatsapp-portal/contacts/:id/convert-to-customer', authenticate, waPortalCtrl.convertContactToCustomer);

// WhatsApp Media Upload
router.post(
  '/whatsapp-portal/upload',
  authenticate,
  requirePermission('whatsapp.portal'),
  uploadMiddleware.single('file'),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }
    const fileUrl = `/uploads/${req.file.filename}`;
    return res.json({
      success: true,
      data: {
        fileUrl,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        fileSize: req.file.size,
      },
    });
  }
);

// WhatsApp Portal Reports & Analytics
router.get('/whatsapp-portal/reports', authenticate, requirePermission('reports.view'), waPortalCtrl.getReports);

// WhatsApp Portal Settings & Test Connection
router.get('/whatsapp-portal/settings', authenticate, requirePermission('settings.manage'), waPortalCtrl.getSettings);
router.put('/whatsapp-portal/settings', authenticate, requirePermission('settings.manage'), waPortalCtrl.updateSettings);
router.post('/whatsapp-portal/settings/test-connection', authenticate, requirePermission('settings.manage'), waPortalCtrl.testConnection);
router.get('/whatsapp-portal/settings/webhook-logs', authenticate, requirePermission('settings.manage'), waPortalCtrl.getWebhookLogs);

// WhatsApp Web QR Code Session Management
router.get('/whatsapp-portal/session', authenticate, waPortalCtrl.getSessionStatus);
router.post('/whatsapp-portal/session/start', authenticate, waPortalCtrl.startQrSession);
router.post('/whatsapp-portal/session/link', authenticate, waPortalCtrl.confirmLinkSession);
router.post('/whatsapp-portal/session/disconnect', authenticate, waPortalCtrl.disconnectSession);
router.post('/whatsapp-portal/session/test-message', authenticate, waPortalCtrl.sendTestWebMessage);

// Replacement Management Module
router.get('/replacements', authenticate, requirePermission('replacements.read'), replacementCtrl.listReplacements);
router.get('/replacements/:id', authenticate, requirePermission('replacements.read'), replacementCtrl.getReplacementById);
router.post('/replacements', authenticate, requirePermission('replacements.write'), replacementCtrl.createReplacement);
router.put('/replacements/:id', authenticate, requirePermission('replacements.write'), replacementCtrl.updateReplacement);
router.delete('/replacements/:id', authenticate, requirePermission('replacements.write'), replacementCtrl.deleteReplacement);

// Reports
router.get('/reports/:type', authenticate, requirePermission('reports.view'), reportCtrl.generateReport);

// Settings, Users, Roles, Audit, Backup
router.get('/settings', authenticate, settingsCtrl.getSettings);
router.put('/settings', authenticate, requirePermission('settings.manage'), settingsCtrl.updateSettings);
router.post(
  '/settings/logo',
  authenticate,
  requirePermission('settings.manage'),
  uploadMiddleware.single('logo'),
  settingsCtrl.uploadCompanyLogo
);
router.get('/users', authenticate, requirePermission('users.manage'), settingsCtrl.listUsers);
router.post('/users', authenticate, requirePermission('users.manage'), settingsCtrl.createUser);
router.put('/users/:id', authenticate, requirePermission('users.manage'), settingsCtrl.updateUser);
router.delete('/users/:id', authenticate, requirePermission('users.manage'), settingsCtrl.deleteUser);
router.get('/roles', authenticate, requirePermission('users.manage'), settingsCtrl.listRolesAndPermissions);
router.put('/roles/:roleId/permissions', authenticate, requirePermission('users.manage'), settingsCtrl.updateRolePermissions);
router.get('/audit-logs', authenticate, requirePermission('audit.view'), settingsCtrl.listAuditLogs);
router.get('/backup/export', authenticate, requirePermission('settings.manage'), settingsCtrl.exportDatabaseBackup);
router.post('/backup/restore', authenticate, requirePermission('settings.manage'), settingsCtrl.restoreDatabaseBackup);
router.post('/settings/clear-sample-data', authenticate, requirePermission('settings.manage'), settingsCtrl.clearSampleData);

export default router;
