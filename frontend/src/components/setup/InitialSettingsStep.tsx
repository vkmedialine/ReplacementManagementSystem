import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  DatabaseZap,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { FormField, Input, Select } from '../ui/Input';
import { ConfirmDialog } from '../ui/Modal';
import type { SetupCurrencyOption, SetupLanguageOption } from '../../types/setup';

export interface InitialSettingsFormValues {
  appName: string;
  companyName: string;
  timezone: string;
  dateFormat: string;
  currency: string;
  defaultLanguage: string;
  sampleDataAction: 'KEEP' | 'CLEAR';
}

interface InitialSettingsStepProps {
  initialValues: InitialSettingsFormValues;
  sampleTotalCount: number;
  currencies?: SetupCurrencyOption[];
  dateFormats?: string[];
  languages?: SetupLanguageOption[];
  submitting: boolean;
  error: string | null;
  onSubmit: (values: InitialSettingsFormValues) => void;
  onBack: () => void;
}

const DEFAULT_CURRENCIES: SetupCurrencyOption[] = [
  { code: 'INR', label: 'Indian Rupee (INR)', symbol: '₹' },
  { code: 'USD', label: 'US Dollar (USD)', symbol: '$' },
  { code: 'EUR', label: 'Euro (EUR)', symbol: '€' },
  { code: 'GBP', label: 'British Pound (GBP)', symbol: '£' },
  { code: 'AED', label: 'UAE Dirham (AED)', symbol: 'د.إ' },
  { code: 'SGD', label: 'Singapore Dollar (SGD)', symbol: 'S$' },
  { code: 'AUD', label: 'Australian Dollar (AUD)', symbol: 'A$' },
  { code: 'CAD', label: 'Canadian Dollar (CAD)', symbol: 'C$' },
];

const DEFAULT_LANGUAGES: SetupLanguageOption[] = [
  { code: 'en', label: 'English (Default)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'en-US', label: 'English (United States)' },
  { code: 'en-GB', label: 'English (United Kingdom)' },
  { code: 'hi', label: 'Hindi' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'ar', label: 'Arabic' },
];

const DEFAULT_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
];

export function InitialSettingsStep({
  initialValues,
  sampleTotalCount,
  currencies = DEFAULT_CURRENCIES,
  dateFormats = ['DD-MM-YYYY', 'YYYY-MM-DD', 'MM-DD-YYYY', 'DD/MM/YYYY'],
  languages = DEFAULT_LANGUAGES,
  submitting,
  error,
  onSubmit,
  onBack,
}: InitialSettingsStepProps) {
  const [form, setForm] = useState<InitialSettingsFormValues>(initialValues);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const timezoneOptions = useMemo(() => {
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const set = new Set(DEFAULT_TIMEZONES);
    if (browserTz) set.add(browserTz);
    if (form.timezone) set.add(form.timezone);
    return Array.from(set);
  }, [form.timezone]);

  const handleSaveClick = (e: React.FormEvent) => {
    e.preventDefault();
    if (form.sampleDataAction === 'CLEAR') {
      setConfirmClearOpen(true);
      return;
    }
    onSubmit(form);
  };

  return (
    <>
      <form onSubmit={handleSaveClick} className="space-y-6">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Initial System Settings &amp; Sample Data
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Configure organization branding, regional formatting, and choose how demo records are handled.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-800/30 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Application &amp; Regional Configuration
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Application Name" required>
              <Input
                value={form.appName}
                onChange={(e) => setForm({ ...form, appName: e.target.value })}
                placeholder="Service Center Management"
                required
              />
            </FormField>

            <FormField label="Company / Organization Name" required>
              <Input
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                placeholder="Your Organization Name"
                required
              />
            </FormField>

            <FormField label="Time Zone" required>
              <Select
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              >
                {timezoneOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Date Format" required>
              <Select
                value={form.dateFormat}
                onChange={(e) => setForm({ ...form, dateFormat: e.target.value })}
              >
                {dateFormats.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Currency" required>
              <Select
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
              >
                {currencies.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.label} — {cur.symbol}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Default Language" required>
              <Select
                value={form.defaultLanguage}
                onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value })}
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        </div>

        {/* Sample Data Management */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-800/30 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <DatabaseZap className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Sample Data Management
            </div>
            {sampleTotalCount > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                {sampleTotalCount} sample records detected
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setForm({ ...form, sampleDataAction: 'KEEP' })}
              className={`text-left rounded-xl border p-4 transition-all ${
                form.sampleDataAction === 'KEEP'
                  ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20 dark:border-blue-500 dark:bg-blue-950/40'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Keep Sample Data
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Keep (or initialize) realistic sample customers, devices, spare parts, job cards, and replacements for quick evaluation. You can clear them later in Settings.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setForm({ ...form, sampleDataAction: 'CLEAR' })}
              className={`text-left rounded-xl border p-4 transition-all ${
                form.sampleDataAction === 'CLEAR'
                  ? 'border-red-600 bg-red-50/70 ring-2 ring-red-500/20 dark:border-red-500 dark:bg-red-950/40'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
                Clear Sample Data
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Start with a clean production workspace. Removes only demo/sample data while preserving database structure, your Super Admin account, and system settings.
              </p>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <Button variant="outline" onClick={onBack} disabled={submitting}>
            <ArrowLeft className="w-4 h-4" /> Back
          </Button>
          <Button type="submit" loading={submitting}>
            Save &amp; Continue to Verification <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          setConfirmClearOpen(false);
          onSubmit(form);
        }}
        title="Confirm Sample Data Cleanup"
        message="This will permanently remove predefined demo/sample records (sample customers, devices, parts, job cards, and replacements). Your database structure, newly created Super Administrator account, roles, and initial settings will be completely preserved. Proceed?"
        confirmText="Yes, Clear Sample Data"
        loading={submitting}
        danger
      />
    </>
  );
}
