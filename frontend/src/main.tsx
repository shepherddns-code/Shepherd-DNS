import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './index.css';

// Auth pages
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { SetupWizard } from './pages/auth/SetupWizard';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';

// Dashboard pages
import { AppLayout } from './components/layout/AppLayout';
import { OverviewPage } from './pages/dashboard/OverviewPage';
import { FamilyPage } from './pages/dashboard/FamilyPage';
import { DevicesPage } from './pages/dashboard/DevicesPage';
import { RoomsPage } from './pages/dashboard/RoomsPage';
import { RulesPage } from './pages/dashboard/RulesPage';
import { SchedulesPage } from './pages/dashboard/SchedulesPage';
import { ServicesPage } from './pages/dashboard/ServicesPage';
import { ActivityPage } from './pages/dashboard/ActivityPage';
import { ReviewPage } from './pages/dashboard/ReviewPage';
import { ReportsPage } from './pages/dashboard/ReportsPage';
import { SettingsPage } from './pages/dashboard/SettingsPage';
import { ProfilesPage } from './pages/dashboard/ProfilesPage';
import { DeviceDetailPage } from './pages/dashboard/DeviceDetailPage';
import { RouterSetupPage } from './pages/dashboard/RouterSetupPage';

// Error boundary
import { PageErrorBoundary } from './components/ui/ErrorBoundary';
import { ToastContainer } from './components/ui/ToastContainer';

// Auth guard
import { useAuthStore } from './stores/auth';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      // Show stale data while revalidating — better UX
      refetchOnWindowFocus: false,
    },
  },
});

function AuthGuard({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function GuestGuard({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  if (isAuthenticated) return <Navigate to="/" replace />;
  return <>{children}</>;
}

// Wrap each page in its own error boundary so one broken page doesn't crash the whole app
function Page({ children }: { children: React.ReactNode }) {
  return <PageErrorBoundary>{children}</PageErrorBoundary>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastContainer />
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<GuestGuard><LoginPage /></GuestGuard>} />
          <Route path="/register" element={<GuestGuard><RegisterPage /></GuestGuard>} />
          <Route path="/forgot-password" element={<GuestGuard><ForgotPasswordPage /></GuestGuard>} />
          {/* Reset and verify don't need guards — Supabase token is in the URL hash */}
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />

          {/* Setup wizard */}
          <Route path="/setup" element={<AuthGuard><SetupWizard /></AuthGuard>} />

          {/* Main dashboard */}
          <Route path="/" element={<AuthGuard><AppLayout /></AuthGuard>}>
            <Route index element={<Page><OverviewPage /></Page>} />
            <Route path="family" element={<Page><FamilyPage /></Page>} />
            <Route path="devices" element={<Page><DevicesPage /></Page>} />
            <Route path="devices/:id" element={<Page><DeviceDetailPage /></Page>} />
            <Route path="rooms" element={<Page><RoomsPage /></Page>} />
            <Route path="rules" element={<Page><RulesPage /></Page>} />
            <Route path="schedules" element={<Page><SchedulesPage /></Page>} />
            <Route path="services" element={<Page><ServicesPage /></Page>} />
            <Route path="activity" element={<Page><ActivityPage /></Page>} />
            <Route path="review" element={<Page><ReviewPage /></Page>} />
            <Route path="reports" element={<Page><ReportsPage /></Page>} />
            <Route path="settings" element={<Page><SettingsPage /></Page>} />
            <Route path="profiles" element={<Page><ProfilesPage /></Page>} />
            <Route path="router-setup" element={<Page><RouterSetupPage /></Page>} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
