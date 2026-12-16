import { appPath } from "../lib/appPath";
import SalesReports from "./SalesReports";
import {FleetCharts} from "./FleetCharts";
import {PortalMetric} from "./PortalMetric";
import {Receipt,IndianRupee,ShoppingBag,Clock} from "lucide-react";
import AdminShell from "./AdminShell";
import Devices from "./Devices";
import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { Download, LogOut, RefreshCw, Save, ToggleLeft, ToggleRight, UserPlus } from "lucide-react";
import type { AnalyticsSummaryDto, CategoryDto, MenuItemDto, OrderDto, OrderStatus } from "@food/shared";
import Login from "./Login";
import { API_URL, request, api, clearAuth, getStoredToken, getStoredUser } from "../lib/api";
import { formatRupees, statusTone } from "../lib/format";

type Tab = "dashboard" | "menu" | "reports" | "orders" | "promos" | "staff" | "analytics" | "settings" | "kiosks";

const colors = ["#B3261E", "#1C7C38", "#F4B740", "#334155", "#7C3AED", "#0891B2"];
const statusOptions: OrderStatus[] = ["new", "preparing", "ready", "collected", "cancelled"];

export default function Admin() {
  const [token, setToken] = useState(getStoredToken());
  const [activeTab, setActiveTab] = useState<Tab>("dashboard");
  const [summary, setSummary] = useState<AnalyticsSummaryDto | null>(null);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>([]);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [promos, setPromos] = useState<Array<Record<string, unknown>>>([]);
  const [staff, setStaff] = useState<Array<Record<string, unknown>>>([]);
  const [settings, setSettings] = useState<Record<string, unknown> | null>(null);
  const [activity, setActivity] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  const user = getStoredUser();

  const [editing,setEditing]=useState<number|null>(null);
  const [notice,setNotice]=useState("");
  const [menuForm, setMenuForm] = useState({
    name: "",
    description: "",
    categoryId: "",
    price: "",
    imageUrl: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80",
    isVeg: true
  });
  const [promoForm, setPromoForm] = useState({
    code: "",
    discountType: "percentage",
    discountValue: "10",
    minOrder: "199",
    maxUses: "100",
    validFrom: new Date().toISOString().slice(0, 10),
    validTo: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString().slice(0, 10)
  });
  const [staffForm, setStaffForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "kitchen"
  });

  const [kioskId,setKioskId]=useState("");
  const [devices,setDevices]=useState<{id:string;name:string;status:string}[]>([]);
  const orderParams = useMemo(() => {
    const params = new URLSearchParams();
    if(kioskId) params.set("kioskId",kioskId);
    if (statusFilter) params.set("status", statusFilter);
    if (paymentFilter) params.set("paymentMethod", paymentFilter);
    const query = params.toString();
    return query ? `?${query}` : "";
  }, [kioskId,paymentFilter, statusFilter]);

  async function loadAll(currentToken = token) {
    if (!currentToken) return;
    setError("");
    try {
      const fleet=await request<{devices:{id:string;name:string;status:string}[]}>("/devices",{token:currentToken});
      setDevices(fleet.devices);
      const [summaryRes, ordersRes, menuRes, categoriesRes, promosRes, staffRes, settingsRes, activityRes] =
        await Promise.all([
          api.adminSummary(currentToken,"?kioskId="+encodeURIComponent(kioskId || "")),
          activeTab==="orders"?api.adminOrders(currentToken, orderParams):Promise.resolve({orders:[]}),
          api.adminMenuItems(currentToken),
          api.adminCategories(currentToken),
          api.promos(currentToken),
          api.staff(currentToken),
          api.settings(currentToken),
          api.activity(currentToken)
        ]);
      setSummary(summaryRes.summary);
      setOrders(ordersRes.orders);
      setMenuItems(menuRes.items);
      setCategories(categoriesRes.categories);
      setPromos(promosRes.promos);
      setStaff(staffRes.staff);
      setSettings(settingsRes.settings);
      setActivity(activityRes.activity);
      setMenuForm((current) => ({
        ...current,
        categoryId: current.categoryId || String(categoriesRes.categories[0]?.id ?? "")
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load admin data");
    }
  }

  useEffect(() => {
    if(activeTab==="reports" || activeTab==="kiosks") return;
    void loadAll();
  }, [token, orderParams,activeTab]);

  async function toggleAvailability(item: MenuItemDto) {
    if (!token) return;
    try {
      await api.updateMenuItem(token, item.id, { isAvailable: !item.isAvailable });
      setMenuItems((current) =>
        current.map((candidate) =>
          candidate.id === item.id ? { ...candidate, isAvailable: !candidate.isAvailable } : candidate
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update item");
    }
  }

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

  async function createMenuItem(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    try {
      const product={
        categoryId: Number(menuForm.categoryId),
        name: menuForm.name,
        description: menuForm.description,
        price: Number(menuForm.price),
        imageUrl: menuForm.imageUrl,
        isVeg: menuForm.isVeg,
      };
      if(editing) await api.updateMenuItem(token,editing,product);
      else await api.createMenuItem(token,{...product,variants:[{label:"Regular",priceDelta:0}]});
      setNotice(editing?"Product updated":"Product added");
      setEditing(null);
      setMenuForm((current) => ({ ...current, name: "", description: "", price: "" }));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create menu item");
    }
  }

  async function createPromo(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    try {
      await api.createPromo(token, {
        ...promoForm,
        discountValue: Number(promoForm.discountValue),
        minOrder: Number(promoForm.minOrder),
        maxUses: Number(promoForm.maxUses)
      });
      setPromoForm((current) => ({ ...current, code: "" }));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create promo");
    }
  }

  async function createStaff(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    try {
      await api.createStaff(token, staffForm);
      setStaffForm({ name: "", email: "", password: "", role: "kitchen" });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create staff account");
    }
  }

  if (!token) {
    return <Login title="Admin Login" onLogin={(nextToken) => setToken(nextToken)} />;
  }

  const sections:Record<string,Tab>={Dashboard:"dashboard",Products:"menu",Orders:"orders",Reports:"reports",Analytics:"analytics",Kiosks:"kiosks"};
  const scopedSuper=user?.role==="super_admin";
  if(scopedSuper) Object.assign(sections,{Promotions:"promos",Staff:"staff",Settings:"settings"});
  return <AdminShell title={scopedSuper?"Super Admin / Client dashboard":"Client Admin"} pages={Object.keys(sections)} current={Object.keys(sections).find(k=>sections[k]===activeTab)!} onPage={p=>setActiveTab(sections[p])}>
    {error && <div role="alert">{error} <button onClick={() => void loadAll()}>Retry</button></div>}
    {scopedSuper && <a href={appPath("super-admin")}>Back to clients</a>}
    {["dashboard","orders"].includes(activeTab) && <div className="module-card analytics-filter-card"><div className="settings-grid analytics-filter-grid"><label className="setting-field">Kiosk<select value={kioskId} onChange={e=>setKioskId(e.target.value)}><option value="">All kiosks</option>{devices.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label></div></div>}
    {activeTab==="kiosks" && <Devices/>}
      {activeTab === "dashboard" && summary && (
        <section className="space-y-4">
          <div className="metrics-grid dashboard-metrics">
            <PortalMetric color="#3b82f6" icon={Receipt} detail="Today" label="Today's Orders" value={summary.totalOrders} />
            <PortalMetric color="#10b981" icon={IndianRupee} detail="Today" label="Revenue" value={formatRupees(summary.revenue)} />
            <PortalMetric color="#8b5cf6" icon={ShoppingBag} detail="Per order" label="Avg Order Value" value={formatRupees(summary.averageOrderValue)} />
            <PortalMetric color="#f59e0b" icon={Clock} detail="In progress" label="Live Orders" value={Object.values(summary.liveByStatus).reduce((sum, value) => sum + value, 0)} />
          </div>
          <FleetCharts trend={summary.revenueTrend} statuses={devices.filter(d=>!kioskId || d.id===kioskId).map(d=>d.status)}/>
          <div className="dashboard-two-col">
            <div className="module-card">
              <h2 className="mb-3 text-2xl font-bold">Hourly Orders</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.hourlyVolume}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="hour" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="orders" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="module-card">
              <h2 className="mb-3 text-2xl font-bold">Top Items</h2>
              <div className="space-y-3">
                {summary.topItems.map((item) => (
                  <div key={item.name} className="flex items-center justify-between gap-4 border-b border-amber-100 pb-2 last:border-b-0">
                    <span className="font-bold">{item.name}</span>
                    <span>{item.quantity}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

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

          <div className="table-wrap"><table><thead><tr>{["Token","Order time","Items","Service","Payment","Total","Status"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
            {orders.map(order=><tr key={order.id}><td>#{order.tokenNumber}</td><td>{new Date(order.createdAt).toLocaleString()}</td><td>{order.items.map(item=>item.quantity+" x "+item.name).join(", ")}</td><td>{order.orderType}</td><td>{order.paymentMethod}</td><td>{formatRupees(order.total)}</td><td>{scopedSuper?<select value={order.status} onChange={e=>updateStatus(order,e.target.value as OrderStatus)}>{statusOptions.map(status=><option key={status}>{status}</option>)}</select>:order.status}</td></tr>)}
            {!orders.length && <tr><td colSpan={7}>No orders match the current filters.</td></tr>}
          </tbody></table></div>
        </section>
      )}

      {activeTab === "menu" && (
        <section className="grid gap-4 xl:grid-cols-[380px_1fr]">
          <form className="module-card" onSubmit={createMenuItem}>
            <h2 className="mb-3 text-2xl font-bold">{editing?"Edit product":"Add product"}</h2>
            {notice && <p role="status">{notice}</p>}
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" required minLength={2} placeholder="Name" value={menuForm.name} onChange={(event) => setMenuForm({ ...menuForm, name: event.target.value })} />
            <textarea className="mb-3 min-h-24 w-full rounded-md border border-slate-200 p-3" required minLength={5} placeholder="Description" value={menuForm.description} onChange={(event) => setMenuForm({ ...menuForm, description: event.target.value })} />
            <select className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" value={menuForm.categoryId} onChange={(event) => setMenuForm({ ...menuForm, categoryId: event.target.value })}>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" required type="number" min="0.01" step="0.01" placeholder="Price" value={menuForm.price} onChange={(event) => setMenuForm({ ...menuForm, price: event.target.value })} />
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" required type="url" placeholder="Image URL" value={menuForm.imageUrl} onChange={(event) => setMenuForm({ ...menuForm, imageUrl: event.target.value })} />
            <label className="mb-3 flex items-center gap-3 font-bold">
              <input className="h-5 w-5" type="checkbox" checked={menuForm.isVeg} onChange={(event) => setMenuForm({ ...menuForm, isVeg: event.target.checked })} />
              Veg item
            </label>
            <button className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 font-bold text-white">
              <Save size={20} />
              Save Item
            </button>
          </form>

          <div className="module-card"><div className="dashboard-card-header"><h2>Product catalog</h2></div><div className="table-wrap"><table><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Availability</th>{scopedSuper && <th>Actions</th>}</tr></thead>
            <tbody>{menuItems.map(item=><tr key={item.id}><td><div className="flex items-center gap-3"><img width="48" height="48" className="h-12 w-12 rounded-md object-cover" src={item.imageUrl} alt=""/><strong>{item.name}</strong></div></td><td>{item.category?.name}</td><td>{formatRupees(item.price)}</td><td>{scopedSuper?<button className="ghost-button" onClick={()=>toggleAvailability(item)}>{item.isAvailable?"Available":"Unavailable"}</button>:item.isAvailable?"Available":"Unavailable"}</td>{scopedSuper && <td><button className="action-btn-edit" onClick={()=>{setEditing(item.id);setNotice("");setMenuForm({name:item.name,description:item.description,categoryId:String(item.categoryId),price:String(item.price),imageUrl:item.imageUrl,isVeg:item.isVeg});document.querySelector("form")?.scrollIntoView()}}>Edit</button></td>}</tr>)}</tbody></table></div></div>
        </section>
      )}

      {activeTab === "promos" && (
        <section className="grid gap-4 xl:grid-cols-[380px_1fr]">
          <form className="module-card" onSubmit={createPromo}>
            <h2 className="mb-3 text-2xl font-bold">Create Promo</h2>
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" placeholder="Code" value={promoForm.code} onChange={(event) => setPromoForm({ ...promoForm, code: event.target.value.toUpperCase() })} />
            <select className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" value={promoForm.discountType} onChange={(event) => setPromoForm({ ...promoForm, discountType: event.target.value })}>
              <option value="percentage">Percentage</option>
              <option value="flat">Flat</option>
            </select>
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" placeholder="Discount" value={promoForm.discountValue} onChange={(event) => setPromoForm({ ...promoForm, discountValue: event.target.value })} />
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" placeholder="Minimum order" value={promoForm.minOrder} onChange={(event) => setPromoForm({ ...promoForm, minOrder: event.target.value })} />
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" placeholder="Max uses" value={promoForm.maxUses} onChange={(event) => setPromoForm({ ...promoForm, maxUses: event.target.value })} />
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" type="date" value={promoForm.validFrom} onChange={(event) => setPromoForm({ ...promoForm, validFrom: event.target.value })} />
            <input className="mb-3 h-14 w-full rounded-md border border-slate-200 px-3" type="date" value={promoForm.validTo} onChange={(event) => setPromoForm({ ...promoForm, validTo: event.target.value })} />
            <button className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 font-bold text-white">
              <Save size={20} />
              Save Promo
            </button>
          </form>
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {promos.map((promo) => (
              <article key={String(promo.id)} className="module-card">
                <h2 className="text-3xl font-bold">{String(promo.code)}</h2>
                <p className="text-steel">
                  {String(promo.discountType)} | {String(promo.usedCount)} used
                </p>
                <p className="mt-2 text-xl font-bold">Min {formatRupees(Number(promo.minOrder ?? 0))}</p>
              </article>
            ))}
          </div>
        </section>
      )}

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
      {activeTab==="analytics" && (<section>
          <div className="module-card">
            <h2 className="mb-3 text-2xl font-bold">Activity Log</h2>
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {activity.map((entry) => (
                <div key={String(entry.id)} className="rounded-md bg-slate-50 p-3">
                  <p className="font-bold">{String(entry.action)}</p>
                  <p className="text-sm text-steel">{new Date(String(entry.createdAt)).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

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
