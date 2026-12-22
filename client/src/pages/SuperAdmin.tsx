import { useEffect, useState, useRef } from "react";
import {
  Activity,
  UserPlus,
  CirclePlus,
  Monitor,
  X,
  Network,
  PcCase,
  CreditCard,
  ArrowRight,
} from "lucide-react";
import { appPath } from "../lib/appPath";
import AdminShell from "./AdminShell";
import { DashboardCharts } from "./DashboardCharts";
import { machineStatus, statusColors } from "./chartData";
import { PortalMetric } from "./PortalMetric";
import SalesReports from "./SalesReports";
import Updates from "./Updates";
import {
  Actions,
  Toolbar,
  Status,
  List,
  FleetEditor,
  type Editor,
  type Client,
  type Device,
  code,
  date,
  api,
} from "./FleetManagement";

const pages = [
  "Dashboard",
  "Clients",
  "Projects",
  "Kiosks",
  "Report",
  "Analytics",
  "Kiosk Updates",
];
const hash = (page: string) =>
  "#" + (page === "Report" ? "revenue" : page.toLowerCase().replace(" ", "-"));
const current = () =>
  pages.find((p) => hash(p) === location.hash.split("?")[0]) || "Dashboard";
function selectedStatus() {
  const status = new URLSearchParams(location.hash.split("?")[1]).get("status");
  return status && (statusColors.has(status) || status === "Unknown") ? status : "";
}
type Summary = {
  restaurants: Client[];
  asOf?: string;
  trend: { date: string; revenue: number }[];
  revenue: number;
};
export default function SuperAdmin() {
  const [page, setPage] = useState(current);
  const [statusFilter, setStatusFilter] = useState(selectedStatus);
  const [data, setData] = useState<Summary>();
  const [devices, setDevices] = useState<Device[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [loginMessage, setLoginMessage] = useState("");
  const last = useRef(0);
  async function load() {
    const n = ++last.current;
    try {
      const [summary, fleet] = await Promise.all([
        api<Summary>("/super-admin/restaurants"),
        api<{ devices: Device[] }>("/devices"),
      ]);
      if (n !== last.current) return;
      if (summary.restaurants.some((c) => !Array.isArray(c.projects)))
        throw new Error("Update the Food API to enable projects, then retry.");
      setData(summary);
      setDevices(fleet.devices);
      setError("");
    } catch (e) {
      if (n === last.current) setError((e as Error).message);
    }
  }
  useEffect(() => {
    const change = () => {
      setLoginMessage("");
      setSearch("");
      setEditor(undefined);
      setPage(current());
      setStatusFilter(selectedStatus());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 30000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("hashchange", change);
    };
  }, []);
  async function remove(path: string, name: string) {
    const hint = path.startsWith("/devices/")
      ? "For reinstalling or an expired passcode, choose Cancel and use Service → Reconnect Mini PC.\n\n"
      : "";
    if (!confirm(hint + "Delete " + name + "? This cannot be undone.")) return;
    try {
      await api(path, "DELETE");
      await load();
    } catch (e) {
      setError((e as Error).message);
      window.scrollTo(0, 0);
    }
  }
  const clients = data?.restaurants || [];
  const projects = clients.flatMap((client) =>
    client.projects.map((p) => ({ ...p, client })),
  );
  const projectOwners = new Set(projects.map((p) => p.restaurantId)).size;
  const lookup = { search, update: setSearch };
  const matches = (...fields: unknown[]) =>
    fields.join(" ").toLowerCase().includes(search.trim().toLowerCase());
  const go = (p: string) => {
    location.hash = hash(p);
  };
  const empty = search ? "No matching results." : "";
  const service = (k: Device) => (
    <button
      className="primary-button service"
      onClick={() => setEditor({ kind: "Service", record: k })}
    >
      Service
    </button>
  );
  return (
    <AdminShell
      title="Super Admin"
      current={page}
      pages={pages}
      fleet
      onPage={go}
    >
      {error && (
        <div role="alert">
          {error} <button onClick={load}>Retry</button>
        </div>
      )}
      {!data && !error && <p>Loading dashboard…</p>}
      {loginMessage && !editor && <div role="status" className="module-card login-confirmation">
        <span>{loginMessage}</span>
        <button type="button" onClick={() => setLoginMessage("")}>Dismiss</button>
      </div>}
      {data && (
        <>
          {page === "Dashboard" && (
            <>
              <section className="metrics-grid" aria-label="Account totals">
                <PortalMetric
                  label="Total Clients"
                  value={clients.length}
                  detail={clients.filter(c=>c.isActive).length + " active"}
                  icon={Activity}
                  color="#2563eb"
                />
                <PortalMetric
                  label="Total Projects"
                  value={projects.length}
                  detail={
                    projectOwners +
                    (projectOwners === 1 ? " client" : " clients")
                  }
                  icon={Network}
                  color="#ef7000"
                />
                <PortalMetric
                  label="Total Kiosks"
                  value={devices.length}
                  detail={
                    devices.filter((k) => k.status === "Online").length +
                    " online"
                  }
                  icon={PcCase}
                  color="#7c3aed"
                />
                <PortalMetric
                  label="Paid Revenue"
                  value={
                    "₹" +
                    data.revenue.toLocaleString("en-IN", {
                      maximumFractionDigits: 2,
                    })
                  }
                  detail="All time"
                  icon={CreditCard}
                  color="#047857"
                />
              </section>
              <section className="quick-actions-grid" aria-label="Quick actions">
                {([
                  ["Client", "Add Client", "Register a new client profile", UserPlus],
                  ["Project", "New Project", "Create a project and assign sites", CirclePlus],
                  ["Kiosk", "Assign Machine", "Link machines to active clients", Monitor],
                ] as const).map(([kind, title, hint, Icon]) => (
                  <button
                    type="button"
                    key={kind}
                    className="quick-action-card"
                    aria-label={title}
                    onClick={() => setEditor({ kind })}
                  >
                    <span className="quick-action-icon-box">
                      <Icon size={30} aria-hidden />
                    </span>
                    <div>
                      <h3>{title}</h3>
                      <p>{hint}</p>
                    </div>
                    <ArrowRight size={24} aria-hidden />
                  </button>
                ))}
              </section>
              <DashboardCharts
                asOf={data.asOf}
                trend={data.trend}
                statuses={devices.map((k) => k.status)}
              />
            </>
          )}
          {page === "Clients" && (
            <>
              <Toolbar
                title="Client Management"
                hint="Create client logins first. Allocate each client from the Project form."
                {...lookup}
                action="Add Client"
                create={() => setEditor({ kind: "Client" })}
              />
              <List
                columns={[
                  "Name",
                  "Email",
                  "Status",
                  "Kiosk heading",
                  "Kiosk description",
                  "Projects",
                  "Actions",
                ]}
                empty={empty || "No clients registered."}
                rows={clients
                  .filter((c) =>
                    matches(
                      c.name,
                      c.users[0]?.email,
                      c.kioskHeading,
                      c.kioskDescription,
                      ...c.projects.map((p) => p.name),
                    ),
                  )
                  .map((c) => ({
                    id: c.id,
                    cells: [
                      <a
                        title="Open dashboard"
                        href={appPath("admin?client=" + c.id)}
                      >
                        {c.name}
                      </a>,
                      <div className="client-access">
                        {c.users[0]?.email}
                        <button type="button" className="back-link"
                          onClick={() => setEditor({kind:"Client",record:c,loginOnly:true})}>
                          {c.users.length ? "Set password" : "Create login"}
                        </button>
                      </div>,
                      <Status text={c.isActive ? "Active" : "Suspended"} />,
                      c.kioskHeading,
                      c.kioskDescription,
                      c.projects.map((p) => p.name).join(", "),
                      <Actions
                        name={c.name}
                        edit={() => setEditor({ kind: "Client", record: c })}
                        remove={() =>
                          remove("/super-admin/restaurants/" + c.id, c.name)
                        }
                      />,
                    ],
                  }))}
              />
            </>
          )}
          {page === "Projects" && (
            <>
              <Toolbar
                title="Project Management"
                hint="Create projects, allocate each project to a client, then add kiosks under it."
                {...lookup}
                action="New Project"
                create={() => setEditor({ kind: "Project" })}
              />
              <section className="project-cards">
                {projects
                  .filter((p) => matches(p.name, p.description, p.client.name))
                  .map((p) => (
                    <article key={p.id}>
                      <div>
                        <h3>{p.name}</h3>
                        <p>{p.description || "No description."}</p>
                      </div>
                      <div className="actions">
                        <span
                          className={"badge " + (p.isActive ? "good" : "bad")}
                        >
                          {p.isActive ? "ACTIVE" : "INACTIVE"}
                        </span>
                        <button
                          className="secondary-button"
                          onClick={() =>
                            setEditor({ kind: "Project", record: p })
                          }
                        >
                          Edit
                        </button>
                        <button
                          className="secondary-button danger"
                          onClick={() =>
                            remove("/super-admin/projects/" + p.id, p.name)
                          }
                        >
                          Delete
                        </button>
                      </div>
                      <div className="details">
                        <div>
                          <small>Client</small>
                          {p.client.name}
                        </div>
                        <div>
                          <small>Created</small>
                          {date(p.createdAt)}
                        </div>
                      </div>
                    </article>
                  ))}
                {!projects.some((p) =>
                  matches(p.name, p.description, p.client.name),
                ) && (
                  <p>{empty || "No projects yet. Create a client first."}</p>
                )}
              </section>
            </>
          )}
          {page === "Kiosks" && (
            <>
              <Toolbar
                title="Kiosk Management"
                hint="Same Mini PC or expired code? Choose Service → Reconnect Mini PC on the existing kiosk."
                {...lookup}
                action="Assign Kiosk"
                create={() => setEditor({ kind: "Kiosk" })}
              />
              {statusFilter && (
                <button className="machine-filter" onClick={() => go("Kiosks")}
                  aria-label={"Clear " + statusFilter + " filter"}>
                  {statusFilter} <X size={16} aria-hidden />
                </button>
              )}
              <List
                columns={[
                  "Client",
                  "Kiosk ID",
                  "Name",
                  "Branch",
                  "Status",
                  "Actions",
                ]}
                empty={empty || (statusFilter ? "No machines with this status." : "No kiosks registered.")}
                rows={devices
                  .filter((k) => !statusFilter || machineStatus(k.status) === statusFilter)
                  .filter((k) =>
                    matches(
                      k.name,
                      k.restaurant.name,
                      k.project?.name,
                      k.branch,
                      k.status,
                      code(k),
                    ),
                  )
                  .map((k) => ({
                    id: k.id,
                    cells: [
                      k.restaurant.name,
                      code(k),
                      <span title={k.project?.name}>{k.name}</span>,
                      k.branch || "Unassigned Branch",
                      <Status text={k.status} />,
                      <Actions
                        name={k.name}
                        edit={() => setEditor({ kind: "Kiosk", record: k })}
                        remove={() => remove("/devices/" + k.id, k.name)}
                      >
                        {service(k)}
                      </Actions>,
                    ],
                  }))}
              />
            </>
          )}
          {page === "Kiosk Updates" && (
            <Updates devices={devices} reload={load} />
          )}
          {(page === "Report" || page === "Analytics") && (
            <SalesReports
              clients={clients}
              analytics={page === "Analytics"}
            />
          )}
          {editor && (
            <FleetEditor
              editor={
                editor.kind === "Service"
                  ? {
                      kind: "Service",
                      record:
                        devices.find((k) => k.id === editor.record?.id) ||
                        editor.record,
                    }
                  : editor
              }
              clients={clients}
              close={() => setEditor(undefined)}
              onLoginSaved={setLoginMessage}
              reload={load}
            />
          )}
        </>
      )}
    </AdminShell>
  );
}
