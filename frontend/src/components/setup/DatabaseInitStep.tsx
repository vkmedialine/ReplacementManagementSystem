import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Database,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '../ui/Button';
import type { DatabaseInitializationResponse } from '../../types/setup';

interface DatabaseInitStepProps {
  initializing: boolean;
  initialized: boolean;
  initResult: DatabaseInitializationResponse | null;
  error: string | null;
  onInitialize: () => void;
  onBack: () => void;
  onNext: () => void;
}

export function DatabaseInitStep({
  initializing,
  initialized,
  initResult,
  error,
  onInitialize,
  onBack,
  onNext,
}: DatabaseInitStepProps) {
  const tasks = [
    {
      label: 'Create Target Database (if missing)',
      detail: initResult
        ? initResult.database.created
          ? `Database "${initResult.database.databaseName}" created cleanly.`
          : `Database "${initResult.database.databaseName}" already exists (preserved).`
        : 'Safely creates database only if absent without overwriting existing data.',
      done: Boolean(initResult),
    },
    {
      label: 'Create Tables, Indexes & Relationships',
      detail: initResult
        ? `Verified all ${initResult.migrations.tablesCreatedCount} required tables, indexes, and foreign keys.`
        : 'Synchronizes full schema safely with zero destructive operations.',
      done: Boolean(initResult?.migrations.requiredTablesVerified),
    },
    {
      label: 'Execute Database Migrations',
      detail: initResult
        ? `${initResult.migrations.migrationsAppliedCount} database migrations recorded cleanly.`
        : 'Applies and records Prisma database migrations idempotently.',
      done: Boolean(initResult && initResult.migrations.migrationsAppliedCount >= 0),
    },
    {
      label: 'Insert Essential System Configuration',
      detail: initResult?.migrations.essentialDataSeeded
        ? 'Roles, permissions, templates, and base settings initialized.'
        : 'Seeds RBAC permissions, roles, and core system defaults without duplicating records.',
      done: Boolean(initResult?.migrations.essentialDataSeeded),
    },
  ];

  const canProceed = initialized && !initializing && !error;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Database Creation &amp; Migration
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Preparing tables, foreign-key relationships, indexes, and essential system defaults.
          </p>
        </div>

        <Button
          size="sm"
          variant={error ? 'primary' : 'outline'}
          onClick={onInitialize}
          loading={initializing}
        >
          <RefreshCw className="w-3.5 h-3.5" /> {initialized ? 'Re-verify Schema' : 'Run Initialization'}
        </Button>
      </div>

      <div className="space-y-3">
        {tasks.map((task) => (
          <div
            key={task.label}
            className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-800/40"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-600 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300">
                {task.done ? <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Layers className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {task.label}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{task.detail}</div>
              </div>
            </div>

            <div className="shrink-0">
              {initializing ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Running
                </span>
              ) : task.done || initialized ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                  Pending
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {canProceed && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            Database schema and essential configuration records are ready. Existing records remain safely untouched.
          </span>
        </div>
      )}

      {error && !initializing && (
        <div className="rounded-xl border border-red-200 bg-red-50/80 p-4 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Database Initialization Error
          </div>
          <p>{error}</p>
        </div>
      )}

      <div className="flex items-center justify-between pt-2">
        <Button variant="outline" onClick={onBack} disabled={initializing}>
          <ArrowLeft className="w-4 h-4" /> Back
        </Button>
        <Button onClick={onNext} disabled={!canProceed}>
          Create Administrator Account <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}
