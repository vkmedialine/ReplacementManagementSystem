export type SystemStatusCode =
  | 'FRESH_INSTALL'
  | 'SETUP_IN_PROGRESS'
  | 'COMPLETED'
  | 'DB_UNAVAILABLE'
  | 'DB_AUTH_FAILED'
  | 'DB_PERMISSION_ERROR'
  | 'API_UNREACHABLE';

export interface SetupCurrencyOption {
  code: string;
  label: string;
  symbol: string;
}

export interface SetupLanguageOption {
  code: string;
  label: string;
}

export interface SetupStatusResponse {
  status: SystemStatusCode;
  isCompleted: boolean;
  requiresSetup: boolean;
  databaseReachable?: boolean;
  databaseAuthenticated?: boolean;
  databasePermissionsValid?: boolean;
  databaseExists?: boolean;
  tablesInitialized?: boolean;
  migrationsApplied?: boolean;
  adminExists?: boolean;
  settingsConfigured?: boolean;
  sampleDataHandled?: boolean;
  sampleDataChoice?: 'PENDING' | 'KEEP' | 'CLEAR';
  sampleCounts?: {
    customers: number;
    devices: number;
    inventory: number;
    jobs: number;
    replacements: number;
    total: number;
  };
  currentStep?: number;
  appName: string;
  companyName: string;
  logoUrl: string | null;
  appVersion: string;
  timezone?: string;
  dateFormat?: string;
  currency?: string;
  defaultLanguage?: string;
  errorCode?: string;
  errorMessage?: string;
  completedAt?: string | null;
  supportedOptions?: {
    currencies: SetupCurrencyOption[];
    dateFormats: string[];
    languages: SetupLanguageOption[];
  };
}

export interface DatabaseValidationResult {
  serverStatus: 'CONNECTED' | 'FAILED';
  authStatus: 'SUCCESSFUL' | 'FAILED';
  permissionsStatus: 'VALID' | 'INVALID';
  databaseExists: boolean;
  canCreateDatabase: boolean;
  canWriteSchema: boolean;
  latencyMs: number;
  errorCode?: string;
  errorMessage?: string;
  checkedAt: string;
}

export interface DatabaseInitializationResponse {
  database: {
    databaseName: string;
    created: boolean;
    alreadyExisted: boolean;
  };
  migrations: {
    tablesCreatedCount: number;
    requiredTablesVerified: boolean;
    missingTables: string[];
    migrationsAppliedCount: number;
    essentialDataSeeded: boolean;
  };
  sampleCounts: {
    customers: number;
    devices: number;
    inventory: number;
    jobs: number;
    replacements: number;
    total: number;
  };
  status: SetupStatusResponse;
}

export interface VerificationCheckItem {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface InstallationVerificationResult {
  allPassed: boolean;
  checks: VerificationCheckItem[];
  summary: {
    appName: string;
    companyName: string;
    timezone: string;
    dateFormat: string;
    currency: string;
    defaultLanguage: string;
    sampleDataChoice: string;
  };
}
