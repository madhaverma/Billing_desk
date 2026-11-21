import { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Building2,
  ChevronDown,
  FilePlus2,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { api } from "../lib/api";
import type { ClientProfile, SessionUser } from "../types";
import { ErrorNotice, initials } from "./ui";

type AppShellProps = {
  role: SessionUser["role"];
};

const clientNavigation = [
  { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/app/bills", label: "Bills", icon: FileText },
  { to: "/app/buyers", label: "Buyers", icon: Users },
  { to: "/app/settings", label: "Company settings", icon: Settings },
  { to: "/app/activity", label: "Activity", icon: Activity },
];

const adminNavigation = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/admin/clients", label: "Client accounts", icon: Building2 },
];

export function AppShell({ role }: AppShellProps) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [companyError, setCompanyError] = useState("");
  const [profileLoadKey, setProfileLoadKey] = useState(0);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("billing-theme");
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const navigation = role === "admin" ? adminNavigation : clientNavigation;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("billing-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (role !== "client") return;
    let active = true;
    setCompanyError("");
    void api<{ profile: ClientProfile }>("/client/profile")
      .then(({ profile }) => {
        if (active) {
          setCompanyName(profile.tradeName || profile.legalName);
          setCompanyError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setCompanyName("");
          setCompanyError(error instanceof Error ? error.message : "Company details could not be loaded.");
        }
      });
    return () => {
      active = false;
    };
  }, [role, profileLoadKey]);

  useEffect(() => setMobileOpen(false), [location.pathname]);

  async function handleSignOut() {
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch (error) {
      navigate("/login", { replace: true, state: { error: error instanceof Error ? error.message : "Sign out failed." } });
    }
  }

  return (
    <div className="app-shell">
      <button
        className="mobile-menu-button"
        type="button"
        aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
        aria-expanded={mobileOpen}
        onClick={() => setMobileOpen((open) => !open)}
      >
        {mobileOpen ? <X size={20} /> : <Menu size={20} />}
      </button>
      {mobileOpen && (
        <button
          className="sidebar-scrim"
          aria-label="Close navigation"
          type="button"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside className={`sidebar${mobileOpen ? " sidebar--open" : ""}`}>
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="brand-name">Billing desk</span>
          <span className="brand-caption">{role === "admin" ? "Platform" : "Workspace"}</span>
        </div>

        <div className="sidebar-context">
          <span className="sidebar-context__icon">
            {role === "admin" ? <Building2 size={17} /> : <span className="company-dot" />}
          </span>
          <span className="sidebar-context__text">
            <strong>{role === "admin" ? "Administration" : companyName || "Company workspace"}</strong>
            <small>{role === "admin" ? "Account management" : "Billing workspace"}</small>
          </span>
          <ChevronDown aria-hidden="true" size={15} />
        </div>

        <p className="nav-label">Workspace</p>
        <nav className="primary-nav" aria-label="Main navigation">
          {navigation.map(({ to, label, icon: Icon, ...props }) => (
            <NavLink
              key={to}
              to={to}
              end={"end" in props ? props.end : false}
              className={({ isActive }) => `nav-link${isActive ? " nav-link--active" : ""}`}
            >
              <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
          {role === "client" && (
            <NavLink to="/app/bills/new" className="nav-link nav-link--create">
              <FilePlus2 aria-hidden="true" size={18} strokeWidth={1.8} />
              <span>Create a bill</span>
            </NavLink>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-help">
            <div className="sidebar-help__top">
              <span className="help-indicator" />
              <span>Workspace status</span>
            </div>
            <p>{role === "admin" ? "Admin access is active." : "Your company records stay in this workspace."}</p>
            {role === "admin" && <ArrowUpRight aria-hidden="true" size={16} />}
          </div>
          <button className="profile-menu" type="button" onClick={() => void handleSignOut()}>
            <span className="avatar">{initials(user?.name ?? "")}</span>
            <span className="profile-menu__copy">
              <strong>{user?.name}</strong>
              <small>{role === "admin" ? "Administrator" : user?.email}</small>
            </span>
            <LogOut aria-hidden="true" size={17} />
          </button>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar__crumb">
            <span>{role === "admin" ? "Platform" : companyName || "Workspace"}</span>
            <span className="crumb-separator">/</span>
            <span className="topbar__current">{getCurrentLabel(location.pathname)}</span>
          </div>
          <div className="topbar__actions">
            <span className="topbar-user">
              <span className="topbar-user__dot" />
              {role === "admin" ? "Admin workspace" : "Client workspace"}
            </span>
            <button
              className="icon-button theme-toggle"
              type="button"
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
              onClick={() => setTheme((current) => current === "light" ? "dark" : "light")}
            >
              {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
            </button>
          </div>
        </header>
        <main className="main-content" id="main-content" tabIndex={-1}>
          {companyError && <ErrorNotice message={`Company workspace details could not be loaded: ${companyError}`} onRetry={() => setProfileLoadKey((key) => key + 1)} />}
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function getCurrentLabel(path: string): string {
  if (path === "/admin" || path === "/app") return "Overview";
  if (path.includes("/clients/")) return "Client account";
  if (path.includes("/clients")) return "Client accounts";
  if (path.includes("/bills/new")) return "Create a bill";
  if (path.includes("/bills/") && path.includes("/print")) return "Print bill";
  if (path.includes("/bills/")) return "Bill details";
  if (path.includes("/bills")) return "Bills";
  if (path.includes("/buyers")) return "Buyers";
  if (path.includes("/settings")) return "Company settings";
  if (path.includes("/activity")) return "Activity";
  return "Workspace";
}
