import axios, { AxiosError, AxiosInstance } from 'axios';
import fs from 'fs';
import path from 'path';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { decryptText } from '../utils/crypto';

export interface WhatsAppCredentials {
  phoneNumberId: string;
  businessAccountId: string;
  accessToken: string;
  apiVersion: string;
  metaAppId?: string;
  displayName?: string;
  isConfigured: boolean;
}

export interface SendTextMessageParams {
  to: string;
  text: string;
  previewUrl?: boolean;
  replyToMessageId?: string; // context.message_id
}

export interface SendMediaMessageParams {
  to: string;
  mediaType: 'image' | 'document' | 'video' | 'audio';
  mediaUrl?: string; // publicly accessible URL or uploaded media ID
  mediaId?: string;
  caption?: string;
  fileName?: string;
  replyToMessageId?: string;
}

export interface SendTemplateMessageParams {
  to: string;
  templateName: string;
  languageCode: string;
  components?: Array<{
    type: 'header' | 'body' | 'button';
    sub_type?: 'quick_reply' | 'url';
    index?: string | number;
    parameters: Array<{
      type: 'text' | 'currency' | 'date_time' | 'image' | 'document' | 'video';
      text?: string;
      image?: { link: string };
      document?: { link: string; filename?: string };
    }>;
  }>;
}

export interface MetaApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  metaMessageId?: string;
  error?: {
    message: string;
    code?: number;
    errorSubcode?: number;
    type?: string;
    fbtrace_id?: string;
  };
}

export class WhatsAppCloudApiService {
  private static sanitizeLog(payload: unknown): unknown {
    if (!payload || typeof payload !== 'object') return payload;
    const cloned = JSON.parse(JSON.stringify(payload));
    const redactKeys = ['token', 'access_token', 'authorization', 'secret', 'password'];
    const traverse = (obj: Record<string, unknown>) => {
      for (const k of Object.keys(obj)) {
        if (redactKeys.some((r) => k.toLowerCase().includes(r))) {
          obj[k] = '[REDACTED_SECRET]';
        } else if (obj[k] && typeof obj[k] === 'object') {
          traverse(obj[k] as Record<string, unknown>);
        }
      }
    };
    traverse(cloned);
    return cloned;
  }

  public static async getCredentials(): Promise<WhatsAppCredentials> {
    const settings = await prisma.companySettings.findUnique({ where: { id: 1 } });
    const account = await prisma.whatsAppAccount.findFirst({ where: { isActive: true } });

    const phoneNumberId =
      account?.phoneNumberId ||
      settings?.whatsappPhoneNumberId ||
      env.WHATSAPP_PHONE_NUMBER_ID ||
      '';

    const businessAccountId =
      account?.wabaId ||
      settings?.whatsappBusinessAccountId ||
      env.WHATSAPP_BUSINESS_ACCOUNT_ID ||
      '';

    const apiVersion =
      account?.apiVersion ||
      settings?.whatsappApiVersion ||
      env.WHATSAPP_API_VERSION ||
      'v21.0';

    let accessToken = '';
    if (account?.permanentAccessTokenEncrypted) {
      try {
        accessToken = decryptText(account.permanentAccessTokenEncrypted);
      } catch {
        accessToken = account.permanentAccessTokenEncrypted;
      }
    } else if (settings?.whatsappAccessTokenEncrypted) {
      try {
        accessToken = decryptText(settings.whatsappAccessTokenEncrypted);
      } catch {
        accessToken = settings.whatsappAccessTokenEncrypted;
      }
    } else {
      accessToken = env.WHATSAPP_ACCESS_TOKEN || '';
    }

    const isConfigured = Boolean(phoneNumberId && accessToken);

    return {
      phoneNumberId,
      businessAccountId,
      accessToken,
      apiVersion,
      metaAppId: account?.metaAppId || settings?.metaAppId || undefined,
      displayName: account?.businessDisplayName || settings?.whatsappDisplayName || 'VK Medialine',
      isConfigured,
    };
  }

  private static createAxiosClient(credentials: WhatsAppCredentials): AxiosInstance {
    const client = axios.create({
      baseURL: `https://graph.facebook.com/${credentials.apiVersion}`,
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
        'Content-Type': 'application/json',
      },
      timeout: 25000,
    });

    // Request/Response logging interceptor with secret redaction
    client.interceptors.request.use((req) => {
      const sanitized = WhatsAppCloudApiService.sanitizeLog(req.data);
      console.log(`[Meta WhatsApp API Request] ${req.method?.toUpperCase()} ${req.url}`, sanitized);
      return req;
    });

    client.interceptors.response.use(
      (res) => {
        const sanitized = WhatsAppCloudApiService.sanitizeLog(res.data);
        console.log(`[Meta WhatsApp API Response] ${res.status} ${res.config.url}`, sanitized);
        return res;
      },
      (error: AxiosError) => {
        const status = error.response?.status;
        const errorData = WhatsAppCloudApiService.sanitizeLog(error.response?.data);
        console.error(`[Meta WhatsApp API Error] HTTP ${status}:`, errorData || error.message);
        return Promise.reject(error);
      }
    );

    return client;
  }

  /**
   * Exponential backoff retry wrapper for temporary Meta API rate limits (429) or 5xx server issues
   */
  private static async executeWithRetry<T>(
    operation: () => Promise<T>,
    maxRetries = 2
  ): Promise<T> {
    let attempts = 0;
    while (attempts < maxRetries) {
      try {
        return await operation();
      } catch (err: unknown) {
        attempts++;
        const axiosErr = err as AxiosError<{ error?: { code?: number } }>;
        const status = axiosErr.response?.status;
        const isRateLimit = status === 429 || axiosErr.response?.data?.error?.code === 80007;
        const isTransient5xx = status && status >= 500 && status < 600;

        if ((isRateLimit || isTransient5xx) && attempts < maxRetries) {
          const waitTime = Math.pow(2, attempts) * 1000;
          console.warn(`[Meta WhatsApp API] Retrying in ${waitTime}ms (attempt ${attempts}/${maxRetries})...`);
          await new Promise((resolve) => setTimeout(resolve, waitTime));
          continue;
        }
        throw err;
      }
    }
    throw new Error('Meta API operation exceeded maximum retry attempts');
  }

  /**
   * Send a standard text message
   */
  public static async sendTextMessage(params: SendTextMessageParams): Promise<MetaApiResponse> {
    const creds = await this.getCredentials();
    if (!creds.isConfigured) {
      return {
        success: false,
        error: { message: 'WhatsApp Cloud API is not configured. Missing Phone Number ID or Access Token.' },
      };
    }

    const payload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: params.to,
      type: 'text',
      text: {
        preview_url: params.previewUrl ?? true,
        body: params.text,
      },
    };

    if (params.replyToMessageId) {
      payload.context = { message_id: params.replyToMessageId };
    }

    try {
      const client = this.createAxiosClient(creds);
      const res = await this.executeWithRetry(() =>
        client.post(`/${creds.phoneNumberId}/messages`, payload)
      );
      const metaMessageId = res.data?.messages?.[0]?.id;
      return { success: true, data: res.data, metaMessageId };
    } catch (err: unknown) {
      const axiosErr = err as AxiosError<{ error?: { message?: string; code?: number; error_subcode?: number; type?: string } }>;
      const metaError = axiosErr.response?.data?.error;
      return {
        success: false,
        error: {
          message: metaError?.message || axiosErr.message || 'Failed to send text message via Meta API',
          code: metaError?.code,
          errorSubcode: metaError?.error_subcode,
          type: metaError?.type,
        },
      };
    }
  }

  /**
   * Send media: image, document (PDF), video, audio voice note
   */
  public static async sendMediaMessage(params: SendMediaMessageParams): Promise<MetaApiResponse> {
    const creds = await this.getCredentials();
    if (!creds.isConfigured) {
      return {
        success: false,
        error: { message: 'WhatsApp Cloud API is not configured. Missing Phone Number ID or Access Token.' },
      };
    }

    const mediaObject: Record<string, unknown> = {};
    if (params.mediaId) {
      mediaObject.id = params.mediaId;
    } else if (params.mediaUrl) {
      mediaObject.link = params.mediaUrl;
    } else {
      return { success: false, error: { message: 'Either mediaId or mediaUrl must be provided' } };
    }

    if (params.caption && (params.mediaType === 'image' || params.mediaType === 'video' || params.mediaType === 'document')) {
      mediaObject.caption = params.caption;
    }
    if (params.fileName && params.mediaType === 'document') {
      mediaObject.filename = params.fileName;
    }

    const payload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: params.to,
      type: params.mediaType,
      [params.mediaType]: mediaObject,
    };

    if (params.replyToMessageId) {
      payload.context = { message_id: params.replyToMessageId };
    }

    try {
      const client = this.createAxiosClient(creds);
      const res = await this.executeWithRetry(() =>
        client.post(`/${creds.phoneNumberId}/messages`, payload)
      );
      const metaMessageId = res.data?.messages?.[0]?.id;
      return { success: true, data: res.data, metaMessageId };
    } catch (err: unknown) {
      const axiosErr = err as AxiosError<{ error?: { message?: string; code?: number } }>;
      const metaError = axiosErr.response?.data?.error;
      return {
        success: false,
        error: {
          message: metaError?.message || axiosErr.message || 'Failed to send media via Meta API',
          code: metaError?.code,
        },
      };
    }
  }

  /**
   * Send an approved WhatsApp Meta Template
   */
  public static async sendTemplateMessage(params: SendTemplateMessageParams): Promise<MetaApiResponse> {
    const creds = await this.getCredentials();
    if (!creds.isConfigured) {
      return {
        success: false,
        error: { message: 'WhatsApp Cloud API is not configured. Missing Phone Number ID or Access Token.' },
      };
    }

    const payload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: params.to,
      type: 'template',
      template: {
        name: params.templateName,
        language: {
          code: params.languageCode || 'en_US',
        },
        components: params.components || [],
      },
    };

    try {
      const client = this.createAxiosClient(creds);
      const res = await this.executeWithRetry(() =>
        client.post(`/${creds.phoneNumberId}/messages`, payload)
      );
      const metaMessageId = res.data?.messages?.[0]?.id;
      return { success: true, data: res.data, metaMessageId };
    } catch (err: unknown) {
      const axiosErr = err as AxiosError<{ error?: { message?: string; code?: number } }>;
      const metaError = axiosErr.response?.data?.error;
      return {
        success: false,
        error: {
          message: metaError?.message || axiosErr.message || 'Failed to send template message via Meta API',
          code: metaError?.code,
        },
      };
    }
  }

  /**
   * Mark an incoming message as READ
   */
  public static async markMessageAsRead(metaMessageId: string): Promise<boolean> {
    const creds = await this.getCredentials();
    if (!creds.isConfigured || !metaMessageId) return false;

    try {
      const client = this.createAxiosClient(creds);
      await client.post(`/${creds.phoneNumberId}/messages`, {
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: metaMessageId,
      });
      return true;
    } catch (err) {
      console.warn('[Meta WhatsApp API] Failed to mark message as read:', (err as Error).message);
      return false;
    }
  }

  /**
   * Download media file from Meta Cloud API
   * Step 1: GET https://graph.facebook.com/v21.0/{mediaId} -> { url, mime_type, file_size }
   * Step 2: GET binary stream from returned url using Bearer token
   * Step 3: Save to local uploads directory
   */
  public static async downloadMedia(
    mediaId: string,
    fallbackFileName?: string
  ): Promise<{ fileUrl: string; mimeType: string; fileSize: number; fileName: string } | null> {
    const creds = await this.getCredentials();
    if (!creds.isConfigured) return null;

    try {
      const client = this.createAxiosClient(creds);

      // Step 1: Retrieve media download URL metadata
      const metaRes = await client.get(`/${mediaId}`);
      const directUrl = metaRes.data?.url;
      const mimeType = metaRes.data?.mime_type || 'application/octet-stream';
      const fileSize = metaRes.data?.file_size || 0;

      if (!directUrl) {
        throw new Error('No media URL returned by Meta for media ID: ' + mediaId);
      }

      // Step 2: Download binary
      const binaryRes = await axios.get(directUrl, {
        headers: { Authorization: `Bearer ${creds.accessToken}` },
        responseType: 'arraybuffer',
        timeout: 30000,
      });

      // Step 3: Save to uploads/whatsapp/ directory
      const waUploadDir = path.resolve(env.UPLOAD_DIR, 'whatsapp');
      if (!fs.existsSync(waUploadDir)) {
        fs.mkdirSync(waUploadDir, { recursive: true });
      }

      // Infer extension from mimeType
      const extMap: Record<string, string> = {
        'image/jpeg': '.jpg',
        'image/png': '.png',
        'image/webp': '.webp',
        'video/mp4': '.mp4',
        'video/3gpp': '.3gp',
        'audio/ogg': '.ogg',
        'audio/mpeg': '.mp3',
        'audio/aac': '.aac',
        'audio/amr': '.amr',
        'application/pdf': '.pdf',
        'application/vnd.ms-excel': '.xls',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
        'application/msword': '.doc',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
      };
      const ext = extMap[mimeType] || path.extname(fallbackFileName || '') || '.bin';
      const cleanFileName = `wa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
      const filePath = path.join(waUploadDir, cleanFileName);

      fs.writeFileSync(filePath, Buffer.from(binaryRes.data));

      return {
        fileUrl: `/uploads/whatsapp/${cleanFileName}`,
        mimeType,
        fileSize: binaryRes.data.byteLength || fileSize,
        fileName: fallbackFileName || cleanFileName,
      };
    } catch (err: unknown) {
      console.error('[Meta WhatsApp API] Error downloading media:', (err as Error).message);
      return null;
    }
  }

  /**
   * Verify test connection to Meta Graph API
   */
  public static async testConnection(): Promise<{
    success: boolean;
    businessName?: string;
    phoneNumber?: string;
    qualityRating?: string;
    error?: string;
  }> {
    const creds = await this.getCredentials();
    if (!creds.isConfigured) {
      return {
        success: false,
        error: 'WhatsApp credentials incomplete. Ensure Phone Number ID and Permanent Access Token are saved.',
      };
    }

    try {
      const client = this.createAxiosClient(creds);
      // Fetch phone number details
      const res = await client.get(`/${creds.phoneNumberId}?fields=verified_name,display_phone_number,quality_rating,code_verification_status`);
      return {
        success: true,
        businessName: res.data?.verified_name || creds.displayName,
        phoneNumber: res.data?.display_phone_number,
        qualityRating: res.data?.quality_rating || 'UNKNOWN',
      };
    } catch (err: unknown) {
      const axiosErr = err as AxiosError<{ error?: { message?: string } }>;
      return {
        success: false,
        error: axiosErr.response?.data?.error?.message || axiosErr.message || 'Connection test failed',
      };
    }
  }
}
