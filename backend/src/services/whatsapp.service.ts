import axios from 'axios';
import { JobStatus, WhatsappChannel, WhatsappMessageStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { decryptText } from '../utils/crypto';
import { WhatsAppWebSessionService } from './whatsapp-web-session.service';

export type WhatsappDeliveryMode = 'CLOUD_API' | 'WHATSAPP_WEB' | 'WHATSAPP_APP';

export interface WhatsappSendResult {
  messageRecord: unknown;
  channel: WhatsappChannel;
  deliveryMode: WhatsappDeliveryMode;
  status: WhatsappMessageStatus;
  whatsappWebUrl: string;
  whatsappAppUrl: string;
  waMeUrl: string;
  launchUrl?: string;
  apiConfigured: boolean;
  sentViaQrSession?: boolean;
  error?: string;
}

export function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

export function renderTemplateText(
  template: string,
  variables: Record<string, string | number | null | undefined>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const val = variables[key];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

export function buildWhatsappUrls(phone: string, text: string) {
  const normalized = normalizeIndianPhone(phone);
  const encoded = encodeURIComponent(text);
  return {
    whatsappWebUrl: `https://web.whatsapp.com/send?phone=${normalized}&text=${encoded}`,
    whatsappAppUrl: `whatsapp://send?phone=${normalized}&text=${encoded}`,
    waMeUrl: `https://wa.me/${normalized}?text=${encoded}`,
  };
}

async function getWhatsappCredentials() {
  const settings = await prisma.companySettings.findUnique({ where: { id: 1 } });

  const phoneNumberId = settings?.whatsappPhoneNumberId || env.WHATSAPP_PHONE_NUMBER_ID || '';
  const businessAccountId =
    settings?.whatsappBusinessAccountId || env.WHATSAPP_BUSINESS_ACCOUNT_ID || '';

  let accessToken = env.WHATSAPP_ACCESS_TOKEN || '';
  if (settings?.whatsappAccessTokenEncrypted) {
    try {
      accessToken = decryptText(settings.whatsappAccessTokenEncrypted);
    } catch {
      // Fallback to env token if decryption fails
    }
  }

  const deliveryMode = (settings?.whatsappDeliveryMode as WhatsappDeliveryMode) || 'WHATSAPP_WEB';
  const configured = Boolean(
    phoneNumberId && accessToken && (settings ? settings.whatsappEnabled : true)
  );

  return {
    settings,
    phoneNumberId,
    businessAccountId,
    accessToken,
    apiVersion: env.WHATSAPP_API_VERSION || 'v21.0',
    deliveryMode,
    configured,
  };
}

export async function getWhatsappStatus() {
  const [creds, qrSession] = await Promise.all([
    getWhatsappCredentials(),
    WhatsAppWebSessionService.getSessionState(),
  ]);
  return {
    configured: creds.configured,
    whatsappEnabled: creds.settings?.whatsappEnabled ?? false,
    whatsappDeliveryMode: creds.deliveryMode,
    whatsappAutoNotify: creds.settings?.whatsappAutoNotify ?? true,
    hasPhoneNumberId: Boolean(creds.phoneNumberId),
    hasBusinessAccountId: Boolean(creds.businessAccountId),
    hasAccessToken: Boolean(creds.accessToken),
    apiVersion: creds.apiVersion,
    qrConnected: qrSession.status === 'CONNECTED',
    qrStatus: qrSession.status,
    qrPhone: qrSession.phone,
    qrDisplayName: qrSession.displayName,
    qrSession,
  };
}

export async function sendWhatsappMessage(params: {
  recipientPhone: string;
  messageBody: string;
  customerId?: number | null;
  jobCardId?: number | null;
  templateCode?: string | null;
  metaTemplateName?: string | null;
  templateParams?: string[];
  useApprovedTemplate?: boolean;
  preferredMode?: WhatsappDeliveryMode;
  sentById?: number | null;
}): Promise<WhatsappSendResult> {
  const creds = await getWhatsappCredentials();
  const normalizedPhone = normalizeIndianPhone(params.recipientPhone);
  const urls = buildWhatsappUrls(normalizedPhone, params.messageBody);

  // Determine effective delivery mode: explicit request override > CompanySettings > fallback
  let effectiveMode: WhatsappDeliveryMode = params.preferredMode || creds.deliveryMode;

  // If user requested CLOUD_API but credentials aren't configured, fall back cleanly to WHATSAPP_WEB
  if (effectiveMode === 'CLOUD_API' && !creds.configured) {
    effectiveMode = 'WHATSAPP_WEB';
  }

  // Handle Installed WhatsApp App direct launch mode if explicitly requested
  if (effectiveMode === 'WHATSAPP_APP') {
    const channel = WhatsappChannel.APP_FALLBACK;
    const launchUrl = urls.whatsappAppUrl;

    const record = await prisma.whatsappMessage.create({
      data: {
        customerId: params.customerId ?? null,
        jobCardId: params.jobCardId ?? null,
        recipientPhone: normalizedPhone,
        templateCode: params.templateCode ?? null,
        messageBody: params.messageBody,
        channel,
        status: WhatsappMessageStatus.FALLBACK_LINK,
        sentById: params.sentById ?? null,
      },
    });

    return {
      messageRecord: record,
      channel,
      deliveryMode: effectiveMode,
      status: WhatsappMessageStatus.FALLBACK_LINK,
      ...urls,
      launchUrl,
      apiConfigured: creds.configured,
    };
  }

  // Handle WhatsApp Web QR Code Login Session dispatch
  if (effectiveMode === 'WHATSAPP_WEB') {
    const qrResult = await WhatsAppWebSessionService.sendTextMessage(
      normalizedPhone,
      params.messageBody
    );

    const status = qrResult.success
      ? WhatsappMessageStatus.SENT
      : WhatsappMessageStatus.FAILED;

    const record = await prisma.whatsappMessage.create({
      data: {
        customerId: params.customerId ?? null,
        jobCardId: params.jobCardId ?? null,
        recipientPhone: normalizedPhone,
        templateCode: params.templateCode ?? null,
        messageBody: params.messageBody,
        channel: WhatsappChannel.WEB_FALLBACK,
        status,
        metaMessageId: qrResult.metaMessageId ?? null,
        errorMessage: qrResult.success ? null : qrResult.error || 'WhatsApp Web QR session not connected',
        sentById: params.sentById ?? null,
      },
    });

    return {
      messageRecord: record,
      channel: WhatsappChannel.WEB_FALLBACK,
      deliveryMode: 'WHATSAPP_WEB',
      status,
      sentViaQrSession: qrResult.success,
      ...urls,
      launchUrl: urls.whatsappWebUrl,
      apiConfigured: creds.configured,
      ...(qrResult.error ? { error: qrResult.error } : {}),
    };
  }

  // Official WhatsApp Business Cloud API dispatch
  const endpoint = `https://graph.facebook.com/${creds.apiVersion}/${creds.phoneNumberId}/messages`;

  const payload =
    params.useApprovedTemplate && params.metaTemplateName
      ? {
          messaging_product: 'whatsapp',
          to: normalizedPhone,
          type: 'template',
          template: {
            name: params.metaTemplateName,
            language: { code: 'en' },
            components:
              params.templateParams && params.templateParams.length > 0
                ? [
                    {
                      type: 'body',
                      parameters: params.templateParams.map((text) => ({
                        type: 'text',
                        text,
                      })),
                    },
                  ]
                : undefined,
          },
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: normalizedPhone,
          type: 'text',
          text: {
            preview_url: true,
            body: params.messageBody,
          },
        };

  try {
    const response = await axios.post(endpoint, payload, {
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        'Content-Type': 'application/json',
      },
      timeout: 15000,
    });

    const metaMessageId: string | undefined = response.data?.messages?.[0]?.id;
    const record = await prisma.whatsappMessage.create({
      data: {
        customerId: params.customerId ?? null,
        jobCardId: params.jobCardId ?? null,
        recipientPhone: normalizedPhone,
        templateCode: params.templateCode ?? null,
        messageBody: params.messageBody,
        channel: WhatsappChannel.CLOUD_API,
        status: WhatsappMessageStatus.SENT,
        metaMessageId: metaMessageId ?? null,
        sentById: params.sentById ?? null,
      },
    });

    return {
      messageRecord: record,
      channel: WhatsappChannel.CLOUD_API,
      deliveryMode: 'CLOUD_API',
      status: WhatsappMessageStatus.SENT,
      ...urls,
      apiConfigured: true,
    };
  } catch (err: unknown) {
    const axiosErr = err as { response?: { data?: { error?: { message?: string } } }; message?: string };
    const errorMsg =
      axiosErr?.response?.data?.error?.message || axiosErr?.message || 'WhatsApp Cloud API error';

    const record = await prisma.whatsappMessage.create({
      data: {
        customerId: params.customerId ?? null,
        jobCardId: params.jobCardId ?? null,
        recipientPhone: normalizedPhone,
        templateCode: params.templateCode ?? null,
        messageBody: params.messageBody,
        channel: WhatsappChannel.CLOUD_API,
        status: WhatsappMessageStatus.FAILED,
        errorMessage: errorMsg,
        sentById: params.sentById ?? null,
      },
    });

    return {
      messageRecord: record,
      channel: WhatsappChannel.CLOUD_API,
      deliveryMode: 'CLOUD_API',
      status: WhatsappMessageStatus.FAILED,
      ...urls,
      launchUrl: urls.whatsappWebUrl,
      apiConfigured: true,
      error: errorMsg,
    };
  }
}

export async function triggerJobStatusWhatsapp(params: {
  jobCardId: number;
  status: JobStatus;
  sentById?: number | null;
  preferredMode?: WhatsappDeliveryMode;
  forceSend?: boolean;
}): Promise<WhatsappSendResult | null> {
  const settings = await prisma.companySettings.findUnique({ where: { id: 1 } });
  if (!params.forceSend && settings && !settings.whatsappAutoNotify) {
    return null;
  }

  const allowedStatuses = Array.isArray(settings?.notifyOnStatuses)
    ? (settings!.notifyOnStatuses as string[])
    : [];
  if (!params.forceSend && allowedStatuses.length > 0 && !allowedStatuses.includes(params.status)) {
    return null;
  }

  const template = await prisma.whatsappTemplate.findFirst({
    where: { triggerStatus: params.status, isActive: true },
  });
  if (!template) return null;

  const job = await prisma.jobCard.findUnique({
    where: { id: params.jobCardId },
    include: { customer: true, device: true },
  });
  if (!job) return null;

  const phone = job.customer.whatsappNumber || job.customer.mobile;
  if (!phone) return null;

  const deviceName = `${job.device.brand} ${job.device.modelNumber}`;
  const trackingUrl = `${env.FRONTEND_URL}/track-job?job=${encodeURIComponent(job.jobNumber)}`;
  const amount =
    Number(job.totalAmount) > 0
      ? Number(job.totalAmount).toFixed(2)
      : Number(job.estimatedCharges).toFixed(2);

  const rendered = renderTemplateText(template.body, {
    customer_name: job.customer.name,
    device_name: deviceName,
    job_number: job.jobNumber,
    company_name: settings?.companyName || 'Service Center',
    amount,
    pending_amount: Number(job.pendingAmount).toFixed(2),
    tracking_url: trackingUrl,
  });

  return sendWhatsappMessage({
    recipientPhone: phone,
    messageBody: rendered,
    customerId: job.customerId,
    jobCardId: job.id,
    templateCode: template.code,
    metaTemplateName: template.metaTemplateName,
    preferredMode: params.preferredMode,
    sentById: params.sentById ?? null,
  });
}
