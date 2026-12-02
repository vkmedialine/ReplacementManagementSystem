import dotenv from 'dotenv';
import os from 'os';
import path from 'path';

// Load root .env first, then backend/.env if present
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const port = Number(process.env.PORT || 5001);

function getLocalOriginList(serverPort: number): string[] {
  const origins = new Set<string>([
    process.env.FRONTEND_URL || 'http://localhost:5173',
    `http://localhost:${serverPort}`,
    `http://127.0.0.1:${serverPort}`,
    'http://localhost:5173',
    'http://localhost:4173',
    'http://127.0.0.1:5173',
  ]);

  if (process.env.CORS_ORIGIN) {
    for (const entry of process.env.CORS_ORIGIN.split(',')) {
      const trimmed = entry.trim();
      if (trimmed) origins.add(trimmed);
    }
  }

  const nets = os.networkInterfaces();
  for (const ifaces of Object.values(nets)) {
    for (const netInfo of ifaces || []) {
      if (netInfo.family === 'IPv4' && !netInfo.internal) {
        origins.add(`http://${netInfo.address}:${serverPort}`);
        origins.add(`http://${netInfo.address}:5173`);
      }
    }
  }

  return Array.from(origins).filter(Boolean);
}

function isLocalLanOrigin(origin: string, serverPort: number): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const originPort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
    if (
      originPort !== String(serverPort) &&
      originPort !== '5173' &&
      originPort !== '4173'
    ) {
      return false;
    }

    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.local')) {
      return true;
    }
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    const m172 = host.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
    if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
    return false;
  } catch {
    return false;
  }
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: port,
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',
  DATABASE_URL: process.env.DATABASE_URL || '',
  JWT_SECRET: process.env.JWT_SECRET || 'scms-dev-jwt-secret-change-in-production',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '12h',
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || 'scms-dev-refresh-secret-change-in-production',
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  ENCRYPTION_KEY:
    process.env.ENCRYPTION_KEY ||
    'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90',
  WHATSAPP_API_VERSION: process.env.WHATSAPP_API_VERSION || 'v21.0',
  WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
  WHATSAPP_BUSINESS_ACCOUNT_ID: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '',
  WHATSAPP_ACCESS_TOKEN: process.env.WHATSAPP_ACCESS_TOKEN || '',
  WHATSAPP_WEBHOOK_VERIFY_TOKEN:
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || 'service-center-webhook-verify-token',
  MAX_FILE_SIZE_MB: Number(process.env.MAX_FILE_SIZE_MB || 10),
  UPLOAD_DIR: path.resolve(__dirname, '../../../uploads'),
};

export const allowedOrigins = getLocalOriginList(env.PORT);

/**
 * Allows any origin in non-production environments so Vite --host / LAN testing
 * works seamlessly, while permitting configured origins and local/LAN ports in production.
 */
export function isAllowedCorsOrigin(origin?: string): boolean {
  if (!origin) return true;
  if (env.NODE_ENV !== 'production') return true;
  return allowedOrigins.includes(origin) || isLocalLanOrigin(origin, env.PORT);
}
