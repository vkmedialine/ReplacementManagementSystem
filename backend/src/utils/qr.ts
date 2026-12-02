import QRCode from 'qrcode';

export interface QRCodeData {
  svg: string;
  dataUrl: string;
}

/**
 * Generate a spec-compliant, ISO/IEC 18004 standard QR Code SVG string
 */
export async function generateQRSvg(
  text: string,
  moduleSize = 8,
  margin = 3
): Promise<string> {
  return QRCode.toString(text, {
    type: 'svg',
    margin,
    errorCorrectionLevel: 'M',
    scale: moduleSize,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

/**
 * Generate a crisp, high-resolution PNG Data URL (data:image/png;base64,...)
 * Read effortlessly by all mobile phone cameras, scanners, and screens.
 */
export async function generateQRDataUrl(
  text: string,
  scale = 8,
  margin = 3
): Promise<string> {
  return QRCode.toDataURL(text, {
    margin,
    errorCorrectionLevel: 'M',
    scale,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}
