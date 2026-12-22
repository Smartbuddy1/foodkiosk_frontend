import { appPath } from "../lib/appPath";
import SalesReports from "./SalesReports";
import {code, type Device} from "./FleetManagement";
import { ClientDashboard } from "./ClientDashboard";
import { statusColors } from "./chartData";
import AdminShell from "./AdminShell";
import Products from "./Products";
import Devices from "./Devices";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Download, UserPlus } from "lucide-react";
import type { AnalyticsSummaryDto, OrderDto, OrderStatus } from "@food/shared";
import { API_URL, request, api, clearAuth, getStoredToken, getStoredUser } from "../lib/api";
import { formatRupees, statusTone } from "../lib/format";

type Tab = "dashboard" | "menu" | "reports" | "orders" | "staff" | "analytics" | "settings" | "kiosks";

const statusOptions: OrderStatus[] = ["new", "preparing", "ready", "collected", "cancelled"];

export default function Admin() {
  const token = getStoredToken();
  const [retry, refresh] = useState(0);
  const [summary, setSummary] = useState<AnalyticsSummaryDto | null>(null);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [staff, setStaff] = useState<Array<Record<string, unknown>>>([]);
  const [settings, setSettings] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const user = getStoredUser();
  const sections:Record<string,Tab>={Dashboard:"dashboard",Products:"menu",Orders:"orders",Reports:"reports",Analytics:"analytics",Kiosks:"kiosks"};
  const scopedSuper=user?.role==="super_admin";
  if(scopedSuper) Object.assign(sections,{Staff:"staff",Settings:"settings"});
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const change = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const [route, query] = hash.slice(1).split("?");
  const filters = new URLSearchParams(query);
  const current = Object.keys(sections).find(page => page.toLowerCase() === route) || "Dashboard";
  const activeTab = sections[current];
  const selectedStatus = filters.get("status") || "";
  const status = statusColors.has(selectedStatus) || selectedStatus === "Unknown" ? selectedStatus : "";


  const [staffForm, setStaffForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "kitchen"
  });

  const [kioskId,setKioskId]=useState("");
  const [devices,setDevices]=useState<Device[]>([]);
  const orderParams = useMemo(() => {
    const params = new URLSearchParams();
    if(kioskId) params.set("kioskId",kioskId);
    if (statusFilter) params.set("status", statusFilter);
    if (paymentFilter) params.set("paymentMethod", paymentFilter);
    const query = params.toString();
    return query ? `?${query}` : "";
  }, [kioskId,paymentFilter, statusFilter]);

  useEffect(() => {
    let active = true;
    if (token) void api.settings(token).then(({settings})=>{
      if(active)setSettings(settings);
    }).catch(()=>{ /* Other tabs can still load independently. */ });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let live = true;
    setError("");
    async function load(currentToken: string) {
      if (activeTab === "dashboard" || activeTab === "orders") {
        const fleet = request<{ devices: typeof devices }>("/devices", { token: currentToken });
        if (activeTab === "dashboard") {
          const [data, list] = await Promise.all([api.adminSummary(currentToken, "?kioskId=" + encodeURIComponent(kioskId)), fleet]);
          if (live) { setSummary(data.summary); setDevices(list.devices); }
        } else {
          const [data, list] = await Promise.all([api.adminOrders(currentToken, orderParams), fleet]);
          if (live) { setOrders(data.orders); setDevices(list.devices); }
        }
      } else if (activeTab === "staff") {
        const data = await api.staff(currentToken);
        if (live) setStaff(data.staff);
      } else if (activeTab === "settings") {
        const data = await api.settings(currentToken);
        if (live) setSettings(data.settings);
      }
    }
    let running = false;
    async function reload() {
      if (running || !token) return;
      running = true;
      try {
        await load(token);
        if (live) setError("");
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : "Unable to load data");
      } finally { running = false; }
    }
    void reload();
    const timer = activeTab === "dashboard" ? window.setInterval(() => {
      if (!document.hidden) void reload();
    }, 30000) : undefined;
    return () => { live = false; clearInterval(timer); };
  }, [token, kioskId, orderParams, activeTab, retry]);

  async function updateStatus(order: OrderDto, status: OrderStatus) {
    if (!token) return;
    try {
      const response = await api.updateOrderStatus(token, order.id, status, true);
      setOrders((current) => current.map((candidate) => (candidate.id === order.id ? response.order : candidate)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update order");
    }
  }

  async function downloadCsv() {
    if (!token) return;
    const response = await fetch(`${API_URL}/admin/orders/export.csv${orderParams}`, {
      headers: { Authorization: `Bearer ${token}`, "x-client-id":new URLSearchParams(location.search).get("client") || "" }
    });
    if (!response.ok) {
      setError("Unable to export orders");
      return;
    }
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "orders.csv";
    anchor.click();
    window.URL.revokeObjectURL(url);
  }

  async function createStaff(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    try {
      await api.createStaff(token, staffForm);
      setStaffForm({ name: "", email: "", password: "", role: "kitchen" });
      refresh(n => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create staff account");
    }
  }

  const restaurant = settings?.restaurantName;
  const title = scopedSuper ? "Super Admin" : user?.role === "manager" ? "Manager" : "Client Admin";
  const kioskFilter = (
    <label className="setting-field dashboard-kiosk">
      <span>Kiosk</span>
      <select aria-label="Kiosk" value={kioskId} onChange={e=>{
        setSummary(null);
        setOrders([]);
        setKioskId(e.target.value);
      }}>
        <option value="">All kiosks</option>
        {devices.map(d=><option key={d.id} value={d.id}>{code(d)} · {d.name}</option>)}
      </select>
    </label>
  );
  return <AdminShell title={restaurant ? title+" · "+restaurant : title} pages={Object.keys(sections)}
    current={current} dashboardFilter={kioskFilter} onPage={page=>{location.hash=page.toLowerCase();}}>
    {error && <div role="alert">{error} <button onClick={() => refresh(n => n + 1)}>Retry</button></div>}
    {scopedSuper && <a className="back-link" href={appPath("admin#clients")}>Back to clients</a>}
    {activeTab==="orders" && kioskFilter}
    {activeTab==="kiosks" && <>
      {typeof settings?.restaurantId==="string" &&
        <div className="row-head"><h2>Registered kiosks</h2>
        <a className="secondary-button" target="_blank" rel="noopener" href={appPath("display?restaurantId="+encodeURIComponent(settings.restaurantId))}>Open token display</a></div>}
      <Devices statusFilter={status} deviceFilter={filters.get("device") || ""} canEdit={scopedSuper||user?.role==="admin"} onRename={name=>setSettings(old=>({...old,restaurantName:name}))}/>
    </>}
      {activeTab === "dashboard" && (summary
        ? <ClientDashboard summary={summary} devices={devices} kioskId={kioskId} />
        : !error && <p role="status">Loading dashboard…</p>)}

      {activeTab === "orders" && (
        <section className="space-y-4">
          <div className="flex flex-wrap gap-2 module-card">
            <select className="h-14 rounded-md border border-slate-200 px-3" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">All Status</option>
              {statusOptions.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
            <select className="h-14 rounded-md border border-slate-200 px-3" value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value)}>
              <option value="">All Payments</option>
              <option value="card">Card</option>
              <option value="upi">UPI</option>

            </select>
            <button className="flex items-center gap-2 rounded-md bg-ink px-4 font-bold text-white" onClick={downloadCsv}>
              <Download size={20} />
              CSV
            </button>
          </div>

          <div className="table-wrap responsive-list"><table><thead><tr>{["Token","Order time","Items","Service","Payment","Total","Status"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
            {orders.map(order=><tr key={order.id}><td data-label="Token">#{order.tokenNumber}</td><td data-label="Time">{new Date(order.createdAt).toLocaleString()}</td><td data-label="Items">{order.items.map(item=>item.quantity+" x "+item.name).join(", ")}</td><td data-label="Service">{order.orderType}</td><td data-label="Payment">{order.paymentMethod}</td><td data-label="Total">{formatRupees(order.total)}</td><td data-label="Status">{scopedSuper?<select value={order.status} onChange={e=>updateStatus(order,e.target.value as OrderStatus)}>{statusOptions.map(status=><option key={status}>{status}</option>)}</select>:order.status}</td></tr>)}
            {!orders.length && <tr><td colSpan={7}>No orders match the current filters.</td></tr>}
          </tbody></table></div>
        </section>
      )}

      {activeTab === "menu" && token && <Products token={token} startAdding={filters.get("add")==="1"} />}

      {activeTab === "staff" && (
        <section className="grid gap-4 xl:grid-cols-[380px_1fr]">
          <form className="module-card" onSubmit={createStaff}>
            <h2 className="mb-3 text-2xl font-bold">Create Staff</h2>
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" placeholder="Name" value={staffForm.name} onChange={(event) => setStaffForm({ ...staffForm, name: event.target.value })} />
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" placeholder="Email" value={staffForm.email} onChange={(event) => setStaffForm({ ...staffForm, email: event.target.value })} />
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" placeholder="Password" type="password" value={staffForm.password} onChange={(event) => setStaffForm({ ...staffForm, password: event.target.value })} />
            <select className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" value={staffForm.role} onChange={(event) => setStaffForm({ ...staffForm, role: event.target.value })}>
              <option value="cashier">Cashier</option>
              <option value="kitchen">Kitchen</option>
              <option value="manager">Manager</option>
              <option value="staff">Staff</option>
            </select>
            <button className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 font-bold text-white">
              <UserPlus size={20} />
              Create Account
            </button>
          </form>
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {staff.map((member) => (
              <article key={String(member.id)} className="module-card">
                <h2 className="text-2xl font-bold">{String(member.name)}</h2>
                <p className="text-steel">{String(member.email)}</p>
                <p className="mt-2 rounded-full bg-amber-100 px-3 py-1 text-sm font-bold capitalize text-ink">{String(member.role)}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {(activeTab==="reports" || activeTab==="analytics") && <SalesReports analytics={activeTab==="analytics"}/>}


      {activeTab === "settings" && settings && (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Object.entries(settings).map(([key, value]) => (
            <article key={key} className="module-card">
              <p className="text-sm font-bold uppercase text-steel">{key}</p>
              <pre className="mt-2 whitespace-pre-wrap text-xl font-bold">{JSON.stringify(value, null, 2)}</pre>
            </article>
          ))}
        </section>
      )}
    </AdminShell>;
}
