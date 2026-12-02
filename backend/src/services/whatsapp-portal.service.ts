import dayjs from 'dayjs';
import {
  MessageDirection,
  PortalMessageType,
  WhatsAppPortalDeliveryStatus,
  ConversationStatus,
  ReplacementStatus,
  WhatsappChannel,
  WhatsappMessageStatus,
} from '@prisma/client';
import { prisma } from '../config/prisma';
import {
  WhatsAppCloudApiService,
  SendTextMessageParams,
  SendMediaMessageParams,
  SendTemplateMessageParams,
} from './whatsapp-cloud.service';
import { WhatsAppWebSessionService } from './whatsapp-web-session.service';
import {
  emitNewMessage,
  emitMessageStatus,
  emitConversationUpdate,
  emitNotification,
} from './socket.service';
import { buildWhatsappUrls } from './whatsapp.service';

export function normalizePhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

export function checkServiceWindow(conversation: {
  lastCustomerMessageAt?: Date | null;
  serviceWindowExpiresAt?: Date | null;
}): {
  isOpen: boolean;
  remainingMs: number;
  remainingHours: number;
  remainingMinutes: number;
  expiresAt: Date | null;
} {
  if (!conversation.lastCustomerMessageAt) {
    return {
      isOpen: false,
      remainingMs: 0,
      remainingHours: 0,
      remainingMinutes: 0,
      expiresAt: null,
    };
  }

  const expiresAt = dayjs(conversation.lastCustomerMessageAt).add(24, 'hour').toDate();
  const diffMs = expiresAt.getTime() - Date.now();
  const isOpen = diffMs > 0;

  const remainingMs = Math.max(0, diffMs);
  const totalMinutes = Math.floor(remainingMs / (60 * 1000));
  const remainingHours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;

  return {
    isOpen,
    remainingMs,
    remainingHours,
    remainingMinutes,
    expiresAt,
  };
}

export function renderVariables(
  templateText: string,
  variables: Record<string, string | number | null | undefined>
): string {
  return templateText.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const val = variables[key];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

export class WhatsAppPortalService {
  /**
   * Process inbound Meta webhook payload
   */
  public static async processWebhookPayload(payload: any): Promise<{ processed: boolean; reason?: string }> {
    if (!payload || payload.object !== 'whatsapp_business_account') {
      return { processed: false, reason: 'Not a whatsapp_business_account object' };
    }

    const entries = payload.entry || [];
    for (const entry of entries) {
      const changes = entry.changes || [];
      for (const change of changes) {
        if (change.field !== 'messages') continue;
        const value = change.value;
        if (!value) continue;

        // 1. Process Message Status updates (sent, delivered, read, failed)
        if (value.statuses && Array.isArray(value.statuses)) {
          for (const statusObj of value.statuses) {
            await this.handleStatusUpdate(statusObj);
          }
        }

        // 2. Process Inbound Messages
        if (value.messages && Array.isArray(value.messages)) {
          for (const msgObj of value.messages) {
            await this.handleInboundMessage(msgObj, value.contacts?.[0]);
          }
        }
      }
    }

    return { processed: true };
  }

  /**
   * Inbound status handler
   */
  private static async handleStatusUpdate(statusObj: any): Promise<void> {
    const metaMessageId = statusObj.id;
    const statusStr = (statusObj.status || '').toLowerCase();
    const recipientId = statusObj.recipient_id;
    const timestamp = statusObj.timestamp ? new Date(Number(statusObj.timestamp) * 1000) : new Date();

    // Deduplication check
    const eventKey = `status_${metaMessageId}_${statusStr}`;
    const existingEvent = await prisma.whatsAppWebhookEvent.findUnique({
      where: { eventId: eventKey },
    });
    if (existingEvent) return;

    await prisma.whatsAppWebhookEvent.create({
      data: {
        eventId: eventKey,
        eventType: 'statuses',
        payload: statusObj,
        processed: true,
        processedAt: new Date(),
      },
    });

    let mappedStatus: WhatsAppPortalDeliveryStatus = WhatsAppPortalDeliveryStatus.PENDING;
    if (statusStr === 'sent') mappedStatus = WhatsAppPortalDeliveryStatus.SENT;
    else if (statusStr === 'delivered') mappedStatus = WhatsAppPortalDeliveryStatus.DELIVERED;
    else if (statusStr === 'read') mappedStatus = WhatsAppPortalDeliveryStatus.READ;
    else if (statusStr === 'failed') mappedStatus = WhatsAppPortalDeliveryStatus.FAILED;

    const existingMsg = await prisma.whatsAppMessage.findUnique({
      where: { metaMessageId },
      include: { conversation: true },
    });

    if (!existingMsg) return;

    const errorDetails = statusObj.errors?.[0];

    const updated = await prisma.whatsAppMessage.update({
      where: { id: existingMsg.id },
      data: {
        status: mappedStatus,
        ...(mappedStatus === WhatsAppPortalDeliveryStatus.DELIVERED && { deliveredAt: timestamp }),
        ...(mappedStatus === WhatsAppPortalDeliveryStatus.READ && { readAt: timestamp }),
        ...(mappedStatus === WhatsAppPortalDeliveryStatus.FAILED && {
          errorCode: errorDetails?.code ? String(errorDetails.code) : 'DELIVERY_FAILED',
          errorMessage: errorDetails?.message || errorDetails?.title || 'Message delivery failed',
        }),
      },
    });

    // Record status audit record
    await prisma.whatsAppMessageStatus.create({
      data: {
        messageId: existingMsg.id,
        metaMessageId,
        status: mappedStatus,
        timestamp,
        recipientPhone: recipientId,
        errorCode: errorDetails?.code ? String(errorDetails.code) : null,
        errorTitle: errorDetails?.title || null,
        errorMessage: errorDetails?.message || null,
        rawPayload: statusObj,
      },
    });

    // Socket.IO real-time broadcast
    emitMessageStatus({
      messageId: existingMsg.id,
      metaMessageId,
      status: mappedStatus,
      conversationId: existingMsg.conversationId,
      timestamp,
    });
  }

  /**
   * Inbound message handler
   */
  private static async handleInboundMessage(msgObj: any, contactMeta?: any): Promise<void> {
    const metaMessageId = msgObj.id;
    const fromPhone = normalizePhoneNumber(msgObj.from);
    const timestamp = msgObj.timestamp ? new Date(Number(msgObj.timestamp) * 1000) : new Date();
    const msgType = (msgObj.type || 'text').toUpperCase();

    // Deduplication check
    const existingEvent = await prisma.whatsAppWebhookEvent.findUnique({
      where: { eventId: metaMessageId },
    });
    if (existingEvent) return;

    await prisma.whatsAppWebhookEvent.create({
      data: {
        eventId: metaMessageId,
        eventType: 'messages',
        payload: msgObj,
        processed: true,
        processedAt: new Date(),
      },
    });

    // 1. Find or create Contact
    const contactProfileName = contactMeta?.profile?.name || msgObj.profile?.name || `WhatsApp Contact ${fromPhone.slice(-4)}`;
    let contact = await prisma.whatsAppContact.findUnique({
      where: { phone: fromPhone },
      include: { customer: true },
    });

    if (!contact) {
      // Try matching phone with existing Customer
      const customer = await prisma.customer.findFirst({
        where: {
          OR: [
            { mobile: { contains: fromPhone.slice(-10) } },
            { whatsappNumber: { contains: fromPhone.slice(-10) } },
          ],
        },
      });

      contact = await prisma.whatsAppContact.create({
        data: {
          phone: fromPhone,
          name: contactProfileName,
          customerId: customer?.id || null,
        },
        include: { customer: true },
      });
    }

    // 2. Find or create Conversation
    let conversation = await prisma.whatsAppConversation.findFirst({
      where: { contactId: contact.id },
      include: { contact: true, customer: true, replacement: true, assignedStaff: true },
    });

    const serviceWindowExpiresAt = dayjs(timestamp).add(24, 'hour').toDate();

    if (!conversation) {
      // Find latest replacement ticket for customer if linked
      const latestReplacement = contact.customerId
        ? await prisma.replacement.findFirst({
            where: { customerId: contact.customerId },
            orderBy: { createdAt: 'desc' },
          })
        : null;

      conversation = await prisma.whatsAppConversation.create({
        data: {
          contactId: contact.id,
          customerId: contact.customerId,
          replacementId: latestReplacement?.id || null,
          status: ConversationStatus.OPEN,
          unreadCount: 1,
          lastMessageAt: timestamp,
          lastMessageDirection: MessageDirection.INBOUND,
          lastCustomerMessageAt: timestamp,
          serviceWindowExpiresAt,
        },
        include: { contact: true, customer: true, replacement: true, assignedStaff: true },
      });
    } else {
      // Update existing conversation
      conversation = await prisma.whatsAppConversation.update({
        where: { id: conversation.id },
        data: {
          status: conversation.status === ConversationStatus.CLOSED ? ConversationStatus.OPEN : conversation.status,
          unreadCount: { increment: 1 },
          lastMessageAt: timestamp,
          lastMessageDirection: MessageDirection.INBOUND,
          lastCustomerMessageAt: timestamp,
          serviceWindowExpiresAt,
        },
        include: { contact: true, customer: true, replacement: true, assignedStaff: true },
      });
    }

    // 3. Extract Message Content & Media
    let bodyText = '';
    let captionText: string | null = null;
    let mappedType: PortalMessageType = PortalMessageType.TEXT;
    let downloadedMedia: { fileUrl: string; mimeType: string; fileSize: number; fileName: string } | null = null;

    if (msgObj.type === 'text') {
      bodyText = msgObj.text?.body || '';
      mappedType = PortalMessageType.TEXT;
    } else if (msgObj.type === 'image') {
      mappedType = PortalMessageType.IMAGE;
      captionText = msgObj.image?.caption || null;
      bodyText = captionText || '[Photo]';
      if (msgObj.image?.id) {
        downloadedMedia = await WhatsAppCloudApiService.downloadMedia(msgObj.image.id, 'image.jpg');
      }
    } else if (msgObj.type === 'video') {
      mappedType = PortalMessageType.VIDEO;
      captionText = msgObj.video?.caption || null;
      bodyText = captionText || '[Video]';
      if (msgObj.video?.id) {
        downloadedMedia = await WhatsAppCloudApiService.downloadMedia(msgObj.video.id, 'video.mp4');
      }
    } else if (msgObj.type === 'audio') {
      mappedType = PortalMessageType.AUDIO;
      bodyText = '[Voice Message]';
      if (msgObj.audio?.id) {
        downloadedMedia = await WhatsAppCloudApiService.downloadMedia(msgObj.audio.id, 'audio.ogg');
      }
    } else if (msgObj.type === 'document') {
      mappedType = PortalMessageType.DOCUMENT;
      captionText = msgObj.document?.caption || null;
      const fileName = msgObj.document?.filename || 'document.pdf';
      bodyText = fileName;
      if (msgObj.document?.id) {
        downloadedMedia = await WhatsAppCloudApiService.downloadMedia(msgObj.document.id, fileName);
      }
    } else if (msgObj.type === 'location') {
      mappedType = PortalMessageType.LOCATION;
      bodyText = `Location: ${msgObj.location?.name || ''} (${msgObj.location?.latitude}, ${msgObj.location?.longitude})`;
    } else if (msgObj.type === 'interactive') {
      mappedType = PortalMessageType.INTERACTIVE;
      bodyText = msgObj.interactive?.button_reply?.title || msgObj.interactive?.list_reply?.title || '[Interactive Response]';
    } else {
      bodyText = `[${msgObj.type || 'Message'}]`;
    }

    // Context reply checking
    const contextMetaId = msgObj.context?.id || null;
    let replyToMsgRecord = null;
    if (contextMetaId) {
      replyToMsgRecord = await prisma.whatsAppMessage.findUnique({
        where: { metaMessageId: contextMetaId },
      });
    }

    // 4. Create WhatsAppMessage
    const createdMsg = await prisma.whatsAppMessage.create({
      data: {
        conversationId: conversation.id,
        customerId: conversation.customerId,
        replacementId: conversation.replacementId,
        metaMessageId,
        direction: MessageDirection.INBOUND,
        messageType: mappedType,
        body: bodyText,
        caption: captionText,
        contextMessageId: contextMetaId,
        replyToMessageId: replyToMsgRecord?.id || null,
        status: WhatsAppPortalDeliveryStatus.DELIVERED,
        rawPayload: msgObj,
        deliveredAt: timestamp,
        createdAt: timestamp,
        ...(downloadedMedia && {
          media: {
            create: {
              metaMediaId: msgObj[msgObj.type]?.id || null,
              mediaType: mappedType.toLowerCase(),
              mimeType: downloadedMedia.mimeType,
              fileName: downloadedMedia.fileName,
              fileSize: downloadedMedia.fileSize,
              fileUrl: downloadedMedia.fileUrl,
              caption: captionText,
            },
          },
        }),
      },
      include: {
        media: true,
        replyToMessage: true,
      },
    });

    // Update conversation preview
    await prisma.whatsAppConversation.update({
      where: { id: conversation.id },
      data: {
        lastMessagePreview: bodyText.slice(0, 150),
      },
    });

    // 5. Create Notification
    const notif = await prisma.whatsAppNotification.create({
      data: {
        userId: conversation.assignedStaffId,
        conversationId: conversation.id,
        title: `WhatsApp from ${contact.name}`,
        message: bodyText.slice(0, 100),
        type: conversation.assignedStaffId ? 'CUSTOMER_REPLY' : 'NEW_UNASSIGNED',
        metadata: {
          conversationId: conversation.id,
          messageId: createdMsg.id,
          phone: fromPhone,
        },
      },
    });

    // 6. Real-time Socket.IO dispatch
    emitNewMessage(createdMsg, conversation.id);
    emitConversationUpdate(conversation, conversation.id);
    emitNotification(notif);
  }

  /**
   * Send outbound message from portal staff
   */
  public static async sendMessage(params: {
    conversationId: number;
    userId: number;
    body?: string;
    messageType?: PortalMessageType;
    templateCode?: string;
    templateParams?: Record<string, string>;
    mediaUrl?: string;
    fileName?: string;
    replyToMessageId?: number;
  }): Promise<{ success: boolean; message?: any; error?: string }> {
    const conversation = await prisma.whatsAppConversation.findUnique({
      where: { id: params.conversationId },
      include: { contact: true, customer: true, replacement: true },
    });

    if (!conversation) {
      return { success: false, error: 'Conversation not found' };
    }

    const recipientPhone = conversation.contact.phone;
    const windowStatus = checkServiceWindow(conversation);

    const settings = await prisma.companySettings.findUnique({ where: { id: 1 } });
    const cloudCreds = await WhatsAppCloudApiService.getCredentials();
    const isWebMode =
      settings?.whatsappDeliveryMode !== 'CLOUD_API' || !cloudCreds.isConfigured;

    const isTemplate = params.messageType === PortalMessageType.TEMPLATE || Boolean(params.templateCode);

    // 24-HOUR POLICY ENFORCEMENT:
    // Only enforced for Meta Cloud API. In WhatsApp Web QR mode, staff can chat freely at any time!
    if (!isWebMode && !windowStatus.isOpen && !isTemplate) {
      return {
        success: false,
        error:
          'Customer Service Window has expired (>24 hours since last customer message). Only approved WhatsApp templates are permitted by Meta WhatsApp policy. You can switch to WhatsApp Web QR Mode in settings to message anytime.',
      };
    }

    let metaResult: { success: boolean; metaMessageId?: string; error?: any } = { success: true };
    let messageBody = params.body || '';
    let resolvedType: PortalMessageType = params.messageType || PortalMessageType.TEXT;
    let templateForCloud: { code: string; language: string } | null = null;

    if (isTemplate && params.templateCode) {
      const template = await prisma.whatsAppTemplate.findUnique({
        where: { code: params.templateCode },
      });

      const defaultVars: Record<string, string> = {
        customer_name: conversation.customer?.name || conversation.contact.name || 'Customer',
        ticket_number: conversation.replacement?.ticketNumber || 'N/A',
        product_name: conversation.replacement?.productName || 'Product',
        serial_number: conversation.replacement?.oldSerialNo || 'N/A',
        new_serial_number: conversation.replacement?.newSerialNo || 'Available at Office',
        replacement_status: conversation.replacement?.status?.replace(/_/g, ' ') || 'UNDER PROCESS',
        company_name: settings?.companyName || 'VK MEDIALINE',
      };

      const mergedVars = { ...defaultVars, ...(params.templateParams || {}) };

      if (template) {
        messageBody = renderVariables(template.body, mergedVars);
        templateForCloud = { code: template.code, language: template.language || 'en_US' };
      } else if (!isWebMode) {
        return { success: false, error: `Approved WhatsApp template '${params.templateCode}' not found.` };
      } else if (!messageBody) {
        messageBody = `Dear ${mergedVars.customer_name}, update on Replacement Ticket ${mergedVars.ticket_number} (${mergedVars.product_name}): Status is ${mergedVars.replacement_status}. Thank you, ${mergedVars.company_name}.`;
      }
      resolvedType = PortalMessageType.TEMPLATE;
    }

    if (isWebMode) {
      // In WhatsApp Web QR Code mode, dispatch directly through the logged-in WhatsApp Web QR session
      if (params.mediaUrl) {
        metaResult = await WhatsAppWebSessionService.sendMediaMessage(recipientPhone, {
          url: params.mediaUrl,
          fileName: params.fileName,
          caption: messageBody,
        });
      } else {
        metaResult = await WhatsAppWebSessionService.sendTextMessage(recipientPhone, messageBody);
      }
    }
    // Handle Template Message (Cloud API)
    else if (isTemplate && templateForCloud) {
      // Build Meta API template payload
      const bodyParameters = Object.values(params.templateParams || {}).map((val) => ({
        type: 'text' as const,
        text: String(val),
      }));

      const components: any[] = [];
      if (bodyParameters.length > 0) {
        components.push({
          type: 'body',
          parameters: bodyParameters,
        });
      }

      metaResult = await WhatsAppCloudApiService.sendTemplateMessage({
        to: recipientPhone,
        templateName: templateForCloud.code,
        languageCode: templateForCloud.language,
        components: components.length > 0 ? components : undefined,
      });
    }
    // Handle Media Message
    else if (params.mediaUrl) {
      const isPdf = params.mediaUrl.endsWith('.pdf');
      const isImg = params.mediaUrl.match(/\.(jpg|jpeg|png|webp)$/i);
      const isVid = params.mediaUrl.match(/\.(mp4|3gp)$/i);
      const isAud = params.mediaUrl.match(/\.(ogg|mp3|aac|m4a)$/i);

      let mediaType: 'image' | 'document' | 'video' | 'audio' = 'document';
      if (isImg) {
        mediaType = 'image';
        resolvedType = PortalMessageType.IMAGE;
      } else if (isVid) {
        mediaType = 'video';
        resolvedType = PortalMessageType.VIDEO;
      } else if (isAud) {
        mediaType = 'audio';
        resolvedType = PortalMessageType.AUDIO;
      } else {
        mediaType = 'document';
        resolvedType = PortalMessageType.DOCUMENT;
      }

      metaResult = await WhatsAppCloudApiService.sendMediaMessage({
        to: recipientPhone,
        mediaType,
        mediaUrl: params.mediaUrl,
        fileName: params.fileName,
        caption: params.body,
      });
    }
    // Handle Freeform Text Message
    else {
      metaResult = await WhatsAppCloudApiService.sendTextMessage({
        to: recipientPhone,
        text: messageBody,
      });
    }

    if (!metaResult.success && metaResult.error) {
      console.warn('[WhatsApp Portal] Outbound message failed:', metaResult.error);
    }

    const deliveryStatus = metaResult.success
      ? WhatsAppPortalDeliveryStatus.SENT
      : WhatsAppPortalDeliveryStatus.FAILED;
    const errorMsgText =
      typeof metaResult.error === 'string' ? metaResult.error : metaResult.error?.message || null;

    const savedMsg = await prisma.whatsAppMessage.create({
      data: {
        conversationId: conversation.id,
        customerId: conversation.customerId,
        replacementId: conversation.replacementId,
        senderId: params.userId,
        direction: MessageDirection.OUTBOUND,
        messageType: resolvedType,
        body: messageBody,
        templateCode: params.templateCode || null,
        templateParams: params.templateParams ? (params.templateParams as any) : undefined,
        metaMessageId: metaResult.metaMessageId || null,
        status: deliveryStatus,
        sentAt: metaResult.success ? new Date() : null,
        errorCode: metaResult.error?.code ? String(metaResult.error.code) : null,
        errorMessage: errorMsgText,
        replyToMessageId: params.replyToMessageId || null,
        ...(params.mediaUrl && {
          media: {
            create: {
              mediaType: resolvedType.toLowerCase(),
              mimeType: params.mediaUrl.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg',
              fileName: params.fileName || 'attachment',
              fileUrl: params.mediaUrl,
              caption: params.body,
            },
          },
        }),
      },
      include: {
        media: true,
        sender: {
          select: { id: true, fullName: true, username: true },
        },
      },
    });

    // Also mirror outbound message into unified WhatsApp Center history
    await prisma.whatsappMessage
      .create({
        data: {
          customerId: conversation.customerId,
          recipientPhone,
          templateCode: params.templateCode || null,
          messageBody,
          channel: isWebMode ? WhatsappChannel.WEB_FALLBACK : WhatsappChannel.CLOUD_API,
          status: metaResult.success ? WhatsappMessageStatus.SENT : WhatsappMessageStatus.FAILED,
          metaMessageId: metaResult.metaMessageId || null,
          errorMessage: errorMsgText,
          sentById: params.userId,
        },
      })
      .catch(() => {});

    // Update conversation state
    const updatedConv = await prisma.whatsAppConversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: new Date(),
        lastMessagePreview: messageBody.slice(0, 150),
        lastMessageDirection: MessageDirection.OUTBOUND,
      },
      include: { contact: true, customer: true, replacement: true, assignedStaff: true },
    });

    emitNewMessage(savedMsg, conversation.id);
    emitConversationUpdate(updatedConv, conversation.id);

    const urls = buildWhatsappUrls(recipientPhone, messageBody);

    return {
      success: metaResult.success,
      message: {
        ...savedMsg,
        whatsappWebUrl: urls.whatsappWebUrl,
      },
      error: errorMsgText || undefined,
    };
  }

  /**
   * Automatic Replacement status notification trigger
   */
  public static async sendReplacementNotification(params: {
    replacementId: number;
    triggerStatus: ReplacementStatus;
    userId?: number;
    customNote?: string;
  }): Promise<{ success: boolean; message?: any; error?: string }> {
    const replacement = await prisma.replacement.findUnique({
      where: { id: params.replacementId },
      include: {
        customer: true,
      },
    });

    if (!replacement || !replacement.customer) {
      return { success: false, error: 'Replacement or customer not found' };
    }

    const phone = normalizePhoneNumber(
      replacement.customer.whatsappNumber || replacement.customer.mobile
    );

    // Map replacement status to Meta template code
    let templateCode = 'replacement_under_process';
    if (params.triggerStatus === 'RECEIVED') {
      templateCode = 'product_received';
    } else if (params.triggerStatus === 'READY_FOR_COLLECTION') {
      templateCode = 'product_ready_for_collection';
    } else if (params.triggerStatus === 'COMPLETED' || params.triggerStatus === 'DELIVERED') {
      templateCode = 'replacement_completed';
    }

    // Ensure Contact exists
    let contact = await prisma.whatsAppContact.findUnique({
      where: { phone },
    });
    if (!contact) {
      contact = await prisma.whatsAppContact.create({
        data: {
          phone,
          name: replacement.customer.name,
          customerId: replacement.customer.id,
        },
      });
    }

    // Ensure Conversation exists
    let conv = await prisma.whatsAppConversation.findFirst({
      where: { contactId: contact.id },
    });
    if (!conv) {
      conv = await prisma.whatsAppConversation.create({
        data: {
          contactId: contact.id,
          customerId: replacement.customerId,
          replacementId: replacement.id,
          status: ConversationStatus.OPEN,
          unreadCount: 0,
          lastMessageAt: new Date(),
          lastMessageDirection: MessageDirection.OUTBOUND,
        },
      });
    }

    return this.sendMessage({
      conversationId: conv.id,
      userId: params.userId || 1,
      templateCode,
      templateParams: {
        customer_name: replacement.customer.name,
        ticket_number: replacement.ticketNumber,
        product_name: replacement.productName,
        serial_number: replacement.oldSerialNo || 'N/A',
        new_serial_number: replacement.newSerialNo || 'Available at Office',
        replacement_status: params.triggerStatus.replace(/_/g, ' '),
      },
    });
  }
}
