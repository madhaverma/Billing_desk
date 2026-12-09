import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { AppShell } from "./components/AppShell";
import { LoadingState } from "./components/ui";
import { AdminClientDetailPage, AdminClientsPage, AdminOverviewPage } from "./pages/AdminPages";
import { BillDetailPage, BillEditorPage, BillPrintPage, BillsPage } from "./pages/BillPages";
import { BuyerPage } from "./pages/BuyerPage";
import { ClientDashboardPage } from "./pages/ClientDashboardPage";
import { LoginPage } from "./pages/LoginPage";
import { PasswordChangePage } from "./pages/PasswordChangePage";
import { ActivityPage, OnboardingPage, SettingsPage } from "./pages/SettingsPages";

function Authenticated() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingState label="Restoring your workspace" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (user.mustChangePassword && location.pathname !== "/change-password") {
    return <Navigate to="/change-password" replace state={{ from: location }} />;
  }
  return <Outlet />;
}

function RoleGate({
  role,
  incompleteOnly = false,
}: {
  role: "admin" | "client";
  incompleteOnly?: boolean;
}) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  const setupIncomplete = !user.onboardingCompleted || !user.bankDetailsCompleted;
  if (user.role !== role) {
    return <Navigate to={user.role === "admin" ? "/admin" : setupIncomplete ? "/setup" : "/app"} replace />;
  }
  if (role === "client" && incompleteOnly !== setupIncomplete) {
    return <Navigate to={setupIncomplete ? "/setup" : "/app"} replace />;
  }
  return <Outlet />;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState label="Restoring your workspace" />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  const setupIncomplete = !user.onboardingCompleted || !user.bankDetailsCompleted;
  return <Navigate to={user.role === "admin" ? "/admin" : setupIncomplete ? "/setup" : "/app"} replace />;
}

function NotFound() {
  return (
    <main className="not-found">
      <span className="not-found__code">404</span>
      <h1>This page isn’t here</h1>
      <p>The address may have changed, or the page may have been removed.</p>
      <a className="button button--primary" href="/">Return to workspace</a>
    </main>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<Authenticated />}>
        <Route path="/change-password" element={<PasswordChangePage />} />
        <Route element={<RoleGate role="client" incompleteOnly />}>
          <Route path="/setup" element={<OnboardingPage />} />
        </Route>
        <Route element={<RoleGate role="admin" />}>
          <Route path="/admin" element={<AppShell role="admin" />}>
            <Route index element={<AdminOverviewPage />} />
            <Route path="clients" element={<AdminClientsPage />} />
            <Route path="clients/:clientId" element={<AdminClientDetailPage />} />
          </Route>
        </Route>
        <Route element={<RoleGate role="client" />}>
          <Route path="/app" element={<AppShell role="client" />}>
            <Route index element={<ClientDashboardPage />} />
            <Route path="bills" element={<BillsPage />} />
            <Route path="bills/new" element={<BillEditorPage />} />
            <Route path="bills/:billId/edit" element={<BillEditorPage />} />
            <Route path="bills/:billId/print" element={<BillPrintPage />} />
            <Route path="bills/:billId" element={<BillDetailPage />} />
            <Route path="buyers" element={<BuyerPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="activity" element={<ActivityPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
