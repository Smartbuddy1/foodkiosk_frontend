import { appPath } from "../lib/appPath";
import { useState, useEffect, type ReactNode } from "react";
import {
  LayoutDashboard,
  Store,
  Monitor,
  ChartColumn,
  ClipboardList,
  Utensils,
  Menu,
  LogOut,
} from "lucide-react";
import { clearAuth,getStoredUser } from "../lib/api";
const icons: Record<string, typeof Store> = {
  Dashboard: LayoutDashboard,
  Clients: Store,
  Kiosks: Monitor,
  Products: Utensils,
  Orders: Utensils,
  Reports: ClipboardList,
  Analytics: ChartColumn,
};
export default function AdminShell({
  title,
  pages,
  current,
  onPage,
  children,
}: {
  title: string;
  pages: string[];
  current: string;
  onPage: (page: string) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [profile,setProfile]=useState(false);
  const account=getStoredUser();
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = appPath("admin-theme.css");
    document.head.append(link);
    document.body.classList.add("admin-page", "admin-mode");
    return () => {
      link.remove();
      document.body.classList.remove("admin-page", "admin-mode");
    };
  }, []);
  return (
    <div className="app-shell admin-shell">
      <header className="topbar admin-topbar">
        <div className="brand"><div className="brand-logo-full-card">
          <img
            className="brand-logo-full"
            src={appPath("assets/aarya-innovtech-logo-full.png")}
            alt="Aarya Innovtech"
          />
        </div>
        </div><div className="topbar-page-title">
          <h1>{current}</h1>
          <p>{title}</p>
        </div>
        <div className="topbar-actions">
          <button
            className="mobile-nav-toggle"
            aria-label="Menu"
            onClick={() => setOpen(!open)}
          >
            <Menu />
          </button>
          <div className="profile-menu-container"><button className="profile-avatar-button" aria-expanded={profile} onClick={()=>setProfile(!profile)}><span className="avatar-circle">{account?.name.slice(0,2).toUpperCase()}</span><span className="profile-name">{account?.name}</span></button>
            {profile && <div className="profile-dropdown-menu"><div className="profile-dropdown-header"><strong>{title}</strong><span>{account?.email}</span></div><button className="profile-dropdown-item danger" onClick={()=>{clearAuth();location.href=appPath("admin")}}><LogOut size={16}/> Logout</button></div>}
          </div>
        </div>
      </header>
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
                    className={current === page ? "active" : ""}
                    onClick={() => {
                      onPage(page);
                      setOpen(false);
                    }}
                  >
                    <span className="admin-nav-icon">
                      <Icon size={20} />
                    </span>
                    {page}
                  </button>
                );
              })}
            </div>
            <div className="admin-nav-footer"><div className="sidebar-user-card"><button className="sidebar-logout-btn" onClick={()=>{clearAuth();location.href=appPath("admin")}}><LogOut size={16}/> Logout</button></div></div>
          </nav>
          <section className="admin-main"><div className="admin-header"><div><h1 className="page-title">{current==="Dashboard"?<>Welcome to <span style={{color:"#2563eb"}}>Dashboard</span></>:current}</h1>{current==="Dashboard" && <p className="page-subtitle">Hello Admin, here is your system overview.</p>}</div></div>{children}</section>
        </div>
      </main>
    </div>
  );
}
