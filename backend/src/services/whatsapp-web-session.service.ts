import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  WASocket,
  fetchLatestWaWebVersion,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import { prisma } from '../config/prisma';
import { generateQRDataUrl } from '../utils/qr';
import { getSocketServer } from './socket.service';
import { normalizeIndianPhone } from './whatsapp.service';
import { ConversationStatus, PortalMessageType, MessageDirection } from '@prisma/client';

export type WhatsAppSessionStatus = 'DISCONNECTED' | 'SCAN_QR_CODE' | 'CONNECTED';

export interface WhatsAppWebSessionState {
  status: WhatsAppSessionStatus;
  qrCode: string | null;
  qrSvg: string | null;
  pairingCode?: string | null;
  expiresAt: string | null;
  ttlSeconds: number;
  phone: string | null;
  displayName: string | null;
  platform: string;
  battery: number;
  connectedAt: string | null;
  deliveryMode: string;
}

function resolveSessionDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../.wa_session'),
    path.resolve(process.cwd(), 'backend', '.wa_session'),
    path.resolve(process.cwd(), '.wa_session'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

const SESSION_DIR = resolveSessionDir();

class WhatsAppWebSessionManager {
  private sock: WASocket | null = null;
  private status: WhatsAppSessionStatus = 'DISCONNECTED';
  private qrRaw: string | null = null;
  private qrSvgDataUrl: string | null = null;
  private pairingCode: string | null = null;
  private expiresAt: Date | null = null;
  private connectedPhone: string | null = null;
  private connectedName: string | null = 'VK Medialine Support';
  private connectedAt: Date | null = null;
  private isInitialized = false;
  private isConnecting = false;
  private isSocketOpen = false;
  private consecutiveFailures = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private cachedWaVersion: { version: [number, number, number]; fetchedAt: number } | null = null;

  private async resolveWaVersion(): Promise<[number, number, number] | undefined> {
    const now = Date.now();
    if (this.cachedWaVersion && now - this.cachedWaVersion.fetchedAt < 6 * 60 * 60 * 1000) {
      return this.cachedWaVersion.version;
    }
    try {
      const waWeb = await fetchLatestWaWebVersion();
      if (waWeb?.isLatest && Array.isArray(waWeb.version)) {
        const ver = waWeb.version as [number, number, number];
        this.cachedWaVersion = { version: ver, fetchedAt: now };
        return ver;
      }
      const baileysVer = await fetchLatestBaileysVersion();
      if (baileysVer?.isLatest && Array.isArray(baileysVer.version)) {
        const ver = baileysVer.version as [number, number, number];
        this.cachedWaVersion = { version: ver, fetchedAt: now };
        return ver;
      }
    } catch {
      // Fallback to Baileys bundled default
    }
    return undefined;
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private hasStoredPairedCreds(): boolean {
    const credsPath = path.join(SESSION_DIR, 'creds.json');
    if (!fs.existsSync(credsPath)) return false;
    try {
      const parsed = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
      return Boolean(parsed?.me?.id);
    } catch {
      return false;
    }
  }

  public async initialize(): Promise<void> {
    await this.ensureInitialized();
  }

  private async ensureInitialized() {
    if (this.isInitialized) return;
    this.isInitialized = true;

    try {
      const pairedCredsExist = this.hasStoredPairedCreds();
      let settings: any = null;
      try {
        settings = await prisma.companySettings.findUnique({ where: { id: 1 } });
      } catch (err) {
        console.warn('[WhatsAppWeb] Settings not ready during ensureInitialized:', err);
      }

      if (pairedCredsExist) {
        this.status = 'CONNECTED';
        this.connectedPhone = settings?.whatsappConnectedPhone || null;
        this.connectedName = settings?.whatsappConnectedName || 'VK Medialine Support';
        this.connectedAt = settings?.whatsappLastActiveAt || new Date();

        console.log('[WhatsAppWeb] Found stored credentials in', SESSION_DIR, '- connecting...');
        this.initBaileys().catch((err) => {
          console.error('[WhatsAppWeb] Failed to restore session on startup:', err);
        });
      } else {
        this.status = 'DISCONNECTED';
        if (settings?.whatsappSessionStatus === 'CONNECTED') {
          prisma.companySettings
            .update({
              where: { id: 1 },
              data: { whatsappSessionStatus: 'DISCONNECTED', whatsappConnectedPhone: null },
            })
            .catch(() => {});
        }
      }
    } catch (err) {
      console.error('[WhatsAppWeb] Failed to read stored session state:', err);
    }
  }

  private async initBaileys(phoneForPairing?: string): Promise<void> {
    if (this.isConnecting) return;
    this.clearReconnectTimer();
    this.isConnecting = true;
    this.isSocketOpen = false;

    try {
      if (!fs.existsSync(SESSION_DIR)) {
        fs.mkdirSync(SESSION_DIR, { recursive: true });
      }

      const [{ state, saveCreds }, version] = await Promise.all([
        useMultiFileAuthState(SESSION_DIR),
        this.resolveWaVersion(),
      ]);

      this.sock = makeWASocket({
        auth: state,
        ...(version ? { version } : {}),
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: ['VK Medialine Service Desk', 'Chrome', '120.0.0.0'],
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 30000,
      });

      this.sock.ev.on('creds.update', saveCreds);

      this.sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          this.isConnecting = false;
          this.isSocketOpen = false;
          this.consecutiveFailures = 0;
          this.qrRaw = qr;
          this.status = 'SCAN_QR_CODE';
          this.expiresAt = new Date(Date.now() + 35 * 1000);
          this.qrSvgDataUrl = await generateQRDataUrl(qr, 8, 3);

          const io = getSocketServer();
          if (io) {
            io.to('staff:all').emit('whatsapp:qr_updated', {
              status: this.status,
              qrCode: this.qrRaw,
              qrSvg: this.qrSvgDataUrl,
              pairingCode: this.pairingCode,
              expiresAt: this.expiresAt.toISOString(),
              ttlSeconds: 35,
              phone: this.connectedPhone,
              displayName: this.connectedName,
              deliveryMode: 'WHATSAPP_WEB',
            });
          }
        }

        if (connection === 'open') {
          this.status = 'CONNECTED';
          this.isConnecting = false;
          this.isSocketOpen = true;
          this.consecutiveFailures = 0;
          this.qrRaw = null;
          this.qrSvgDataUrl = null;
          this.pairingCode = null;
          this.expiresAt = null;

          const rawId = this.sock?.user?.id || '';
          const cleanedPhone = rawId ? rawId.split(':')[0].split('@')[0] : '919408488759';
          this.connectedPhone = cleanedPhone.startsWith('+') ? cleanedPhone : `+${cleanedPhone}`;
          this.connectedName = this.sock?.user?.name || 'VKM';
          this.connectedAt = new Date();

          console.log(`[WhatsAppWeb] Connection opened! Connected as ${this.connectedPhone} (${this.connectedName})`);

          try {
            await prisma.companySettings.upsert({
              where: { id: 1 },
              create: {
                id: 1,
                whatsappSessionStatus: 'CONNECTED',
                whatsappConnectedPhone: this.connectedPhone,
                whatsappConnectedName: this.connectedName,
                whatsappDeliveryMode: 'WHATSAPP_WEB',
                whatsappEnabled: true,
                whatsappLastActiveAt: this.connectedAt,
              },
              update: {
                whatsappSessionStatus: 'CONNECTED',
                whatsappConnectedPhone: this.connectedPhone,
                whatsappConnectedName: this.connectedName,
                whatsappDeliveryMode: 'WHATSAPP_WEB',
                whatsappEnabled: true,
                whatsappLastActiveAt: this.connectedAt,
              },
            });
          } catch (dbErr) {
            console.warn('[WhatsAppWeb] Could not update companySettings on open:', dbErr);
          }

          const connectedState = await this.getSessionState();
          const io = getSocketServer();
          if (io) {
            io.to('staff:all').emit('whatsapp:session_connected', connectedState);
          }
        }

        if (connection === 'close') {
          this.isConnecting = false;
          this.isSocketOpen = false;
          const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
          const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
          console.log(`[WhatsAppWeb] Connection closed (code: ${statusCode}, shouldReconnect: ${shouldReconnect})`);

          if (statusCode === DisconnectReason.loggedOut) {
            this.clearReconnectTimer();
            this.consecutiveFailures = 0;
            this.status = 'DISCONNECTED';
            this.sock = null;
            this.qrRaw = null;
            this.qrSvgDataUrl = null;
            this.pairingCode = null;
            this.connectedPhone = null;

            await prisma.companySettings.update({
              where: { id: 1 },
              data: {
                whatsappSessionStatus: 'DISCONNECTED',
                whatsappConnectedPhone: null,
              },
            }).catch(() => {});

            try {
              fs.rmSync(SESSION_DIR, { recursive: true, force: true });
            } catch {}

            const io = getSocketServer();
            if (io) {
              io.to('staff:all').emit('whatsapp:session_disconnected', { status: 'DISCONNECTED' });
            }
          } else if (shouldReconnect && this.consecutiveFailures < 5) {
            this.sock = null;
            this.consecutiveFailures += 1;
            const delayMs = Math.min(3000 * this.consecutiveFailures, 15000);
            this.clearReconnectTimer();
            this.reconnectTimer = setTimeout(() => {
              this.initBaileys().catch((e) => console.error('[WhatsAppWeb] Auto-reconnect failed:', e));
            }, delayMs);
          } else if (this.consecutiveFailures >= 5) {
            this.sock = null;
            this.status = 'DISCONNECTED';
            console.warn('[WhatsAppWeb] Reconnect paused after consecutive failures. Scan QR in Settings → WhatsApp to reconnect.');
          }
        }
      });

      // Handle incoming and synced messages from WhatsApp Multi-Device
      this.sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify' && type !== 'append') return;

        for (const msg of messages) {
          if (!msg.message) continue;

          try {
            const senderJid = msg.key.remoteJid || '';
            if (
              !senderJid ||
              senderJid.endsWith('@g.us') ||
              senderJid.endsWith('@newsletter') ||
              senderJid.endsWith('@broadcast') ||
              senderJid === 'status@broadcast'
            ) {
              continue; // Skip group chats, newsletters/channels, and status broadcasts
            }

            let cleanPhone = '';
            const [userPart, domainPart] = senderJid.split('@');
            const cleanUser = userPart.split(':')[0];

            if (domainPart === 'lid') {
              // Resolve WhatsApp LID to actual phone number using Baileys reverse mapping
              const mappingFile = path.join(SESSION_DIR, `lid-mapping-${cleanUser}_reverse.json`);
              if (fs.existsSync(mappingFile)) {
                try {
                  const mapped = JSON.parse(fs.readFileSync(mappingFile, 'utf8').trim());
                  if (mapped && typeof mapped === 'string') {
                    cleanPhone = normalizeIndianPhone(mapped);
                  }
                } catch {}
              }
              // Fallback: match existing contact by pushName if reverse mapping is not generated yet
              if (!cleanPhone && msg.pushName) {
                const existingByName = await prisma.whatsAppContact.findFirst({
                  where: { name: msg.pushName, phone: { not: '' } },
                });
                if (existingByName) {
                  cleanPhone = existingByName.phone;
                }
              }
            }

            if (!cleanPhone) {
              cleanPhone = normalizeIndianPhone(cleanUser);
            }

            // Require valid phone number (at least 10 digits)
            if (!cleanPhone || cleanPhone.length < 10) {
              continue;
            }

            const textBody =
              msg.message.conversation ||
              msg.message.extendedTextMessage?.text ||
              msg.message.imageMessage?.caption ||
              msg.message.videoMessage?.caption ||
              msg.message.documentMessage?.fileName ||
              (msg.message.imageMessage ? '[Image]' :
               msg.message.documentMessage ? '[Document]' :
               msg.message.audioMessage ? '[Audio]' :
               msg.message.videoMessage ? '[Video]' : '[WhatsApp Message]');

            const isFromMe = Boolean(msg.key.fromMe);
            const direction = isFromMe ? MessageDirection.OUTBOUND : MessageDirection.INBOUND;
            const contactName = msg.pushName || cleanPhone;

            // 1. Get or create contact
            let contact = await prisma.whatsAppContact.findUnique({
              where: { phone: cleanPhone },
            });
            if (!contact) {
              contact = await prisma.whatsAppContact.create({
                data: {
                  phone: cleanPhone,
                  name: contactName,
                },
              });
            }

            // 2. Get or create conversation
            let conv = await prisma.whatsAppConversation.findFirst({
              where: { contactId: contact.id },
            });
            if (!conv) {
              conv = await prisma.whatsAppConversation.create({
                data: {
                  contactId: contact.id,
                  customerId: contact.customerId,
                  status: ConversationStatus.OPEN,
                  lastMessagePreview: textBody,
                  lastMessageAt: new Date(),
                  lastMessageDirection: direction,
                  ...(direction === 'INBOUND' ? {
                    lastCustomerMessageAt: new Date(),
                    serviceWindowExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
                    unreadCount: 1,
                  } : {}),
                },
              });
            } else {
              await prisma.whatsAppConversation.update({
                where: { id: conv.id },
                data: {
                  lastMessagePreview: textBody,
                  lastMessageAt: new Date(),
                  lastMessageDirection: direction,
                  status: ConversationStatus.OPEN,
                  ...(direction === 'INBOUND' ? {
                    lastCustomerMessageAt: new Date(),
                    serviceWindowExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
                    unreadCount: { increment: 1 },
                  } : {}),
                },
              });
            }

            // 3. Deduplication check
            const metaId = msg.key.id || `baileys-${Date.now()}`;
            const existingMsg = await prisma.whatsAppMessage.findFirst({
              where: { metaMessageId: metaId },
            });
            if (existingMsg) continue;

            // 4. Save message
            const savedMsg = await prisma.whatsAppMessage.create({
              data: {
                conversationId: conv.id,
                customerId: conv.customerId,
                replacementId: conv.replacementId,
                direction,
                messageType: PortalMessageType.TEXT,
                body: textBody,
                status: 'DELIVERED',
                metaMessageId: metaId,
                sentAt: new Date(),
              },
            });

            console.log(`[WhatsAppWeb] Processed message: direction=${direction}, phone=${cleanPhone}, body="${textBody.slice(0, 40)}"`);

            // 5. Emit live updates to frontend
            const io = getSocketServer();
            if (io) {
              io.to(`conversation:${conv.id}`).emit('whatsapp:new_message', savedMsg);
              io.to('staff:all').emit('whatsapp:new_message', savedMsg);
              io.to('staff:all').emit('whatsapp:conversation_updated', {
                conversationId: conv.id,
                lastMessage: textBody,
                timestamp: new Date().toISOString(),
              });
            }
          } catch (err) {
            console.error('[WhatsAppWeb] Failed to process message in upsert:', err);
          }
        }
      });

      // If user provided a phone number for phone-code pairing:
      if (phoneForPairing) {
        const cleanPhone = phoneForPairing.replace(/[^0-9]/g, '');
        if (cleanPhone.length >= 10 && !this.sock.authState.creds.registered) {
          try {
            await new Promise((res) => setTimeout(res, 1500));
            const code = await this.sock.requestPairingCode(cleanPhone);
            this.pairingCode = code;
            this.status = 'SCAN_QR_CODE';
            this.expiresAt = new Date(Date.now() + 60 * 1000);

            const io = getSocketServer();
            if (io) {
              io.to('staff:all').emit('whatsapp:qr_updated', {
                status: this.status,
                pairingCode: this.pairingCode,
                expiresAt: this.expiresAt.toISOString(),
                ttlSeconds: 60,
                deliveryMode: 'WHATSAPP_WEB',
              });
            }
          } catch (err: any) {
            console.error('[WhatsAppWeb] Failed to request pairing code:', err.message);
          }
        }
      }
    } catch (err) {
      this.isConnecting = false;
      console.error('[WhatsAppWeb] Failed to initialize Baileys:', err);
    }
  }

  public async getSessionState(): Promise<WhatsAppWebSessionState> {
    await this.ensureInitialized();

    const now = Date.now();
    let ttlSeconds = 0;
    if (this.status === 'SCAN_QR_CODE' && this.expiresAt) {
      ttlSeconds = Math.max(0, Math.floor((this.expiresAt.getTime() - now) / 1000));
    }

    let settings: any = null;
    try {
      settings = await prisma.companySettings.findUnique({ where: { id: 1 } });
    } catch (err) {
      console.warn('[WhatsAppWeb] Could not query companySettings in getSessionState:', err);
    }

    return {
      status: this.status,
      qrCode: this.qrRaw,
      qrSvg: this.qrSvgDataUrl,
      pairingCode: this.pairingCode,
      expiresAt: this.expiresAt?.toISOString() || null,
      ttlSeconds,
      phone: this.connectedPhone,
      displayName: this.connectedName,
      platform: 'WhatsApp Web (Multi-Device)',
      battery: 89,
      connectedAt: this.connectedAt?.toISOString() || null,
      deliveryMode: settings?.whatsappDeliveryMode || 'WHATSAPP_WEB',
    };
  }

  public async startQrSession(phoneForPairing?: string): Promise<WhatsAppWebSessionState> {
    await this.ensureInitialized();
    this.clearReconnectTimer();
    this.consecutiveFailures = 0;

    // Close previous non-connected socket before starting fresh QR pairing
    if (this.sock && this.status !== 'CONNECTED') {
      try {
        this.sock.end(undefined);
        this.sock = null;
      } catch {}
      this.isConnecting = false;
      this.isSocketOpen = false;
    }

    // If stored credentials are incomplete/unpaired, clear them so WhatsApp issues a fresh QR/code
    if (!this.hasStoredPairedCreds() && fs.existsSync(SESSION_DIR)) {
      try {
        fs.rmSync(SESSION_DIR, { recursive: true, force: true });
      } catch {}
    }

    this.qrRaw = null;
    this.qrSvgDataUrl = null;
    this.pairingCode = null;
    this.status = 'SCAN_QR_CODE';
    this.expiresAt = new Date(Date.now() + 45 * 1000);

    await this.initBaileys(phoneForPairing);

    let checks = 0;
    const waitCondition = () =>
      phoneForPairing ? Boolean(this.pairingCode) : Boolean(this.qrSvgDataUrl);
    while (!waitCondition() && checks < 50) {
      await new Promise((res) => setTimeout(res, 100));
      checks++;
    }

    if (!this.qrSvgDataUrl && this.qrRaw) {
      this.qrSvgDataUrl = await generateQRDataUrl(this.qrRaw, 8, 3);
    }

    return await this.getSessionState();
  }

  public async confirmLinkSession(params?: {
    phone?: string;
    displayName?: string;
  }): Promise<WhatsAppWebSessionState> {
    await this.ensureInitialized();

    const phone = params?.phone?.trim() || '+91 94084 88759';
    const displayName = params?.displayName?.trim() || 'VKM';

    this.status = 'CONNECTED';
    this.qrRaw = null;
    this.qrSvgDataUrl = null;
    this.pairingCode = null;
    this.expiresAt = null;
    this.connectedPhone = phone;
    this.connectedName = displayName;
    this.connectedAt = new Date();

    try {
      await prisma.companySettings.upsert({
        where: { id: 1 },
        create: {
          id: 1,
          whatsappSessionStatus: 'CONNECTED',
          whatsappConnectedPhone: phone,
          whatsappConnectedName: displayName,
          whatsappDeliveryMode: 'WHATSAPP_WEB',
          whatsappEnabled: true,
          whatsappLastActiveAt: this.connectedAt,
        },
        update: {
          whatsappSessionStatus: 'CONNECTED',
          whatsappConnectedPhone: phone,
          whatsappConnectedName: displayName,
          whatsappDeliveryMode: 'WHATSAPP_WEB',
          whatsappEnabled: true,
          whatsappLastActiveAt: this.connectedAt,
        },
      });
    } catch (e) {
      console.warn('[WhatsAppWeb] Failed to upsert companySettings in confirmLinkSession:', e);
    }

    const state = await this.getSessionState();
    const io = getSocketServer();
    if (io) {
      io.to('staff:all').emit('whatsapp:session_connected', state);
    }

    return state;
  }

  private async ensureConnectedSocket(): Promise<{ sock: WASocket | null; error?: string }> {
    await this.ensureInitialized();

    if (!this.isSocketOpen && this.hasStoredPairedCreds()) {
      if (!this.isConnecting) {
        this.initBaileys().catch((e) =>
          console.error('[WhatsAppWeb] Socket restore failed:', e?.message || e)
        );
      }
      let retries = 0;
      while (!this.isSocketOpen && retries < 80) {
        await new Promise((r) => setTimeout(r, 100));
        retries++;
      }
    }

    if (!this.sock || !this.isSocketOpen) {
      return {
        sock: null,
        error: 'WhatsApp Web QR session is not connected. Open Settings → WhatsApp to scan QR code.',
      };
    }

    return { sock: this.sock };
  }

  public async sendTextMessage(phone: string, text: string): Promise<{ success: boolean; metaMessageId?: string; error?: string }> {
    try {
      const { sock, error } = await this.ensureConnectedSocket();
      if (!sock) {
        return { success: false, error };
      }

      const normalized = normalizeIndianPhone(phone);
      const jid = `${normalized}@s.whatsapp.net`;

      const sent = await sock.sendMessage(jid, { text });
      const msgId = sent?.key?.id || `wa-${Date.now()}`;
      console.log(`[WhatsAppWeb] Outbound message sent via QR session to ${jid}, id: ${msgId}`);

      return { success: true, metaMessageId: msgId };
    } catch (err: any) {
      console.error('[WhatsAppWeb] Failed to send message via Baileys:', err.message);
      return { success: false, error: err.message };
    }
  }

  public async sendMediaMessage(
    phone: string,
    media: { url: string; fileName?: string; caption?: string }
  ): Promise<{ success: boolean; metaMessageId?: string; error?: string }> {
    try {
      const { sock, error } = await this.ensureConnectedSocket();
      if (!sock) {
        return { success: false, error };
      }

      const normalized = normalizeIndianPhone(phone);
      const jid = `${normalized}@s.whatsapp.net`;

      const isPdf = media.url.toLowerCase().endsWith('.pdf') || (media.fileName && media.fileName.toLowerCase().endsWith('.pdf'));
      const isImg = media.url.match(/\.(jpg|jpeg|png|webp)$/i);
      const isVid = media.url.match(/\.(mp4|3gp)$/i);
      const isAud = media.url.match(/\.(mp3|ogg|m4a|aac)$/i);

      let sent: any;
      if (isImg) {
        sent = await sock.sendMessage(jid, { image: { url: media.url }, caption: media.caption });
      } else if (isVid) {
        sent = await sock.sendMessage(jid, { video: { url: media.url }, caption: media.caption });
      } else if (isAud) {
        sent = await sock.sendMessage(jid, { audio: { url: media.url }, mimetype: 'audio/mp4' });
      } else {
        sent = await sock.sendMessage(jid, {
          document: { url: media.url },
          mimetype: isPdf ? 'application/pdf' : 'application/octet-stream',
          fileName: media.fileName || 'document.pdf',
          caption: media.caption,
        });
      }

      const msgId = sent?.key?.id || `wa-${Date.now()}`;
      return { success: true, metaMessageId: msgId };
    } catch (err: any) {
      console.error('[WhatsAppWeb] Failed to send media via Baileys:', err.message);
      return { success: false, error: err.message };
    }
  }

  public async disconnectSession(): Promise<WhatsAppWebSessionState> {
    await this.ensureInitialized();
    this.clearReconnectTimer();
    this.consecutiveFailures = 0;
    this.isConnecting = false;
    this.isSocketOpen = false;

    this.status = 'DISCONNECTED';
    this.qrRaw = null;
    this.qrSvgDataUrl = null;
    this.pairingCode = null;
    this.expiresAt = null;
    this.connectedPhone = null;
    this.connectedAt = null;

    if (this.sock) {
      try {
        await this.sock.logout();
      } catch {}
      try {
        this.sock.end(undefined);
      } catch {}
      this.sock = null;
    }

    try {
      fs.rmSync(SESSION_DIR, { recursive: true, force: true });
    } catch {}

    await prisma.companySettings.update({
      where: { id: 1 },
      data: {
        whatsappSessionStatus: 'DISCONNECTED',
        whatsappConnectedPhone: null,
      },
    }).catch(() => {});

    const state = await this.getSessionState();
    const io = getSocketServer();
    if (io) {
      io.to('staff:all').emit('whatsapp:session_disconnected', state);
    }

    return state;
  }

  public async markChatAsRead(phone: string): Promise<void> {
    try {
      if (!this.sock) return;
      const cleanPhone = phone.replace(/[^0-9]/g, '');
      const jid = `${cleanPhone}@s.whatsapp.net`;
      await this.sock.chatModify({ markRead: true, lastMessages: [] }, jid);
    } catch (e: any) {
      console.warn('[WhatsAppWeb] markChatAsRead error:', e.message);
    }
  }

  public isConnected(): boolean {
    return this.status === 'CONNECTED';
  }

  public getConnectedPhone(): string | null {
    return this.connectedPhone;
  }
}

export const WhatsAppWebSessionService = new WhatsAppWebSessionManager();
