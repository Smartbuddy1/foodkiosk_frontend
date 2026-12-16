import { appPath } from "../lib/appPath";
import SalesReports from "./SalesReports";
import {FleetCharts} from "./FleetCharts";
import { useEffect, useState } from "react";
import {PortalMetric} from "./PortalMetric";
import {Users,Monitor,Receipt,IndianRupee,Utensils,ArrowRight} from "lucide-react";
import {formatRupees} from "../lib/format";
import AdminShell from "./AdminShell";
import Devices from "./Devices";
import { API_URL,request, getStoredToken } from "../lib/api";

type Restaurant = {
  id: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  _count:{kiosks:number;menuItems:number};
  users: Array<{ id: number; name: string; email: string }>;
};

export default function SuperAdmin() {
  const [page,setPage]=useState("Dashboard");
  const [trend,setTrend]=useState<{date:string;revenue:number}[]>([]);
  const [statuses,setStatuses]=useState<string[]>([]);
  const [payments,setPayments]=useState({count:0,revenue:0});
  const [error,setError]=useState("");
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [creating,setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    restaurantName: "",
    adminName: "",
    adminEmail: "",
    adminPassword: ""
  });

  const loadData = async () => {
    setError("");
    try {
      const token = getStoredToken();
      if (!token) return;
      const res = await fetch(API_URL + "/super-admin/restaurants", {
        headers: { Authorization: `Bearer ${token}` }
      });
      if(!res.ok) throw new Error("Unable to load clients");
      const data = await res.json();
      setTrend(data.trend || []);
      const fleet=await request<{devices:{status:string}[]}>("/devices",{token});setStatuses(fleet.devices.map(d=>d.status));
      setRestaurants(data.restaurants || []);setPayments({count:data.paidCount,revenue:data.revenue});
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if(creating) return;
    setCreating(true);setError("");
    try {
      const token = getStoredToken();
      const res = await fetch(API_URL + "/super-admin/restaurants", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          restaurant: { name: formData.restaurantName, isActive: true },
          admin: { name: formData.adminName, email: formData.adminEmail, password: formData.adminPassword }
        })
      });
      if (res.ok) {
        setShowModal(false);
        setFormData({ restaurantName: "", adminName: "", adminEmail: "", adminPassword: "" });
        loadData();
      } else {
        setError((await res.json()).message || "Unable to create client");
      }
    } catch (err) {
      setError(String(err));
    } finally {setCreating(false);}
  };

  const toggleStatus = async (id: string, currentStatus: boolean) => {
    if(!confirm(currentStatus?"Suspend this client and disable its kiosks?":"Reactivate this client?")) return;
    try {
      const token = getStoredToken();
      const res=await fetch(API_URL + "/super-admin/restaurants/" + id, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ isActive: !currentStatus })
      });
      if(!res.ok) throw new Error("Update failed");
      loadData();
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <AdminShell title="Super Admin" current={page} pages={["Dashboard","Clients","Kiosks","Reports","Analytics"]} onPage={setPage}>{error && <div className="empty-note" role="alert">{error}</div>}
      {page==="Reports"||page==="Analytics"?<SalesReports clients={restaurants} analytics={page==="Analytics"}/>:page==="Kiosks"?<Devices clients={restaurants}/>:<div>
        {page==="Dashboard" && <>
          <div className="metrics-grid dashboard-metrics">
            <PortalMetric label="Total Clients" value={restaurants.length} detail={restaurants.filter(r=>r.isActive).length+" active"} icon={Users} color="#2563eb"/>
            <PortalMetric label="Products" value={restaurants.reduce((n,r)=>n+r._count.menuItems,0)} detail="Across clients" icon={Utensils} color="#ea580c"/>
            <PortalMetric label="Total Kiosks" value={restaurants.reduce((n,r)=>n+r._count.kiosks,0)} detail="Registered" icon={Monitor} color="#7c3aed"/>
            <PortalMetric label="Total Payments" value={payments.count} detail="Successful" icon={Receipt} color="#059669"/>
            <PortalMetric label="Paid Revenue" value={formatRupees(payments.revenue)} detail="Captured payments" icon={IndianRupee} color="#047857"/>
          </div>
          <section className="quick-actions-section"><h2 className="quick-actions-title">Quick Actions</h2><div className="quick-actions-grid">
            <button className="quick-action-card" onClick={()=>{setError("");setShowModal(true)}}><span className="quick-action-icon-box tone-emerald"><Users/></span><div className="quick-action-info"><h3>Add Client</h3><p>Register a client and admin account</p></div><ArrowRight/></button>
            <button className="quick-action-card" onClick={()=>setPage("Kiosks")}><span className="quick-action-icon-box tone-amber"><Monitor/></span><div className="quick-action-info"><h3>Assign Kiosk</h3><p>Link a machine to a client</p></div><ArrowRight/></button>
          </div></section><FleetCharts trend={trend} statuses={statuses}/></>}
        <section className="module-card"><div className="dashboard-card-header"><h2>Registered clients</h2>{page==="Clients" && <button className="primary-button" onClick={()=>{setError("");setShowModal(true)}}>Add Client</button>}</div>
        <div className="table-wrap responsive-list"><table><thead><tr>{["Client","Admin","Products","Kiosks","Status","Actions"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
          {restaurants.map(r=><tr key={r.id}><td data-label="Client">{r.name}</td><td data-label="Admin">{r.users[0]?.email}</td><td data-label="Products">{r._count.menuItems}</td><td data-label="Kiosks">{r._count.kiosks}</td><td data-label="Status"><button className={"badge "+(r.isActive?"good":"bad")} onClick={()=>toggleStatus(r.id,r.isActive)}>{r.isActive?"Active":"Suspended"}</button></td><td data-label="Actions"><a className="ghost-button" href={appPath("admin?client=" + encodeURIComponent(r.id))}>Open dashboard</a></td></tr>)}
          {!restaurants.length && <tr><td colSpan={6}>{loading?"Loading clients":"No clients registered."}</td></tr>}
        </tbody></table></div></section>
        {showModal && (
          <div className="editor-modal-shell editor-modal-kioskAdmins" role="dialog" aria-modal="true" aria-labelledby="new-client-title">
            <button className="editor-modal-backdrop" aria-label="Close editor" onClick={()=>setShowModal(false)}/>
            <div className="editor-modal-content editor-modal-content-kioskAdmins">
              <form className="module-card editor-panel modal-popup-card" onSubmit={handleCreate}>
                <div className="editor-head"><div><h2 id="new-client-title">Create New Client Account</h2><p className="helper-text">Register a restaurant and its client admin.</p></div></div>
                {error && <p role="alert" className="empty-note">{error}</p>}
                <div className="settings-grid">
                  <label className="setting-field">Restaurant name<input autoFocus required minLength={2} value={formData.restaurantName} onChange={e=>setFormData({...formData,restaurantName:e.target.value})}/></label>
                  <label className="setting-field">Admin name<input required minLength={2} value={formData.adminName} onChange={e=>setFormData({...formData,adminName:e.target.value})}/></label>
                  <label className="setting-field">Admin email<input type="email" required value={formData.adminEmail} onChange={e=>setFormData({...formData,adminEmail:e.target.value})}/></label>
                  <label className="setting-field">Admin password<input type="password" autoComplete="new-password" required minLength={6} maxLength={72} value={formData.adminPassword} onChange={e=>setFormData({...formData,adminPassword:e.target.value})}/></label>
                </div>
                <div className="flow-actions"><button className="ghost-button" type="button" onClick={()=>setShowModal(false)}>Cancel</button><button disabled={creating} className="primary-button">{creating?"Creating…":"Create client"}</button></div>
              </form>
            </div>
          </div>
        )}
      </div>
    }</AdminShell>
  );
}
