import React from 'react';
import { ArrowRight, CheckCircle2, Database, ShieldCheck, Sliders, Wrench } from 'lucide-react';
import { Button } from '../ui/Button';

interface WelcomeStepProps {
  appName: string;
  appVersion: string;
  logoUrl?: string | null;
  onStart: () => void;
}

export function WelcomeStep({ appName, appVersion, logoUrl, onStart }: WelcomeStepProps) {
  const highlights = [
    {
      icon: Database,
      title: 'Database Verification & Initialization',
      desc: 'Validates PostgreSQL connectivity, safely creates tables, and applies migrations.',
    },
    {
      icon: ShieldCheck,
      title: 'Super Administrator Account',
      desc: 'Creates your encrypted Super Administrator login without exposing default passwords.',
    },
    {
      icon: Sliders,
      title: 'Organization & Sample Data Controls',
      desc: 'Configures localization settings and chooses whether to retain or clear demo records.',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={appName}
            className="h-16 w-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shadow-sm bg-white"
          />
        ) : (
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-lg shadow-blue-600/25">
            <Wrench className="w-8 h-8" />
          </div>
        )}
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">{appName}</h2>
            <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800">
              v{appVersion}
            </span>
          </div>
          <p className="text-base font-semibold text-blue-600 dark:text-blue-400">
            Welcome! Let&apos;s configure your system.
          </p>
        </div>
      </div>

      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        This installation wizard will prepare your system for first-time production use. All steps run
        automatically against your backend database with non-destructive migrations and strict credential
        protection.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {highlights.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-400 mb-3">
                <Icon className="w-4 h-4" />
              </div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">{item.title}</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{item.desc}</p>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>
          Existing database schemas and non-sample records are automatically preserved during initialization.
        </span>
      </div>

      <div className="flex justify-end pt-2">
        <Button size="lg" onClick={onStart}>
          Start Setup <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}
