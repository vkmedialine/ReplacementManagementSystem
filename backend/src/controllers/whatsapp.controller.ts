import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { JobStatus, WhatsappMessageStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';
import {
  getWhatsappStatus,
  renderTemplateText,
  sendWhatsappMessage,
} from '../services/whatsapp.service';
import { SYSTEM_WHATSAPP_TEMPLATES } from '../constants/systemDefaults';
import { logAudit } from '../utils/audit';

let systemTemplatesEnsured = false;

async function ensureDefaultWhatsappTemplates() {
  if (systemTemplatesEnsured) return;
  for (const tpl of SYSTEM_WHATSAPP_TEMPLATES) {
    await prisma.whatsappTemplate.upsert({
      where: { code: tpl.code },
      update: {},
      create: tpl,
    });
  }
  systemTemplatesEnsured = true;
}

const sendMessageSchema = z.object({
  recipientPhone: z.string().min(7, 'Phone number is required'),
  messageBody: z.string().min(1, 'Message text is required'),
  customerId: z.coerce.number().int().positive().optional().nullable(),
  jobCardId: z.coerce.number().int().positive().optional().nullable(),
  templateCode: z.string().optional().nullable(),
  useApprovedTemplate: z.boolean().optional().default(false),
  preferredMode: z.enum(['CLOUD_API', 'WHATSAPP_WEB', 'WHATSAPP_APP']).optional(),
});

const templateSchema = z.object({
  code: z.string().min(2).max(50),
  name: z.string().min(2).max(100),
  metaTemplateName: z.string().optional().nullable(),
  triggerStatus: z.nativeEnum(JobStatus).optional().nullable(),
  body: z.string().min(5, 'Template body is required'),
  isActive: z.boolean().optional().default(true),
});

export async function getStatus(_req: Request, res: Response, next: NextFunction) {
  try {
    const status = await getWhatsappStatus();
    res.json({ success: true, data: status });
  } catch (err) {
    next(err);
  }
}

export async function listTemplates(_req: Request, res: Response, next: NextFunction) {
  try {
    await ensureDefaultWhatsappTemplates();
    const templates = await prisma.whatsappTemplate.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    res.json({ success: true, data: templates });
  } catch (err) {
    next(err);
  }
}

export async function upsertTemplate(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.params.id ? Number(req.params.id) : null;
    const data = templateSchema.parse(req.body);
    const normalizedCode = data.code.trim().toUpperCase().replace(/\s+/g, '_');

    const tpl = id
      ? await prisma.whatsappTemplate.update({
          where: { id },
          data: {
            name: data.name.trim(),
            metaTemplateName: data.metaTemplateName?.trim() || null,
            triggerStatus: data.triggerStatus ?? null,
            body: data.body,
            isActive: data.isActive,
          },
        })
      : await prisma.whatsappTemplate.create({
          data: {
            code: normalizedCode,
            name: data.name.trim(),
            metaTemplateName: data.metaTemplateName?.trim() || null,
            triggerStatus: data.triggerStatus ?? null,
            body: data.body,
            isActive: data.isActive,
            isSystem: false,
          },
        });

    res.status(id ? 200 : 201).json({ success: true, data: tpl });
  } catch (err) {
    next(err);
  }
}

export async function deleteTemplate(req: Request, res: Response, next: NextFunction) {
  try {
    const id = Number(req.params.id);
    const tpl = await prisma.whatsappTemplate.findUnique({ where: { id } });
    if (!tpl) throw new AppError('Template not found', 404);
    if (tpl.isSystem) throw new AppError('System templates cannot be deleted; you can edit or disable them.', 400);
    await prisma.whatsappTemplate.delete({ where: { id } });
    res.json({ success: true, message: 'Template deleted' });
  } catch (err) {
    next(err);
  }
}

export async function listMessages(req: Request, res: Response, next: NextFunction) {
  try {
    const jobCardId = req.query.jobCardId ? Number(req.query.jobCardId) : undefined;
    const customerId = req.query.customerId ? Number(req.query.customerId) : undefined;
    const limit = Math.min(100, Number(req.query.limit || 50));

    const messages = await prisma.whatsappMessage.findMany({
      where: {
        ...(jobCardId && { jobCardId }),
        ...(customerId && { customerId }),
      },
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true, mobile: true } },
        jobCard: { select: { id: true, jobNumber: true } },
        sentBy: { select: { id: true, fullName: true } },
      },
    });

    res.json({ success: true, data: messages });
  } catch (err) {
    next(err);
  }
}

export async function sendManualMessage(req: Request, res: Response, next: NextFunction) {
  try {
    const data = sendMessageSchema.parse(req.body);
    let metaTemplateName: string | null = null;

    if (data.templateCode) {
      const tpl = await prisma.whatsappTemplate.findUnique({ where: { code: data.templateCode } });
      metaTemplateName = tpl?.metaTemplateName ?? null;
    }

    const result = await sendWhatsappMessage({
      recipientPhone: data.recipientPhone,
      messageBody: data.messageBody,
      customerId: data.customerId,
      jobCardId: data.jobCardId,
      templateCode: data.templateCode,
      metaTemplateName,
      useApprovedTemplate: data.useApprovedTemplate,
      preferredMode: data.preferredMode,
      sentById: req.user?.id,
    });

    await logAudit({
      userId: req.user?.id,
      action: 'SEND_WHATSAPP',
      entity: 'WhatsappMessage',
      entityId: data.jobCardId ?? data.customerId ?? 'manual',
      details: { channel: result.channel, status: result.status, templateCode: data.templateCode },
      req,
    });

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function sendJobQuickAction(req: Request, res: Response, next: NextFunction) {
  try {
    const { jobCardId, actionType, templateCode, preferredMode } = z
      .object({
        jobCardId: z.coerce.number().int().positive(),
        actionType: z.enum(['STATUS_UPDATE', 'PAYMENT_REMINDER', 'TRACKING_LINK', 'TEMPLATE']),
        templateCode: z.string().optional(),
        preferredMode: z.enum(['CLOUD_API', 'WHATSAPP_WEB', 'WHATSAPP_APP']).optional(),
      })
      .parse(req.body);

    const job = await prisma.jobCard.findUnique({
      where: { id: jobCardId },
      include: { customer: true, device: true },
    });
    if (!job) throw new AppError('Job card not found', 404);

    const settings = await prisma.companySettings.findUnique({ where: { id: 1 } });
    const phone = job.customer.whatsappNumber || job.customer.mobile;
    const deviceName = `${job.device.brand} ${job.device.modelNumber}`;
    const trackingUrl = `${env.FRONTEND_URL}/track-job?job=${encodeURIComponent(job.jobNumber)}`;
    const amount =
      Number(job.totalAmount) > 0
        ? Number(job.totalAmount).toFixed(2)
        : Number(job.estimatedCharges).toFixed(2);

    const vars = {
      customer_name: job.customer.name,
      device_name: deviceName,
      job_number: job.jobNumber,
      company_name: settings?.companyName || 'Service Center',
      amount,
      pending_amount: Number(job.pendingAmount).toFixed(2),
      tracking_url: trackingUrl,
    };

    let body = '';
    let resolvedCode = templateCode || actionType;
    let metaTemplateName: string | null = null;

    if (actionType === 'TRACKING_LINK') {
      body = `Dear ${vars.customer_name},\nTrack the live repair status of your ${deviceName} (Job Card: ${job.jobNumber}) here:\n${trackingUrl}\nUse your registered mobile number (${job.customer.mobile}) to verify.\nThank you, ${vars.company_name}.`;
    } else if (actionType === 'PAYMENT_REMINDER') {
      const tpl = await prisma.whatsappTemplate.findUnique({ where: { code: 'PAYMENT_REMINDER' } });
      body = tpl
        ? renderTemplateText(tpl.body, vars)
        : `Dear ${vars.customer_name},\nPending balance for Job Card ${job.jobNumber} is ₹${vars.pending_amount}. Please settle at your convenience.\nThank you, ${vars.company_name}.`;
      metaTemplateName = tpl?.metaTemplateName ?? null;
    } else if (actionType === 'TEMPLATE' && templateCode) {
      const tpl = await prisma.whatsappTemplate.findUnique({ where: { code: templateCode } });
      if (!tpl) throw new AppError('Template not found', 404);
      body = renderTemplateText(tpl.body, vars);
      metaTemplateName = tpl.metaTemplateName;
    } else {
      const tpl = await prisma.whatsappTemplate.findFirst({
        where: { triggerStatus: job.status, isActive: true },
      });
      if (tpl) {
        body = renderTemplateText(tpl.body, vars);
        resolvedCode = tpl.code;
        metaTemplateName = tpl.metaTemplateName;
      } else {
        body = `Dear ${vars.customer_name},\nUpdate on Job Card ${job.jobNumber} (${deviceName}): Current status is ${job.status.replace(/_/g, ' ')}.\nTrack online: ${trackingUrl}\nThank you, ${vars.company_name}.`;
      }
    }

    const result = await sendWhatsappMessage({
      recipientPhone: phone,
      messageBody: body,
      customerId: job.customerId,
      jobCardId: job.id,
      templateCode: resolvedCode,
      metaTemplateName,
      preferredMode,
      sentById: req.user?.id,
    });

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// Meta WhatsApp Webhook verification (GET)
export async function verifyWebhook(req: Request, res: Response) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const settings = await prisma.companySettings.findUnique({ where: { id: 1 } });
  const expectedToken = settings?.whatsappWebhookVerifyToken || env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;

  if (mode === 'subscribe' && token === expectedToken) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
}

// Meta WhatsApp Webhook delivery status updates (POST)
export async function receiveWebhook(req: Request, res: Response) {
  try {
    const entries = req.body?.entry || [];
    for (const entry of entries) {
      for (const change of entry?.changes || []) {
        const statuses = change?.value?.statuses || [];
        for (const st of statuses) {
          const metaId = st.id as string | undefined;
          const statusStr = String(st.status || '').toUpperCase();
          if (!metaId) continue;

          let mapped: WhatsappMessageStatus | null = null;
          if (statusStr === 'SENT') mapped = WhatsappMessageStatus.SENT;
          if (statusStr === 'DELIVERED') mapped = WhatsappMessageStatus.DELIVERED;
          if (statusStr === 'READ') mapped = WhatsappMessageStatus.READ;
          if (statusStr === 'FAILED') mapped = WhatsappMessageStatus.FAILED;

          if (mapped) {
            await prisma.whatsappMessage.updateMany({
              where: { metaMessageId: metaId },
              data: {
                status: mapped,
                errorMessage: st.errors?.[0]?.title || undefined,
              },
            });
          }
        }
      }
    }
    res.sendStatus(200);
  } catch (err) {
    console.error('WhatsApp webhook processing error:', err);
    res.sendStatus(200);
  }
}
