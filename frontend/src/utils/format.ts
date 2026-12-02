import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import dayjs from 'dayjs';
import { DEVICE_CATEGORIES, JOB_STATUSES, type DeviceCategory, type JobStatus } from '../types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number | string | null | undefined, symbol = '₹'): string {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return `${symbol}0.00`;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
  return `${symbol}${formatted}`;
}

export function formatDate(date: string | Date | null | undefined, fmt = 'DD-MM-YYYY'): string {
  if (!date) return '-';
  const d = dayjs(date);
  return d.isValid() ? d.format(fmt) : '-';
}

export function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return '-';
  const d = dayjs(date);
  return d.isValid() ? d.format('DD-MM-YYYY hh:mm A') : '-';
}

export function getStatusLabel(status: JobStatus | string): string {
  return JOB_STATUSES.find((s) => s.value === status)?.label || status.replace(/_/g, ' ');
}

export function getCategoryLabel(
  category: DeviceCategory | string,
  categories?: { value: string; label: string }[]
): string {
  const matched =
    categories?.find((c) => c.value === category) ||
    DEVICE_CATEGORIES.find((c) => c.value === category);
  if (matched) return matched.label;
  return category
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getStatusStyle(status: string): string {
  switch (status) {
    case 'RECEIVED':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300 border-sky-200 dark:border-sky-800';
    case 'UNDER_INSPECTION':
      return 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800';
    case 'ESTIMATE_PENDING':
    case 'WAITING_FOR_APPROVAL':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'WAITING_FOR_PARTS':
      return 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300 border-orange-200 dark:border-orange-800';
    case 'IN_PROGRESS':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border-blue-200 dark:border-blue-800';
    case 'TESTING':
      return 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border-purple-200 dark:border-purple-800';
    case 'READY_FOR_DELIVERY':
      return 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300 border-teal-200 dark:border-teal-800';
    case 'DELIVERED':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'CANCELLED':
      return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border-red-200 dark:border-red-800';
    default:
      return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

export function getApiErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  const e = err as {
    response?: { data?: { message?: string; errors?: { path: string; message: string }[] } };
    message?: string;
  };
  if (e?.response?.data?.errors?.length) {
    return e.response.data.errors.map((x) => `${x.path}: ${x.message}`).join('; ');
  }
  return e?.response?.data?.message || e?.message || fallback;
}
