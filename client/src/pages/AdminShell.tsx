import "./portal.css";
import "./management.css";
import { appPath } from "../lib/appPath";
import { useState, useEffect, type ReactNode } from "react";
import {
  Home,
  Moon,
  Sun,
  Users,
  Network,
  PcCase,
  CreditCard,
  Activity,
  Download,
  ChevronDown,
  Store,
  ClipboardList,
  Receipt,
  Utensils,
  Menu,
  LogOut,
} from "lucide-react";
import { clearAuth, getStoredUser, getStoredToken, request } from "../lib/api";
const icons: Record<string, typeof Store> = {
  Dashboard: Home,
  Clients: Users,
  Projects: Network,
  Kiosks: PcCase,
  Report: CreditCard,
  "Kiosk Updates": Download,
  Products: Utensils,
  Orders: Receipt,
  Reports: ClipboardList,
  Analytics: Activity,
};
export default function AdminShell({
  title,
  pages,
  current,
  fleet = false,
  dashboardFilter,
  onPage,
  children,
}: {
  title: string;
  pages: string[];
  current: string;
  fleet?: boolean;
  dashboardFilter?: ReactNode;
  onPage: (page: string) => void;
  children: ReactNode;
}) {
  const overview = current === "Dashboard";
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem("food-dashboard-theme") === "dark"; }
    catch { return false; }
  });
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(false);
  const account = getStoredUser();
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  function signOut() {
    clearAuth();
    location.replace(appPath("admin"));
  }
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setProfile(false);
        setOpen(false);
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const headings: Record<string, string> = {
    Clients: "Client Management",
    Projects: "Project Management",
    Kiosks: "Kiosk Management",
    Analytics: "Graphical Analytics",
  };
  return (
    <div className={"food-admin" + (fleet ? " fleet" : "") + (overview ? " overview" : "")}
      data-theme={overview && dark ? "dark" : "light"}>
      <header className="topbar admin-topbar">
        <div className="brand">
          <div className="brand-logo-full-card">
            <img
              className="brand-logo-full"
              src={appPath("assets/aarya-innovtech-logo-full.png")}
              alt="Aarya Innovtech"
            />
          </div>
        </div>
        <div className="topbar-page-title">
          <h1>{headings[current] || current}</h1>
          {!fleet && <p>{title}</p>}
        </div>
        <div className="topbar-actions">
          <button
            className="mobile-nav-toggle"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => {
              setOpen(!open);
              setProfile(false);
            }}
          >
            <Menu />
          </button>
          {overview && dashboardFilter}
          {overview && (
            <button
              type="button"
              className="dashboard-theme"
              aria-label="Dark dashboard"
              aria-pressed={dark}
              title={dark ? "Light dashboard" : "Dark dashboard"}
              onClick={() => {
                setDark(!dark);
                try { localStorage.setItem("food-dashboard-theme", dark ? "light" : "dark"); }
                catch { /* Use this session's theme when storage is disabled. */ }
              }}
            >
              {dark ? <Sun size={24} /> : <Moon size={24} />}
            </button>
          )}
          <div className="profile-menu-container">
            <button
              className="profile-avatar-button"
              aria-expanded={profile}
              onClick={() => setProfile(!profile)}
            >
              <span className="avatar-circle">
                {account?.role === "super_admin"
                  ? "SA"
                  : account?.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="profile-name">
                {fleet ? "Super Admin" : account?.name}
              </span>
              <ChevronDown size={16} />
            </button>
            {profile && (
              <div className="profile-dropdown-menu">
                <div className="profile-dropdown-header">
                  <strong>{title}</strong>
                  <span>{account?.email}</span>
                </div>
                <button
                  className="profile-dropdown-item"
                  onClick={() => {
                    setProfile(false);
                    setMessage("");
                    setChanging(true);
                  }}
                >
                  Change password
                </button>
                <button
                  className="profile-dropdown-item danger"
                  onClick={signOut}
                >
                  <LogOut size={16} /> Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      {changing && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          aria-label="Change password"
          className="product-dialog"
          onCancel={() => setChanging(false)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const currentPassword = form.get("current");
              const newPassword = form.get("new");
              if (newPassword !== form.get("confirm"))
                return setMessage("Passwords do not match.");
              setSaving(true);
              setMessage("");
              try {
                await request("/auth/password", {
                  method: "POST",
                  token: getStoredToken()!,
                  body: JSON.stringify({ currentPassword, newPassword }),
                });
                signOut();
              } catch (err) {
                setMessage((err as Error).message);
              } finally {
                setSaving(false);
              }
            }}
          >
            <header>
              <h2>Change password</h2>
            </header>
            <div className="editor-fields">
              <p className="wide">
                Choose a unique password. You will need to sign in again on all
                devices.
              </p>
              <label className="wide">
                Current password
                <input
                  type="password"
                  required
                  name="current"
                  autoComplete="current-password"
                />
              </label>
              <label>
                New password
                <input
                  type="password"
                  required
                  minLength={6}
                  maxLength={72}
                  name="new"
                  autoComplete="new-password"
                />
              </label>
              <label>
                Confirm new password
                <input
                  type="password"
                  required
                  minLength={6}
                  maxLength={72}
                  name="confirm"
                  autoComplete="new-password"
                />
              </label>
            </div>
            <footer>
              {message && <p role="alert">{message}</p>}
              <button
                type="button"
                className="secondary-button"
                disabled={saving}
                onClick={() => setChanging(false)}
              >
                Cancel
              </button>
              <button className="primary-button" disabled={saving}>
                {saving ? "Saving…" : "Save password"}
              </button>
            </footer>
          </form>
        </dialog>
      )}
      <main className="main admin-screen">
        <div className="admin-layout">
          {open && (
            <button
              className="admin-nav-backdrop is-open"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
            />
          )}
          <nav className={"admin-nav " + (open ? "is-open" : "")}>
            <div className="admin-nav-group">
              <div className="admin-nav-label">MAIN MENU</div>
              {pages.map((page) => {
                const Icon = icons[page] || Store;
                return (
                  <button
                    key={page}
                    aria-current={current === page ? "page" : undefined}
                    className={current === page ? "active" : ""}
                    onClick={() => {
                      onPage(page);
                      setOpen(false);
                      setProfile(false);
                      window.scrollTo(0, 0);
                    }}
                  >
                    <span className="admin-nav-icon">
                      <Icon size={22} />
                    </span>
                    {page}
                  </button>
                );
              })}
            </div>
            <div className="admin-nav-footer">
              <div className="sidebar-user-card">
                <button className="sidebar-logout-btn" onClick={signOut}>
                  <LogOut size={16} /> Logout
                </button>
              </div>
            </div>
          </nav>
          <section className="admin-main">{children}</section>
        </div>
      </main>
    </div>
  );
}
