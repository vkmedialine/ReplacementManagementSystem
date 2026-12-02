import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  Database,
  Moon,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  UserPlus,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../services/api';
import { useSetup } from '../hooks/useSetup';
import { useTheme } from '../hooks/useTheme';
import { Button } from '../components/ui/Button';
import { WelcomeStep } from '../components/setup/WelcomeStep';
import { DatabaseCheckStep } from '../components/setup/DatabaseCheckStep';
import { DatabaseInitStep } from '../components/setup/DatabaseInitStep';
import { AdminAccountStep, type AdminFormValues } from '../components/setup/AdminAccountStep';
import {
  InitialSettingsStep,
  type InitialSettingsFormValues,
} from '../components/setup/InitialSettingsStep';
import { VerificationLaunchStep } from '../components/setup/VerificationLaunchStep';
import { getApiErrorMessage } from '../utils/format';
import type {
  DatabaseInitializationResponse,
  DatabaseValidationResult,
  InstallationVerificationResult,
} from '../types/setup';

const STEPS = [
  { id: 1, label: 'Welcome', icon: Sparkles },
  { id: 2, label: 'Database Check', icon: Database },
  { id: 3, label: 'DB Setup', icon: ShieldCheck },
  { id: 4, label: 'Super Admin', icon: UserPlus },
  { id: 5, label: 'Preferences', icon: Sliders },
  { id: 6, label: 'Launch', icon: Rocket },
];

export function SetupWizardPage() {
  const { setupStatus, setupLoading, refreshSetupStatus } = useSetup();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [step, setStep] = useState<number>(1);
  const [initializedStepFromServer, setInitializedStepFromServer] = useState(false);

  // Step 2 state
  const [checkingDb, setCheckingDb] = useState(false);
  const [dbCheckResult, setDbCheckResult] = useState<DatabaseValidationResult | null>(null);
  const [dbCheckError, setDbCheckError] = useState<string | null>(null);

  // Step 3 state
  const [initializingDb, setInitializingDb] = useState(false);
  const [dbInitResult, setDbInitResult] = useState<DatabaseInitializationResponse | null>(null);
  const [dbInitError, setDbInitError] = useState<string | null>(null);

  // Step 4 state
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Step 5 state
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  // Step 6 state
  const [verifying, setVerifying] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [verification, setVerification] = useState<InstallationVerificationResult | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Redirect automatically if installation already completed
  useEffect(() => {
    if (!setupLoading && setupStatus?.isCompleted) {
      navigate('/login', { replace: true });
    }
  }, [setupLoading, setupStatus?.isCompleted, navigate]);

  // Resume interrupted wizard at appropriate server-detected step
  useEffect(() => {
    if (setupLoading || !setupStatus || initializedStepFromServer) return;

    if (
      setupStatus.status === 'DB_UNAVAILABLE' ||
      setupStatus.status === 'DB_AUTH_FAILED' ||
      setupStatus.status === 'DB_PERMISSION_ERROR'
    ) {
      setStep(2);
    } else if (setupStatus.currentStep && setupStatus.currentStep > 1) {
      setStep(Math.min(6, Math.max(1, setupStatus.currentStep)));
    }
    setInitializedStepFromServer(true);
  }, [setupLoading, setupStatus, initializedStepFromServer]);

  const runDbCheck = useCallback(async () => {
    setCheckingDb(true);
    setDbCheckError(null);
    try {
      const res = await api.post('/setup/check-database');
      const data = res.data.data as DatabaseValidationResult;
      setDbCheckResult(data);
      await refreshSetupStatus();
    } catch (err) {
      setDbCheckError(getApiErrorMessage(err, 'Failed to check database connection.'));
    } finally {
      setCheckingDb(false);
    }
  }, [refreshSetupStatus]);

  const runDbInit = useCallback(async () => {
    setInitializingDb(true);
    setDbInitError(null);
    try {
      const res = await api.post('/setup/initialize-database');
      const data = res.data.data as DatabaseInitializationResponse;
      setDbInitResult(data);
      await refreshSetupStatus();
      toast.success('Database initialized and migrations verified');
    } catch (err) {
      setDbInitError(getApiErrorMessage(err, 'Database initialization failed.'));
    } finally {
      setInitializingDb(false);
    }
  }, [refreshSetupStatus]);

  const runVerification = useCallback(async () => {
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await api.get('/setup/verify');
      setVerification(res.data.data as InstallationVerificationResult);
    } catch (err) {
      setVerifyError(getApiErrorMessage(err, 'Verification failed.'));
    } finally {
      setVerifying(false);
    }
  }, []);

  // Auto-run checks when landing on Step 2, Step 3, or Step 6
  useEffect(() => {
    if (step === 2 && !dbCheckResult && !checkingDb) {
      runDbCheck();
    }
  }, [step, dbCheckResult, checkingDb, runDbCheck]);

  useEffect(() => {
    if (
      step === 3 &&
      !dbInitResult &&
      !initializingDb &&
      !setupStatus?.tablesInitialized
    ) {
      runDbInit();
    }
  }, [step, dbInitResult, initializingDb, setupStatus?.tablesInitialized, runDbInit]);

  useEffect(() => {
    if (step === 6 && !verifying) {
      runVerification();
    }
  }, [step, runVerification]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCreateAdmin = async (values: AdminFormValues) => {
    setCreatingAdmin(true);
    setAdminError(null);
    try {
      await api.post('/setup/create-admin', values);
      await refreshSetupStatus();
      toast.success('Super Administrator account created');
      setStep(5);
    } catch (err) {
      setAdminError(getApiErrorMessage(err, 'Failed to create administrator account.'));
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleSaveInitialSettings = async (values: InitialSettingsFormValues) => {
    setSavingSettings(true);
    setSettingsError(null);
    try {
      await api.post('/setup/settings', {
        appName: values.appName,
        companyName: values.companyName,
        timezone: values.timezone,
        dateFormat: values.dateFormat,
        currency: values.currency,
        defaultLanguage: values.defaultLanguage,
      });
      await api.post('/setup/sample-data', { action: values.sampleDataAction });
      await refreshSetupStatus();
      toast.success(
        values.sampleDataAction === 'CLEAR'
          ? 'Settings saved & sample data cleared'
          : 'Initial settings saved'
      );
      setStep(6);
    } catch (err) {
      setSettingsError(getApiErrorMessage(err, 'Failed to save initial configuration.'));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleLaunchApplication = async () => {
    setCompleting(true);
    setVerifyError(null);
    try {
      await api.post('/setup/complete');
      await refreshSetupStatus();
      toast.success('Installation completed! Redirecting to sign in...');
      navigate('/login', { replace: true });
    } catch (err) {
      setVerifyError(getApiErrorMessage(err, 'Unable to finalize installation.'));
    } finally {
      setCompleting(false);
    }
  };

  const isRecoveryError =
    setupStatus?.status === 'API_UNREACHABLE' ||
    setupStatus?.status === 'DB_UNAVAILABLE' ||
    setupStatus?.status === 'DB_AUTH_FAILED' ||
    setupStatus?.status === 'DB_PERMISSION_ERROR';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Installer Header */}
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Wrench className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {setupStatus?.appName || 'Service Center Management'}
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                First-Time System Installation Wizard
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              v{setupStatus?.appVersion || '1.0.0'}
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              title="Toggle light/dark theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 py-6 sm:py-10 px-4 sm:px-6">
        <div className="mx-auto max-w-4xl space-y-6">
          {/* API / Database Recovery Alert Screen */}
          {isRecoveryError && setupStatus?.status === 'API_UNREACHABLE' ? (
            <div className="rounded-2xl border border-red-200 bg-white p-6 sm:p-8 shadow-sm dark:border-red-900/60 dark:bg-slate-900 space-y-4">
              <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
                <AlertTriangle className="w-6 h-6 shrink-0" />
                <h2 className="text-lg font-bold">System Service Unavailable</h2>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {setupStatus.errorMessage ||
                  'The backend API server is currently unreachable. Start the backend server and retry.'}
              </p>
              <Button
                onClick={async () => {
                  await refreshSetupStatus();
                  runDbCheck();
                }}
                loading={checkingDb}
              >
                <RefreshCw className="w-4 h-4" /> Retry Connection
              </Button>
            </div>
          ) : (
            <>
              {/* Step Progress Bar */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {STEPS.map((s) => {
                    const Icon = s.icon;
                    const isActive = step === s.id;
                    const isDone = step > s.id;
                    return (
                      <div
                        key={s.id}
                        className={`flex items-center gap-2 rounded-xl px-2.5 py-2 border transition-colors ${
                          isActive
                            ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                            : isDone
                            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-400'
                            : 'border-transparent text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        <div
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            isActive
                              ? 'bg-blue-600 text-white'
                              : isDone
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {isDone ? <Check className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
                            Step {s.id}
                          </div>
                          <div className="text-xs font-semibold truncate">{s.label}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Active Step Card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                {step === 1 && (
                  <WelcomeStep
                    appName={setupStatus?.appName || 'Service Center Management'}
                    appVersion={setupStatus?.appVersion || '1.0.0'}
                    logoUrl={setupStatus?.logoUrl}
                    onStart={() => {
                      setStep(2);
                      runDbCheck();
                    }}
                  />
                )}

                {step === 2 && (
                  <DatabaseCheckStep
                    checking={checkingDb}
                    result={dbCheckResult}
                    error={dbCheckError}
                    onRetry={runDbCheck}
                    onBack={() => setStep(1)}
                    onNext={() => setStep(3)}
                  />
                )}

                {step === 3 && (
                  <DatabaseInitStep
                    initializing={initializingDb}
                    initialized={Boolean(dbInitResult || setupStatus?.tablesInitialized)}
                    initResult={dbInitResult}
                    error={dbInitError}
                    onInitialize={runDbInit}
                    onBack={() => setStep(2)}
                    onNext={() => setStep(4)}
                  />
                )}

                {step === 4 && (
                  <AdminAccountStep
                    adminExists={Boolean(setupStatus?.adminExists)}
                    submitting={creatingAdmin}
                    error={adminError}
                    onSubmit={handleCreateAdmin}
                    onBack={() => setStep(3)}
                    onNextExisting={() => setStep(5)}
                  />
                )}

                {step === 5 && (
                  <InitialSettingsStep
                    initialValues={{
                      appName: setupStatus?.appName || 'Service Center Management',
                      companyName: setupStatus?.companyName || 'VK MEDIALINE',
                      timezone: setupStatus?.timezone || 'Asia/Kolkata',
                      dateFormat: setupStatus?.dateFormat || 'DD-MM-YYYY',
                      currency: setupStatus?.currency || 'INR',
                      defaultLanguage: setupStatus?.defaultLanguage || 'en',
                      sampleDataAction:
                        setupStatus?.sampleDataChoice === 'CLEAR' ? 'CLEAR' : 'KEEP',
                    }}
                    sampleTotalCount={
                      dbInitResult?.sampleCounts?.total ?? setupStatus?.sampleCounts?.total ?? 0
                    }
                    currencies={setupStatus?.supportedOptions?.currencies}
                    dateFormats={setupStatus?.supportedOptions?.dateFormats}
                    languages={setupStatus?.supportedOptions?.languages}
                    submitting={savingSettings}
                    error={settingsError}
                    onSubmit={handleSaveInitialSettings}
                    onBack={() => setStep(4)}
                  />
                )}

                {step === 6 && (
                  <VerificationLaunchStep
                    verifying={verifying}
                    completing={completing}
                    verification={verification}
                    error={verifyError}
                    onReverify={runVerification}
                    onBack={() => setStep(5)}
                    onLaunch={handleLaunchApplication}
                  />
                )}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
