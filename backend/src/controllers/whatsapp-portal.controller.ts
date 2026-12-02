import { Request, Response } from 'express';
import { z } from 'zod';
import { ConversationStatus, PortalMessageType, WhatsappChannel, WhatsappMessageStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { WhatsAppCloudApiService } from '../services/whatsapp-cloud.service';
import {
  WhatsAppPortalService,
  checkServiceWindow,
  normalizePhoneNumber,
} from '../services/whatsapp-portal.service';
import { emitConversationUpdate } from '../services/socket.service';
import { WhatsAppWebSessionService } from '../services/whatsapp-web-session.service';
import { normalizeIndianPhone, buildWhatsappUrls } from '../services/whatsapp.service';

/**
 * Meta Webhook Verification (GET /api/whatsapp/webhook)
 */
export async function verifyWebhook(req: Request, res: Response) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const settings = await prisma.companySettings.findUnique({ where: { id: 1 } });
  const configuredTokens = [
    settings?.whatsappWebhookVerifyToken,
    env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
    'vkmedialine-whatsapp-webhook-token',
    'service-center-webhook-verify-token',
  ].filter(Boolean);

  if (mode === 'subscribe' && configuredTokens.includes(token as string)) {
    console.log('[Meta Webhook] Successfully verified webhook subscription with Meta!');
    return res.status(200).send(challenge);
  }

  console.warn('[Meta Webhook] Token verification failed. Provided:', token, 'Expected one of:', configuredTokens);
  return res.status(403).json({ success: false, message: 'Invalid verify token' });
}

/**
 * Meta Webhook Event Receiver (POST /api/whatsapp/webhook)
 */
export async function receiveWebhook(req: Request, res: Response) {
  try {
    // Immediate 200 OK acknowledgment to Meta within 3 seconds as required by Meta policy
    res.status(200).json({ status: 'ok' });

    // Process asynchronously in background
    await WhatsAppPortalService.processWebhookPayload(req.body);
  } catch (err) {
    console.error('[Meta Webhook] Processing error:', err);
  }
}

/**
 * List Conversations with Search, Filters, Tabs & Window Status
 */
export async function listConversations(req: Request, res: Response) {
  try {
    const {
      tab = 'all',
      search,
      labelId,
      status,
      limit = '50',
      offset = '0',
    } = req.query;

    const currentUserId = (req as any).user?.id;

    const where: any = {};

    // Tabs filter
    if (tab === 'unread') {
      where.unreadCount = { gt: 0 };
    } else if (tab === 'assigned_me') {
      where.assignedStaffId = currentUserId;
    } else if (tab === 'unassigned') {
      where.assignedStaffId = null;
    } else if (tab === 'open') {
      where.status = ConversationStatus.OPEN;
      where.isArchived = false;
    } else if (tab === 'closed') {
      where.status = ConversationStatus.CLOSED;
    } else if (tab === 'pinned') {
      where.isPinned = true;
    } else if (tab === 'archived') {
      where.isArchived = true;
    } else {
      where.isArchived = false;
    }

    if (status && Object.values(ConversationStatus).includes(status as ConversationStatus)) {
      where.status = status;
    }

    if (labelId) {
      where.labels = {
        some: { labelId: Number(labelId) },
      };
    }

    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim();
      where.OR = [
        { contact: { name: { contains: q, mode: 'insensitive' } } },
        { contact: { phone: { contains: q } } },
        { customer: { name: { contains: q, mode: 'insensitive' } } },
        { customer: { customerCode: { contains: q, mode: 'insensitive' } } },
        { replacement: { ticketNumber: { contains: q, mode: 'insensitive' } } },
        { lastMessagePreview: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [conversations, total] = await Promise.all([
      prisma.whatsAppConversation.findMany({
        where,
        include: {
          contact: true,
          customer: {
            select: {
              id: true,
              customerCode: true,
              name: true,
              mobile: true,
              email: true,
            },
          },
          replacement: {
            select: {
              id: true,
              ticketNumber: true,
              productName: true,
              status: true,
              oldSerialNo: true,
              newSerialNo: true,
            },
          },
          assignedStaff: {
            select: {
              id: true,
              fullName: true,
              username: true,
            },
          },
          labels: {
            include: {
              label: true,
            },
          },
        },
        orderBy: [{ isPinned: 'desc' }, { lastMessageAt: 'desc' }, { createdAt: 'desc' }],
        take: Number(limit),
        skip: Number(offset),
      }),
      prisma.whatsAppConversation.count({ where }),
    ]);

    // Enhance with customer service window status
    const enhanced = conversations.map((conv) => {
      const windowStatus = checkServiceWindow(conv);
      return {
        ...conv,
        serviceWindow: windowStatus,
      };
    });

    return res.json({
      success: true,
      data: enhanced,
      meta: {
        total,
        limit: Number(limit),
        offset: Number(offset),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Get Single Conversation Details & Full History
 */
export async function getConversation(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const conv = await prisma.whatsAppConversation.findUnique({
      where: { id },
      include: {
        contact: true,
        customer: {
          include: {
            replacements: {
              orderBy: { createdAt: 'desc' },
              include: { items: true },
            },
            jobCards: {
              orderBy: { registrationDate: 'desc' },
              take: 5,
            },
          },
        },
        replacement: {
          include: {
            items: true,
            assignedUser: { select: { id: true, fullName: true } },
          },
        },
        assignedStaff: {
          select: { id: true, fullName: true, username: true, email: true },
        },
        labels: {
          include: { label: true },
        },
        internalNotes: {
          include: {
            author: { select: { id: true, fullName: true, username: true } },
          },
          orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
        },
        assignments: {
          include: {
            assignedTo: { select: { id: true, fullName: true } },
            assignedBy: { select: { id: true, fullName: true } },
          },
          orderBy: { assignedAt: 'desc' },
          take: 5,
        },
      },
    });

    if (!conv) {
      return res.status(404).json({ success: false, message: 'Conversation not found' });
    }

    // Fetch messages (paginated, latest 100)
    const messages = await prisma.whatsAppMessage.findMany({
      where: { conversationId: id },
      include: {
        media: true,
        sender: { select: { id: true, fullName: true, username: true } },
        replyToMessage: {
          include: { media: true },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: 150,
    });

    const windowStatus = checkServiceWindow(conv);

    return res.json({
      success: true,
      data: {
        ...conv,
        serviceWindow: windowStatus,
        messages,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Create or Get Conversation for a Contact / Customer
 */
export async function createConversation(req: Request, res: Response) {
  try {
    const { contactId, customerId, phone, name } = req.body || {};

    let targetContactId = contactId ? Number(contactId) : null;
    let targetCustomerId = customerId ? Number(customerId) : null;

    if (!targetContactId && phone) {
      const cleanPhone = normalizePhoneNumber(phone);
      let contact = await prisma.whatsAppContact.findUnique({ where: { phone: cleanPhone } });
      if (!contact) {
        contact = await prisma.whatsAppContact.create({
          data: {
            name: name?.trim() || cleanPhone,
            phone: cleanPhone,
            customerId: targetCustomerId,
          },
        });
      }
      targetContactId = contact.id;
      if (!targetCustomerId && contact.customerId) {
        targetCustomerId = contact.customerId;
      }
    }

    if (!targetContactId) {
      return res.status(400).json({ success: false, message: 'contactId or phone is required' });
    }

    let conversation = await prisma.whatsAppConversation.findFirst({
      where: { contactId: targetContactId },
      include: {
        contact: true,
        customer: true,
        assignedStaff: { select: { id: true, fullName: true, email: true } },
        replacement: { select: { id: true, ticketNumber: true, status: true, brand: true, model: true } },
      },
    });

    if (!conversation) {
      const latestReplacement = targetCustomerId
        ? await prisma.replacement.findFirst({
            where: { customerId: targetCustomerId },
            orderBy: { createdAt: 'desc' },
          })
        : null;

      conversation = await prisma.whatsAppConversation.create({
        data: {
          contactId: targetContactId,
          customerId: targetCustomerId,
          replacementId: latestReplacement?.id || null,
          status: ConversationStatus.OPEN,
          lastMessagePreview: 'Conversation opened',
          lastMessageAt: new Date(),
          lastMessageDirection: 'OUTBOUND',
        },
        include: {
          contact: true,
          customer: true,
          assignedStaff: { select: { id: true, fullName: true, email: true } },
          replacement: { select: { id: true, ticketNumber: true, status: true, brand: true, model: true } },
        },
      });
    }

    return res.json({ success: true, data: conversation });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Send Message (Text, Media, Template)
 */
export async function sendMessage(req: Request, res: Response) {
  try {
    let conversationId = Number(req.params.id);
    const userId = (req as any).user.id;

    // Gracefully resolve if conversationId === 0 or not found
    if (!conversationId || conversationId === 0) {
      const { contactId, phone, name } = req.body || {};
      if (contactId || phone) {
        let targetContactId = contactId ? Number(contactId) : null;
        if (!targetContactId && phone) {
          const cleanPhone = normalizePhoneNumber(phone);
          const contact = await prisma.whatsAppContact.findUnique({ where: { phone: cleanPhone } });
          if (contact) targetContactId = contact.id;
        }
        if (targetContactId) {
          let conv = await prisma.whatsAppConversation.findFirst({ where: { contactId: targetContactId } });
          if (!conv) {
            conv = await prisma.whatsAppConversation.create({
              data: {
                contactId: targetContactId,
                status: ConversationStatus.OPEN,
                lastMessagePreview: req.body?.body || 'Conversation started',
                lastMessageAt: new Date(),
                lastMessageDirection: 'OUTBOUND',
              },
            });
          }
          conversationId = conv.id;
        }
      }
    }

    const schema = z.object({
      body: z.string().optional(),
      messageType: z
        .enum([
          'TEXT',
          'IMAGE',
          'VIDEO',
          'AUDIO',
          'DOCUMENT',
          'TEMPLATE',
          'QUICK_REPLY',
          'INTERACTIVE',
        ])
        .optional(),
      templateCode: z.string().optional(),
      templateParams: z.record(z.string()).optional(),
      mediaUrl: z.string().optional(),
      fileName: z.string().optional(),
      replyToMessageId: z.number().optional(),
    });

    const parsed = schema.parse(req.body);

    const result = await WhatsAppPortalService.sendMessage({
      conversationId,
      userId,
      body: parsed.body,
      messageType: parsed.messageType as PortalMessageType,
      templateCode: parsed.templateCode,
      templateParams: parsed.templateParams,
      mediaUrl: parsed.mediaUrl,
      fileName: parsed.fileName,
      replyToMessageId: parsed.replyToMessageId,
    });

    if (!result.success && !result.message) {
      return res.status(400).json({ success: false, message: result.error });
    }

    return res.json({
      success: true,
      data: result.message,
      warning: result.error,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err.message });
  }
}

/**
 * Mark Conversation as Read
 */
export async function markAsRead(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);

    const conv = await prisma.whatsAppConversation.findUnique({
      where: { id },
      include: {
        contact: true,
        messages: {
          where: { direction: 'INBOUND', status: { not: 'READ' } },
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
      },
    });

    if (!conv) {
      return res.status(404).json({ success: false, message: 'Conversation not found' });
    }

    // 1. Reset unreadCount on conversation
    const updated = await prisma.whatsAppConversation.update({
      where: { id },
      data: { unreadCount: 0 },
      include: {
        contact: true,
        customer: true,
        replacement: true,
        assignedStaff: true,
        labels: { include: { label: true } },
      },
    });

    // 2. Mark unread inbound messages as READ in database
    await prisma.whatsAppMessage.updateMany({
      where: { conversationId: id, direction: 'INBOUND', status: { not: 'READ' } },
      data: { status: 'READ', readAt: new Date() },
    });

    // 3. Send read receipts to Meta Cloud API if applicable
    const lastInbound = conv.messages[0];
    if (lastInbound?.metaMessageId) {
      WhatsAppCloudApiService.markMessageAsRead(lastInbound.metaMessageId).catch(() => {});
    }

    // 4. Send read receipt via Baileys WhatsApp Web if active
    if (conv.contact?.phone) {
      WhatsAppWebSessionService.markChatAsRead(conv.contact.phone).catch(() => {});
    }

    // 5. Emit real-time updates to all connected staff
    emitConversationUpdate(updated, id);
    const io = (global as any).io;
    emitConversationUpdate(updated, id);

    return res.json({ success: true, data: updated, message: 'Conversation marked as read' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Assign / Reassign Conversation to Staff
 */
export async function assignStaff(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const { assignedStaffId, notes } = req.body;
    const authorId = (req as any).user.id;

    const conv = await prisma.whatsAppConversation.findUnique({ where: { id } });
    if (!conv) {
      return res.status(404).json({ success: false, message: 'Conversation not found' });
    }

    const updated = await prisma.whatsAppConversation.update({
      where: { id },
      data: {
        assignedStaffId: assignedStaffId ? Number(assignedStaffId) : null,
      },
      include: {
        contact: true,
        assignedStaff: { select: { id: true, fullName: true, username: true } },
      },
    });

    if (assignedStaffId) {
      await prisma.whatsAppAssignment.create({
        data: {
          conversationId: id,
          assignedToId: Number(assignedStaffId),
          assignedById: authorId,
          notes: notes || null,
        },
      });

      await prisma.whatsAppNotification.create({
        data: {
          userId: Number(assignedStaffId),
          conversationId: id,
          title: 'Conversation Assigned',
          message: `Conversation with ${updated.contact.name} was assigned to you.`,
          type: 'ASSIGNED_TO_YOU',
        },
      });
    }

    emitConversationUpdate(updated, id);

    return res.json({ success: true, data: updated });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Toggle Pin / Archive / Status
 */
export async function updateConversationMeta(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const { isPinned, isArchived, status } = req.body;

    const data: any = {};
    if (typeof isPinned === 'boolean') data.isPinned = isPinned;
    if (typeof isArchived === 'boolean') data.isArchived = isArchived;
    if (status && Object.values(ConversationStatus).includes(status)) data.status = status;

    const updated = await prisma.whatsAppConversation.update({
      where: { id },
      data,
      include: {
        contact: true,
        customer: true,
        replacement: true,
        assignedStaff: true,
        labels: { include: { label: true } },
      },
    });

    emitConversationUpdate(updated, id);
    return res.json({ success: true, data: updated });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Link Conversation to Replacement Ticket
 */
export async function linkReplacement(req: Request, res: Response) {
  try {
    const conversationId = Number(req.params.id);
    const { replacementId } = req.body;

    const replacement = await prisma.replacement.findUnique({
      where: { id: Number(replacementId) },
    });

    if (!replacement) {
      return res.status(404).json({ success: false, message: 'Replacement ticket not found' });
    }

    const updated = await prisma.whatsAppConversation.update({
      where: { id: conversationId },
      data: {
        replacementId: replacement.id,
        customerId: replacement.customerId,
      },
      include: {
        replacement: true,
        customer: true,
      },
    });

    emitConversationUpdate(updated, conversationId);
    return res.json({ success: true, data: updated });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Add / Delete Internal Note
 */
export async function addInternalNote(req: Request, res: Response) {
  try {
    const conversationId = Number(req.params.id);
    const authorId = (req as any).user.id;
    const { note, isPinned } = req.body;

    if (!note || !note.trim()) {
      return res.status(400).json({ success: false, message: 'Note text is required' });
    }

    const created = await prisma.whatsAppInternalNote.create({
      data: {
        conversationId,
        authorId,
        note: note.trim(),
        isPinned: Boolean(isPinned),
      },
      include: {
        author: { select: { id: true, fullName: true, username: true } },
      },
    });

    return res.json({ success: true, data: created });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function deleteInternalNote(req: Request, res: Response) {
  try {
    const noteId = Number(req.params.noteId);
    await prisma.whatsAppInternalNote.delete({ where: { id: noteId } });
    return res.json({ success: true, message: 'Internal note deleted' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Manage Conversation Labels
 */
export async function addConversationLabel(req: Request, res: Response) {
  try {
    const conversationId = Number(req.params.id);
    const { labelId } = req.body;
    const authorId = (req as any).user.id;

    const label = await prisma.whatsAppLabel.findUnique({ where: { id: Number(labelId) } });
    if (!label) return res.status(404).json({ success: false, message: 'Label not found' });

    await prisma.whatsAppConversationLabel.upsert({
      where: { conversationId_labelId: { conversationId, labelId: Number(labelId) } },
      update: {},
      create: {
        conversationId,
        labelId: Number(labelId),
        assignedById: authorId,
      },
    });

    return res.json({ success: true, message: 'Label added' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function removeConversationLabel(req: Request, res: Response) {
  try {
    const conversationId = Number(req.params.id);
    const labelId = Number(req.params.labelId);

    await prisma.whatsAppConversationLabel.delete({
      where: { conversationId_labelId: { conversationId, labelId } },
    });

    return res.json({ success: true, message: 'Label removed' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Templates CRUD
 */
export async function listTemplates(_req: Request, res: Response) {
  try {
    const templates = await prisma.whatsAppTemplate.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return res.json({ success: true, data: templates });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function upsertTemplate(req: Request, res: Response) {
  try {
    const id = req.params.id ? Number(req.params.id) : undefined;
    const { code, name, category, language, headerType, headerContent, body, footer, triggerStatus, status } = req.body;

    const data: any = {
      code,
      name,
      category: category || 'UTILITY',
      language: language || 'en_US',
      headerType: headerType || null,
      headerContent: headerContent || null,
      body,
      footer: footer || null,
      triggerStatus: triggerStatus || null,
      status: status || 'APPROVED',
    };

    const saved = id
      ? await prisma.whatsAppTemplate.update({ where: { id }, data })
      : await prisma.whatsAppTemplate.create({ data });

    return res.json({ success: true, data: saved });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function deleteTemplate(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const tpl = await prisma.whatsAppTemplate.findUnique({ where: { id } });
    if (tpl?.isSystem) {
      return res.status(400).json({ success: false, message: 'System templates cannot be deleted' });
    }
    await prisma.whatsAppTemplate.delete({ where: { id } });
    return res.json({ success: true, message: 'Template deleted' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Quick Replies CRUD
 */
export async function listQuickReplies(_req: Request, res: Response) {
  try {
    const replies = await prisma.whatsAppQuickReply.findMany({
      orderBy: [{ category: 'asc' }, { usageCount: 'desc' }],
    });
    return res.json({ success: true, data: replies });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function upsertQuickReply(req: Request, res: Response) {
  try {
    const id = req.params.id ? Number(req.params.id) : undefined;
    const authorId = (req as any).user.id;
    const { shortcut, title, category, content, variables } = req.body;

    const data: any = {
      shortcut: shortcut.startsWith('/') ? shortcut : `/${shortcut}`,
      title,
      category: category || 'General',
      content,
      variables: variables || [],
      createdById: authorId,
    };

    const saved = id
      ? await prisma.whatsAppQuickReply.update({ where: { id }, data })
      : await prisma.whatsAppQuickReply.create({ data });

    return res.json({ success: true, data: saved });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function deleteQuickReply(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    await prisma.whatsAppQuickReply.delete({ where: { id } });
    return res.json({ success: true, message: 'Quick reply deleted' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Labels List
 */
export async function listLabels(_req: Request, res: Response) {
  try {
    const labels = await prisma.whatsAppLabel.findMany({
      orderBy: { name: 'asc' },
    });
    return res.json({ success: true, data: labels });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Contacts Directory & CSV Import
 */
export async function listContacts(req: Request, res: Response) {
  try {
    const { search, limit = '50', offset = '0' } = req.query;
    const where: any = {};

    if (search && typeof search === 'string') {
      const q = search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
        { customer: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [contacts, total] = await Promise.all([
      prisma.whatsAppContact.findMany({
        where,
        include: {
          customer: {
            select: { id: true, customerCode: true, name: true, mobile: true, email: true },
          },
          conversations: {
            take: 1,
            orderBy: { lastMessageAt: 'desc' },
          },
        },
        take: Number(limit),
        skip: Number(offset),
        orderBy: { name: 'asc' },
      }),
      prisma.whatsAppContact.count({ where }),
    ]);

    return res.json({ success: true, data: contacts, meta: { total } });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function createContact(req: Request, res: Response) {
  try {
    const { name, phone, notes, customerId } = req.body;
    if (!name || !phone) {
      return res.status(400).json({ success: false, message: 'Name and phone are required' });
    }

    const normalized = normalizePhoneNumber(phone);
    const existing = await prisma.whatsAppContact.findUnique({ where: { phone: normalized } });
    if (existing) {
      // Gracefully return existing contact with 200 OK
      if (customerId && !existing.customerId) {
        const updated = await prisma.whatsAppContact.update({
          where: { id: existing.id },
          data: { customerId: Number(customerId), name: name.trim() || existing.name },
        });
        return res.json({ success: true, data: updated, message: 'Existing contact updated' });
      }
      return res.json({ success: true, data: existing, message: 'Contact found' });
    }

    const contact = await prisma.whatsAppContact.create({
      data: {
        name: name.trim(),
        phone: normalized,
        notes: notes || null,
        customerId: customerId ? Number(customerId) : null,
      },
    });

    return res.json({ success: true, data: contact });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function convertContactToCustomer(req: Request, res: Response) {
  try {
    const contactId = Number(req.params.id);
    const { email, address, companyName, gstNumber } = req.body;

    const contact = await prisma.whatsAppContact.findUnique({ where: { id: contactId } });
    if (!contact) return res.status(404).json({ success: false, message: 'Contact not found' });
    if (contact.customerId) {
      return res.status(400).json({ success: false, message: 'Contact is already linked to a Customer' });
    }

    // Generate Customer Code CUST-xxxxx
    const count = await prisma.customer.count();
    const customerCode = `CUST-${String(count + 1).padStart(5, '0')}`;

    const customer = await prisma.customer.create({
      data: {
        customerCode,
        name: contact.name,
        mobile: contact.phone.slice(-10),
        whatsappNumber: contact.phone,
        email: email || null,
        address: address || null,
        companyName: companyName || null,
        gstNumber: gstNumber || null,
      },
    });

    // Link contact & any conversation
    await prisma.whatsAppContact.update({
      where: { id: contactId },
      data: { customerId: customer.id },
    });

    await prisma.whatsAppConversation.updateMany({
      where: { contactId },
      data: { customerId: customer.id },
    });

    return res.json({ success: true, data: customer });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * WhatsApp Reports & Analytics
 */
export async function getReports(req: Request, res: Response) {
  try {
    const { startDate, endDate } = req.query;

    const dateFilter: any = {};
    if (startDate) {
      dateFilter.gte = new Date(String(startDate));
    }
    if (endDate) {
      dateFilter.lte = new Date(String(endDate));
    }

    const msgWhere = dateFilter.gte || dateFilter.lte ? { createdAt: dateFilter } : {};

    const [
      totalIncoming,
      totalOutgoing,
      sentCount,
      deliveredCount,
      readCount,
      failedCount,
      openConversations,
      closedConversations,
      unassignedConversations,
      replacementConversations,
      staffStats,
    ] = await Promise.all([
      prisma.whatsAppMessage.count({ where: { ...msgWhere, direction: 'INBOUND' } }),
      prisma.whatsAppMessage.count({ where: { ...msgWhere, direction: 'OUTBOUND' } }),
      prisma.whatsAppMessage.count({ where: { ...msgWhere, status: 'SENT' } }),
      prisma.whatsAppMessage.count({ where: { ...msgWhere, status: 'DELIVERED' } }),
      prisma.whatsAppMessage.count({ where: { ...msgWhere, status: 'READ' } }),
      prisma.whatsAppMessage.count({ where: { ...msgWhere, status: 'FAILED' } }),
      prisma.whatsAppConversation.count({ where: { status: 'OPEN' } }),
      prisma.whatsAppConversation.count({ where: { status: 'CLOSED' } }),
      prisma.whatsAppConversation.count({ where: { assignedStaffId: null } }),
      prisma.whatsAppConversation.count({ where: { replacementId: { not: null } } }),
      prisma.user.findMany({
        where: { isActive: true },
        select: {
          id: true,
          fullName: true,
          username: true,
          assignedConversations: {
            select: { id: true, status: true },
          },
        },
      }),
    ]);

    const staffBreakdown = staffStats.map((s) => ({
      userId: s.id,
      name: s.fullName,
      totalAssigned: s.assignedConversations.length,
      open: s.assignedConversations.filter((c) => c.status === 'OPEN').length,
      closed: s.assignedConversations.filter((c) => c.status === 'CLOSED').length,
    }));

    return res.json({
      success: true,
      data: {
        summary: {
          totalIncoming,
          totalOutgoing,
          totalMessages: totalIncoming + totalOutgoing,
          deliveryFunnel: {
            sent: sentCount,
            delivered: deliveredCount,
            read: readCount,
            failed: failedCount,
          },
          conversations: {
            open: openConversations,
            closed: closedConversations,
            unassigned: unassignedConversations,
            replacementRelated: replacementConversations,
          },
        },
        staffBreakdown,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Settings & Meta Cloud API Configuration
 */
export async function getSettings(_req: Request, res: Response) {
  try {
    const creds = await WhatsAppCloudApiService.getCredentials();
    const account = await prisma.whatsAppAccount.findFirst({ where: { isActive: true } });
    const settings = await prisma.companySettings.findUnique({ where: { id: 1 } });

    return res.json({
      success: true,
      data: {
        metaAppId: creds.metaAppId,
        wabaId: creds.businessAccountId,
        phoneNumberId: creds.phoneNumberId,
        displayPhoneNumber: account?.displayPhoneNumber || '+91 98765 43210',
        businessDisplayName: creds.displayName,
        apiVersion: creds.apiVersion,
        webhookVerifyToken: settings?.whatsappWebhookVerifyToken || 'vkmedialine-whatsapp-webhook-token',
        webhookCallbackUrl: `${env.FRONTEND_URL.replace(/:\d+$/, '')}:${env.PORT}/api/whatsapp/webhook`,
        isConfigured: creds.isConfigured,
        hasAccessToken: Boolean(creds.accessToken),
        coexistenceEnabled: account?.coexistenceEnabled || false,
        embeddedSignupEnabled: account?.embeddedSignupEnabled || false,
        qualityRating: account?.qualityRating || 'GREEN',
        messagingLimit: account?.messagingLimit || 'TIER_1K',
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function updateSettings(req: Request, res: Response) {
  try {
    const {
      metaAppId,
      wabaId,
      phoneNumberId,
      accessToken,
      businessDisplayName,
      apiVersion,
      webhookVerifyToken,
      displayPhoneNumber,
      coexistenceEnabled,
    } = req.body;

    const data: any = {};
    if (metaAppId !== undefined) data.metaAppId = metaAppId;
    if (wabaId !== undefined) data.wabaId = wabaId;
    if (phoneNumberId !== undefined) data.phoneNumberId = phoneNumberId;
    if (businessDisplayName !== undefined) data.businessDisplayName = businessDisplayName;
    if (apiVersion !== undefined) data.apiVersion = apiVersion;
    if (webhookVerifyToken !== undefined) data.webhookVerifyToken = webhookVerifyToken;
    if (displayPhoneNumber !== undefined) data.displayPhoneNumber = displayPhoneNumber;
    if (coexistenceEnabled !== undefined) data.coexistenceEnabled = Boolean(coexistenceEnabled);
    if (accessToken) {
      data.permanentAccessTokenEncrypted = accessToken; // In production, encrypt using encryptText()
    }

    await prisma.whatsAppAccount.upsert({
      where: { id: 1 },
      update: data,
      create: { id: 1, ...data },
    });

    await prisma.companySettings.update({
      where: { id: 1 },
      data: {
        ...(metaAppId !== undefined && { metaAppId }),
        ...(wabaId !== undefined && { whatsappBusinessAccountId: wabaId }),
        ...(phoneNumberId !== undefined && { whatsappPhoneNumberId: phoneNumberId }),
        ...(businessDisplayName !== undefined && { whatsappDisplayName: businessDisplayName }),
        ...(apiVersion !== undefined && { whatsappApiVersion: apiVersion }),
        ...(webhookVerifyToken !== undefined && { whatsappWebhookVerifyToken: webhookVerifyToken }),
        ...(accessToken && { whatsappAccessTokenEncrypted: accessToken }),
      },
    });

    return res.json({ success: true, message: 'WhatsApp Portal settings updated successfully' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function testConnection(_req: Request, res: Response) {
  try {
    const result = await WhatsAppCloudApiService.testConnection();
    return res.json({ success: result.success, data: result });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

export async function getWebhookLogs(_req: Request, res: Response) {
  try {
    const logs = await prisma.whatsAppWebhookEvent.findMany({
      orderBy: { receivedAt: 'desc' },
      take: 50,
    });
    return res.json({ success: true, data: logs });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Get WhatsApp Web QR/Session Status
 */
export async function getSessionStatus(_req: Request, res: Response) {
  try {
    const session = await WhatsAppWebSessionService.getSessionState();
    return res.json({ success: true, data: session });
  } catch (err: any) {
    console.error('[WhatsAppPortal] getSessionStatus error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Start/Refresh QR Code Session
 */
export async function startQrSession(req: Request, res: Response) {
  try {
    const phone = req.body?.phone || (req.query?.phone as string);
    const session = await WhatsAppWebSessionService.startQrSession(phone);
    return res.json({ success: true, data: session });
  } catch (err: any) {
    console.error('[WhatsAppPortal] startQrSession error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Confirm Linking Session (Simulated or Phone Scan Callback)
 */
export async function confirmLinkSession(req: Request, res: Response) {
  try {
    const { phone, displayName } = req.body || {};
    const session = await WhatsAppWebSessionService.confirmLinkSession({ phone, displayName });
    return res.json({ success: true, data: session, message: 'WhatsApp Web linked successfully!' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Disconnect WhatsApp Web Session
 */
export async function disconnectSession(_req: Request, res: Response) {
  try {
    const session = await WhatsAppWebSessionService.disconnectSession();
    return res.json({ success: true, data: session, message: 'WhatsApp Web session disconnected' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * Send Test WhatsApp Web Message
 */
export async function sendTestWebMessage(req: Request, res: Response) {
  try {
    const { phone, message } = req.body || {};
    if (!phone) {
      return res.status(400).json({ success: false, message: 'Recipient phone number is required' });
    }
    const cleanPhone = normalizeIndianPhone(phone);
    const text = message || 'Hello from VK Medialine Service Center (WhatsApp Web QR Session)!';
    const urls = buildWhatsappUrls(cleanPhone, text);

    const qrResult = await WhatsAppWebSessionService.sendTextMessage(cleanPhone, text);

    await prisma.whatsappMessage
      .create({
        data: {
          recipientPhone: cleanPhone,
          templateCode: 'TEST_MESSAGE',
          messageBody: text,
          channel: WhatsappChannel.WEB_FALLBACK,
          status: qrResult.success ? WhatsappMessageStatus.SENT : WhatsappMessageStatus.FAILED,
          metaMessageId: qrResult.metaMessageId ?? null,
          errorMessage: qrResult.error ?? null,
          sentById: (req as any).user?.id ?? null,
        },
      })
      .catch(() => {});

    if (!qrResult.success) {
      return res.status(400).json({
        success: false,
        message: qrResult.error || 'WhatsApp Web QR session is not connected. Please scan the QR code first.',
        data: {
          recipientPhone: cleanPhone,
          messageBody: text,
          whatsappWebUrl: urls.whatsappWebUrl,
          whatsappAppUrl: urls.whatsappAppUrl,
          waMeUrl: urls.waMeUrl,
        },
      });
    }

    return res.json({
      success: true,
      message: 'Test WhatsApp message sent via WhatsApp Web QR session!',
      data: {
        recipientPhone: cleanPhone,
        messageBody: text,
        metaMessageId: qrResult.metaMessageId,
        sentViaQrSession: true,
        whatsappWebUrl: urls.whatsappWebUrl,
        whatsappAppUrl: urls.whatsappAppUrl,
        waMeUrl: urls.waMeUrl,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
}
