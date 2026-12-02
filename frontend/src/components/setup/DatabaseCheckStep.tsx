import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Database,
  KeyRound,
  Loader2,
  RefreshCw,
  Server,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Button } from '../ui/Button';
import type { DatabaseValidationResult } from '../../types/setup';

interface DatabaseCheckStepProps {
  checking: boolean;
  result: DatabaseValidationResult | null;
  error: string | null;
  onRetry: () => void;
  onBack: () => void;
  onNext: () => void;
}

export function DatabaseCheckStep({
  checking,
  result,
  error,
  onRetry,
  onBack,
  onNext,
}: DatabaseCheckStepProps) {
  const allPassed =
    Boolean(result) &&
    result?.serverStatus === 'CONNECTED' &&
    result?.authStatus === 'SUCCESSFUL' &&
    result?.permissionsStatus === 'VALID';

  const statusRows = [
    {
      label: 'Database Server',
      icon: Server,
      value: result ? (result.serverStatus === 'CONNECTED' ? 'Connected' : 'Failed') : 'Checking...',
      passed: result?.serverStatus === 'CONNECTED',
      desc:
        result?.serverStatus === 'CONNECTED'
          ? `Server reachable (${result.latencyMs} ms)`
          : 'Verifying host connectivity and PostgreSQL port availability.',
    },
    {
      label: 'Authentication',
      icon: KeyRound,
      value: result ? (result.authStatus === 'SUCCESSFUL' ? 'Successful' : 'Failed') : 'Checking...',
      passed: result?.authStatus === 'SUCCESSFUL',
      desc:
        result?.authStatus === 'SUCCESSFUL'
          ? 'Configured server database credentials verified.'
          : 'Validating server-side database authentication credentials.',
    },
    {
      label: 'Database Permissions',
      icon: ShieldCheck,
      value: result ? (result.permissionsStatus === 'VALID' ? 'Valid' : 'Invalid') : 'Checking...',
      passed: result?.permissionsStatus === 'VALID',
      desc:
        result?.permissionsStatus === 'VALID'
          ? result.databaseExists
            ? 'Target database exists and schema write privileges are valid.'
            : 'Database creation (CREATEDB) privilege verified for initialization.'
          : 'Checking schema and database creation permissions.',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Database Connection Check
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Automatically validating server configuration, authentication, and PostgreSQL privileges.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={onRetry} loading={checking}>
          <RefreshCw className="w-3.5 h-3.5" /> Retry Check
        </Button>
      </div>

      <div className="space-y-3">
        {statusRows.map((row) => {
          const Icon = row.icon;
          return (
            <div
              key={row.label}
              className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-600 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {row.label}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{row.desc}</div>
                </div>
              </div>

              <div className="shrink-0">
                {checking ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Checking
                  </span>
                ) : row.passed ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {row.value}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 border border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800">
                    <XCircle className="w-3.5 h-3.5" /> {row.value}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {!checking && result && allPassed && (
        <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-300">
          <Database className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
          <div>
            {result.databaseExists
              ? 'Target database already exists on PostgreSQL. The next step will safely verify tables and apply any pending non-destructive migrations without overwriting existing records.'
              : 'Target database does not exist yet and will be automatically created in the next step.'}
          </div>
        </div>
      )}

      {!checking && (error || (result && !allPassed)) && (
        <div className="rounded-xl border border-red-200 bg-red-50/80 p-4 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Database Connection Verification Failed
          </div>
          <p className="leading-relaxed">
            {error || result?.errorMessage || 'Unable to verify database readiness.'}
          </p>
          <p className="text-[11px] opacity-85">
            Verify that PostgreSQL is running and server `.env` database configuration has valid credentials and permissions, then click Retry Check.
          </p>
        </div>
      )}

      <div className="flex items-center justify-between pt-2">
        <Button variant="outline" onClick={onBack} disabled={checking}>
          <ArrowLeft className="w-4 h-4" /> Back
        </Button>
        <Button onClick={onNext} disabled={checking || !allPassed}>
          Continue to Database Setup <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}
