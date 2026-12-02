import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import type { SetupStatusResponse } from '../types/setup';

interface SetupContextValue {
  setupStatus: SetupStatusResponse | null;
  setupLoading: boolean;
  refreshSetupStatus: () => Promise<SetupStatusResponse>;
}

const SetupContext = createContext<SetupContextValue | undefined>(undefined);

const FALLBACK_UNREACHABLE_STATUS: SetupStatusResponse = {
  status: 'API_UNREACHABLE',
  isCompleted: false,
  requiresSetup: true,
  databaseReachable: false,
  databaseAuthenticated: false,
  databasePermissionsValid: false,
  databaseExists: false,
  tablesInitialized: false,
  migrationsApplied: false,
  adminExists: false,
  settingsConfigured: false,
  sampleDataHandled: false,
  sampleDataChoice: 'PENDING',
  currentStep: 1,
  appName: 'Service Center Management',
  companyName: 'Service Center',
  logoUrl: null,
  appVersion: '1.0.0',
  errorCode: 'API_UNREACHABLE',
  errorMessage: 'Unable to reach the backend application server. Ensure the backend service is running.',
};

export function SetupProvider({ children }: { children: React.ReactNode }) {
  const [setupStatus, setSetupStatus] = useState<SetupStatusResponse | null>(null);
  const [setupLoading, setSetupLoading] = useState(true);

  const refreshSetupStatus = useCallback(async (): Promise<SetupStatusResponse> => {
    try {
      const res = await api.get('/setup/status');
      const data = res.data.data as SetupStatusResponse;
      setSetupStatus(data);
      if (data.appName || data.companyName) {
        document.title = data.appName || data.companyName;
      }
      return data;
    } catch {
      setSetupStatus(FALLBACK_UNREACHABLE_STATUS);
      return FALLBACK_UNREACHABLE_STATUS;
    } finally {
      setSetupLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSetupStatus();
  }, [refreshSetupStatus]);

  return (
    <SetupContext.Provider value={{ setupStatus, setupLoading, refreshSetupStatus }}>
      {children}
    </SetupContext.Provider>
  );
}

export function useSetup() {
  const ctx = useContext(SetupContext);
  if (!ctx) {
    throw new Error('useSetup must be used inside SetupProvider');
  }
  return ctx;
}
