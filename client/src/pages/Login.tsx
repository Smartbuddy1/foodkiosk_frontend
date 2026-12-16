import { appPath } from "../lib/appPath";
import { FormEvent, useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, Lock, User, Sun, Moon } from "lucide-react";
import { api, storeAuth, type AuthUser } from "../lib/api";

type LoginProps = {
  initialError?: string;
  onLogin: (token: string, user: AuthUser) => void;
  title?: string;
  kitchen?: boolean;
};

export default function Login({ onLogin, initialError = "", title = "Staff Login", kitchen = false }: LoginProps) {
  useEffect(()=>{if(kitchen)return;document.body.classList.add("admin-mode","admin-page");return ()=>document.body.classList.remove("admin-mode","admin-page")},[kitchen]);
  const [dark,setDark]=useState(false);
  const [visible,setVisible]=useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await api.login(email, password);
      storeAuth(response.token, response.user);
      if (kitchen && response.user.role === "super_admin") {
        window.location.replace(appPath("admin"));
        return;
      }
      onLogin(response.token, response.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  if (kitchen) return <main className="min-h-screen bg-cream text-ink"><div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5">
    <header className="mb-7 flex items-center gap-3"><img className="h-16 w-24 rounded-md border border-amber-200 bg-white object-contain p-1 shadow-sm" src={appPath("aarya-innovtech-logo.jpeg")} alt="Aarya Innovtech"/><div><p className="text-sm uppercase tracking-[0.2em] text-steel">Aarya Innovtech</p><h1 className="text-4xl font-bold">{title}</h1></div></header>
    <form className="rounded-lg border border-amber-200 bg-white p-5 shadow-kiosk" onSubmit={handleSubmit}>
      <label className="block font-bold">Email<input className="mb-4 mt-2 h-14 w-full rounded-md border border-amber-200 px-4" required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label className="block font-bold">Password<input className="mb-4 mt-2 h-14 w-full rounded-md border border-amber-200 px-4" required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
      {error && <p role="alert" className="mb-4 bg-red-50 p-3 text-red-700">{error}</p>}
      <button className="w-full rounded-md bg-ink px-5 py-3 text-lg font-bold text-white" disabled={loading}>{loading?"Signing in":"Sign In"}</button>
    </form></div></main>;

  return <div className="app-shell admin-shell login-app-shell"><link rel="stylesheet" href={appPath("admin-theme.css")}/><main className="main admin-screen">
    <div className={"login-view "+(dark?"login-theme-dark":"")}>
      <button className="login-theme-toggle" aria-label="Change theme" onClick={()=>setDark(!dark)}>{dark?<Sun/>:<Moon/>}</button>
      <form className="login-panel" onSubmit={handleSubmit}>
        <img className="login-logo" src={appPath("assets/aarya-innovtech-logo-full.png")} alt="Aarya Innovtech"/>
        <h1 className="login-title">Welcome</h1><p className="login-subtitle">{title}</p>
        {error && <div role="alert" className="empty-note">{error}</div>}
        <label className="login-field"><span className="login-field-label">Email</span><span className="login-input-wrap"><User size={18}/><input required type="email" placeholder="Enter your email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></span></label>
        <label className="login-field"><span className="login-field-label">Password</span><span className="login-input-wrap"><Lock size={18}/><input required type={visible?"text":"password"} placeholder="Enter your password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/><button className="login-password-toggle" type="button" aria-label={visible?"Hide password":"Show password"} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label>
        <button className="login-submit" disabled={loading}>{loading?"Signing in":"Login to Continue"} <ArrowRight size={18}/></button>
      </form>
    </div></main></div>;
}
