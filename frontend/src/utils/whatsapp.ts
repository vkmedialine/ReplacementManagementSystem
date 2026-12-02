import { toast } from 'sonner';

export type WhatsappDeliveryMode = 'CLOUD_API' | 'WHATSAPP_WEB' | 'WHATSAPP_APP';

export interface WhatsappApiResponse {
  channel: 'CLOUD_API' | 'WEB_FALLBACK' | 'APP_FALLBACK';
  deliveryMode?: WhatsappDeliveryMode;
  status: string;
  whatsappWebUrl?: string;
  whatsappAppUrl?: string;
  waMeUrl?: string;
  launchUrl?: string;
  apiConfigured?: boolean;
  sentViaQrSession?: boolean;
  error?: string;
}

export function openWhatsappAppUri(appUrl: string) {
  // Using a temporary anchor click launches the native installed WhatsApp Desktop/Mobile app
  // without opening an unwanted blank browser tab.
  const a = document.createElement('a');
  a.href = appUrl;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function openWhatsappWebUrl(webUrl: string) {
  window.open(webUrl, '_blank', 'noopener,noreferrer');
}

export function handleWhatsappDispatchResult(
  result: WhatsappApiResponse | null | undefined,
  preferredMode?: WhatsappDeliveryMode
) {
  if (!result) return;

  if (result.channel === 'CLOUD_API' && result.status === 'SENT') {
    toast.success('WhatsApp message sent via official Cloud API!');
    return;
  }

  if (result.status === 'SENT' && (result.channel === 'WEB_FALLBACK' || result.sentViaQrSession)) {
    toast.success('WhatsApp message sent via WhatsApp Web QR Login!');
    return;
  }

  if (result.channel === 'APP_FALLBACK' || preferredMode === 'WHATSAPP_APP') {
    if (result.whatsappAppUrl) {
      openWhatsappAppUri(result.whatsappAppUrl);
      toast.success('Launching installed WhatsApp App with pre-filled message...');
      return;
    }
  }

  if (result.status === 'FALLBACK_LINK' && result.whatsappWebUrl) {
    openWhatsappWebUrl(result.whatsappWebUrl);
    toast.info('Opened WhatsApp Web with pre-filled message');
    return;
  }

  if (result.status === 'FAILED') {
    toast.error(
      result.error ||
        'WhatsApp message could not be sent. Link WhatsApp Web QR in Settings → WhatsApp.'
    );
  }
}

export function buildClientWhatsappLinks(phone: string, text: string) {
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const encoded = encodeURIComponent(text);
  return {
    webUrl: `https://web.whatsapp.com/send?phone=${normalized}&text=${encoded}`,
    appUrl: `whatsapp://send?phone=${normalized}&text=${encoded}`,
  };
}
