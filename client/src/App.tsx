import { useEffect, useState } from "react";
import Admin from "./pages/Admin";
import { api, getStoredToken, storeAuth, type AuthUser } from "./lib/api";
import { appPath } from "./lib/appPath";
import Kds from "./pages/Kds";
import Kiosk from "./pages/Kiosk";
import Login from "./pages/Login";
import TokenDisplay from "./pages/TokenDisplay";

import SuperAdmin from "./pages/SuperAdmin";

function AdminPortal() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(() => Boolean(getStoredToken()));
  const [error, setError] = useState("");

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    let active = true;
    api.me(token).then(({ user }) => {
      if (!active || getStoredToken() !== token) return;
      storeAuth(token, user);
      setUser(user);
    }).catch((err) => {
      if (active) setError(err.message);
    }).finally(() => {
      if (active) setChecking(false);
    });
    return () => { active = false; };
  }, []);

  if (checking) return <p role="status">Checking sign-in...</p>;
  if (!user) return <Login title="Admin Login" initialError={error} onLogin={(_, account) => setUser(account)} />;
  if (user.role === "super_admin" && !new URLSearchParams(location.search).get("client")) {
    return <SuperAdmin />;
  }
  return <Admin />;
}

function AdminRedirect() {
  useEffect(() => { window.location.replace(appPath("admin")); }, []);
  return null;
}

export default function App() {
  const base = import.meta.env.BASE_URL;
  const pathname = window.location.pathname;
  if (import.meta.env.MODE === "demo" && !pathname.startsWith(base)) {
    return <a href={base}>Open Food Kiosk demo</a>;
  }
  const path = "/" + pathname.slice(base.length);

  if (path.startsWith("/super-admin") || path.startsWith("/login")) return <AdminRedirect />;
  if (path.startsWith("/admin")) return <AdminPortal />;
  if (path.startsWith("/kds")) return <Kds />;
  if (path.startsWith("/display")) return <TokenDisplay />;
  return <Kiosk />;
}
