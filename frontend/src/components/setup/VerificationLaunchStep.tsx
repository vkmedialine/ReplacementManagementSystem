import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Rocket,
  XCircle,
} from 'lucide-react';
import { Button } from '../ui/Button';
import type { InstallationVerificationResult } from '../../types/setup';

interface VerificationLaunchStepProps {
  verifying: boolean;
  completing: boolean;
  verification: InstallationVerificationResult | null;
  error: string | null;
  onReverify: () => void;
  onBack: () => void;
  onLaunch: () => void;
}

export function VerificationLaunchStep({
  verifying,
  completing,
  verification,
  error,
  onReverify,
  onBack,
  onLaunch,
}: VerificationLaunchStepProps) {
  const allPassed = Boolean(verification?.allPassed);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Final Installation &amp; Verification
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Reviewing system readiness across database, security, administrator, and configuration checks.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={onReverify} loading={verifying} disabled={completing}>
          <RefreshCw className="w-3.5 h-3.5" /> Re-verify
        </Button>
      </div>

      {verifying && !verification ? (
        <div className="flex flex-col items-center justify-center py-12 gap-3 text-slate-500">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
          <span className="text-sm font-medium">Running pre-launch installation verification...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {verification?.checks.map((item) => (
            <div
              key={item.key}
              className={`rounded-xl border p-3.5 ${
                item.passed
                  ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/25'
                  : 'border-red-200 bg-red-50/60 dark:border-red-900/50 dark:bg-red-950/30'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {item.passed ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {item.detail}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {verification && allPassed && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900/60 dark:bg-blue-950/30 space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
            Installation Summary — Ready to Launch
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400">Application</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {verification.summary.appName}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Organization</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {verification.summary.companyName}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Currency &amp; Format</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {verification.summary.currency} · {verification.summary.dateFormat}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Time Zone</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {verification.summary.timezone}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Default Language</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {verification.summary.defaultLanguage}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Sample Data</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {verification.summary.sampleDataChoice === 'CLEAR' ? 'Cleared (Clean DB)' : 'Kept for Evaluation'}
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex items-center justify-between pt-2">
        <Button variant="outline" onClick={onBack} disabled={completing || verifying}>
          <ArrowLeft className="w-4 h-4" /> Back
        </Button>
        <Button
          size="lg"
          variant="success"
          onClick={onLaunch}
          loading={completing}
          disabled={!allPassed || verifying}
        >
          <Rocket className="w-4 h-4" /> Launch Application
        </Button>
      </div>
    </div>
  );
}
