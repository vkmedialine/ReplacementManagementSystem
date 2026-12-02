import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { SetupProvider, useSetup } from './hooks/useSetup';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import { AppLayout } from './layouts/AppLayout';
import { SetupWizardPage } from './pages/SetupWizardPage';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { CustomersPage } from './pages/CustomersPage';
import { DevicesPage } from './pages/DevicesPage';
import { JobsPage } from './pages/JobsPage';
import { JobDetailPage } from './pages/JobDetailPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { InventoryPage } from './pages/InventoryPage';
import { TechniciansPage } from './pages/TechniciansPage';
import { WhatsappPage } from './pages/WhatsappPage';
import { ReplacementsPage } from './pages/ReplacementsPage';
import { ReportsPage } from './pages/ReportsPage';
import { TrackJobPage } from './pages/TrackJobPage';
import { SettingsPage } from './pages/SettingsPage';

function LoadingScreen({ message = 'Checking System Configuration...' }: { message?: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="text-sm text-slate-500 animate-pulse">{message}</div>
    </div>
  );
}

function SetupRoute({ children }: { children: React.ReactNode }) {
  const { setupStatus, setupLoading } = useSetup();
  const { user, loading: authLoading } = useAuth();

  if (setupLoading || (setupStatus?.isCompleted && authLoading)) {
    return <LoadingScreen />;
  }
  if (setupStatus?.isCompleted) {
    return <Navigate to={user ? '/' : '/login'} replace />;
  }
  return <>{children}</>;
}

function ConfiguredPublicRoute({
  children,
  redirectAuthenticated = false,
}: {
  children: React.ReactNode;
  redirectAuthenticated?: boolean;
}) {
  const { setupStatus, setupLoading } = useSetup();
  const { user, loading: authLoading } = useAuth();

  if (setupLoading || (setupStatus?.isCompleted && authLoading)) {
    return <LoadingScreen />;
  }
  if (!setupStatus?.isCompleted) {
    return <Navigate to="/setup" replace />;
  }
  if (redirectAuthenticated && user) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { setupStatus, setupLoading } = useSetup();
  const { user, loading: authLoading } = useAuth();

  if (setupLoading || authLoading) {
    return <LoadingScreen message="Loading Service Center System..." />;
  }
  if (!setupStatus?.isCompleted) {
    return <Navigate to="/setup" replace />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function FallbackRedirect() {
  const { setupStatus, setupLoading } = useSetup();
  const { user, loading: authLoading } = useAuth();

  if (setupLoading || (setupStatus?.isCompleted && authLoading)) {
    return <LoadingScreen />;
  }
  if (!setupStatus?.isCompleted) {
    return <Navigate to="/setup" replace />;
  }
  return <Navigate to={user ? '/' : '/login'} replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <SetupProvider>
        <AuthProvider>
          <BrowserRouter>
            <Toaster richColors position="top-right" />
            <Routes>
              {/* First-Time Installation Wizard (locked once installed) */}
              <Route
                path="/setup"
                element={
                  <SetupRoute>
                    <SetupWizardPage />
                  </SetupRoute>
                }
              />

              {/* Public Routes (available after installation completes) */}
              <Route
                path="/login"
                element={
                  <ConfiguredPublicRoute redirectAuthenticated>
                    <LoginPage />
                  </ConfiguredPublicRoute>
                }
              />
              <Route
                path="/track-job"
                element={
                  <ConfiguredPublicRoute>
                    <TrackJobPage />
                  </ConfiguredPublicRoute>
                }
              />

              {/* Authenticated App Shell */}
              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<DashboardPage />} />
                <Route path="/dashboard" element={<Navigate to="/" replace />} />
                <Route path="/replacements" element={<ReplacementsPage />} />
                <Route path="/customers" element={<CustomersPage />} />
                <Route path="/devices" element={<DevicesPage />} />
                <Route path="/jobs" element={<JobsPage />} />
                <Route path="/jobs/:id" element={<JobDetailPage />} />
                <Route path="/payments" element={<PaymentsPage />} />
                <Route path="/inventory" element={<InventoryPage />} />
                <Route path="/technicians" element={<TechniciansPage />} />
                <Route path="/whatsapp" element={<WhatsappPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>

              <Route path="*" element={<FallbackRedirect />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </SetupProvider>
    </ThemeProvider>
  );
}
