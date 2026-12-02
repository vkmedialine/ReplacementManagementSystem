import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma as defaultPrisma } from '../../config/prisma';
import {
  CURRENCY_MAP,
  SUPPORTED_DATE_FORMATS,
  SUPPORTED_LANGUAGES,
} from '../../constants/systemDefaults';
import { AppError } from '../../middleware/errorHandler';

function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const initialSettingsSchema = z.object({
  appName: z
    .string()
    .trim()
    .min(2, 'Application name must be at least 2 characters')
    .max(100, 'Application name must be at most 100 characters'),
  companyName: z
    .string()
    .trim()
    .min(2, 'Company / Organization name must be at least 2 characters')
    .max(120, 'Company / Organization name must be at most 120 characters'),
  timezone: z
    .string()
    .trim()
    .min(1, 'Time zone is required')
    .refine(isValidIanaTimezone, 'Invalid IANA time zone'),
  dateFormat: z.enum(SUPPORTED_DATE_FORMATS),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine((val) => Object.prototype.hasOwnProperty.call(CURRENCY_MAP, val), 'Unsupported currency'),
  defaultLanguage: z
    .string()
    .trim()
    .refine(
      (val) => SUPPORTED_LANGUAGES.some((lang) => lang.code === val),
      'Unsupported language'
    ),
});

export type InitialSettingsInput = z.infer<typeof initialSettingsSchema>;

/**
 * Saves initial system preferences during setup inside a transaction.
 */
export async function saveInitialSystemSettings(
  payload: unknown,
  db: PrismaClient = defaultPrisma
) {
  const input = initialSettingsSchema.parse(payload);
  const currencyInfo = CURRENCY_MAP[input.currency];

  const updated = await db.$transaction(async (tx) => {
    const installation = await tx.systemInstallation.findUnique({ where: { id: 1 } });
    if (installation?.isCompleted) {
      throw new AppError(
        'Setup is already completed. Use Settings after logging in to update preferences.',
        403,
        'SETUP_ALREADY_COMPLETED'
      );
    }

    const settings = await tx.companySettings.upsert({
      where: { id: 1 },
      update: {
        appName: input.appName,
        companyName: input.companyName,
        timezone: input.timezone,
        dateFormat: input.dateFormat,
        currency: input.currency,
        currencySymbol: currencyInfo.symbol,
        defaultLanguage: input.defaultLanguage,
      },
      create: {
        id: 1,
        appName: input.appName,
        companyName: input.companyName,
        timezone: input.timezone,
        dateFormat: input.dateFormat,
        currency: input.currency,
        currencySymbol: currencyInfo.symbol,
        defaultLanguage: input.defaultLanguage,
      },
    });

    if (installation) {
      await tx.systemInstallation.update({
        where: { id: 1 },
        data: {
          appName: input.appName,
          settingsConfigured: true,
          currentStep: Math.max(installation.currentStep, 5),
        },
      });
    }

    const { whatsappAccessTokenEncrypted: _, ...safe } = settings;
    return safe;
  });

  return updated;
}
