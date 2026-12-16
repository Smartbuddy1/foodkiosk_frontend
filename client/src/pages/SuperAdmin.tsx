import { useEffect, useState, useRef } from "react";
import {
  Activity,
  Users,
  Network,
  PcCase,
  CreditCard,
  ArrowRight,
} from "lucide-react";
import { appPath } from "../lib/appPath";
import AdminShell from "./AdminShell";
import { FleetCharts } from "./FleetCharts";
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
  "Pricing",
  "Report",
  "Analytics",
  "Alerts",
  "Kiosk Updates",
];
const hash = (page: string) =>
  "#" + (page === "Report" ? "revenue" : page.toLowerCase().replace(" ", "-"));
const current = () =>
  pages.find((p) => hash(p) === location.hash) || "Dashboard";
type Summary = {
  restaurants: Client[];
  trend: { date: string; revenue: number }[];
  revenue: number;
};
export default function SuperAdmin() {
  const [page, setPage] = useState(current);
  const [data, setData] = useState<Summary>();
  const [devices, setDevices] = useState<Device[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<Editor>();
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
      setSearch("");
      setEditor(undefined);
      setPage(current());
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
    if (!confirm("Delete " + name + "? This cannot be undone.")) return;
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
  const alerts = devices.filter(
    (k) => k.status === "Offline" || k.updateStatus === "Update failed",
  );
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
      alerts={alerts.length}
      onPage={go}
    >
      {error && (
        <div role="alert">
          {error} <button onClick={load}>Retry</button>
        </div>
      )}
      {!data && !error && <p>Loading dashboard…</p>}
      {data && (
        <>
          {page === "Dashboard" && (
            <>
              <div className="welcome-title">
                <h1>
                  Welcome to <span>Dashboard</span>
                </h1>
                <p>Hello Admin, here is your system overview.</p>
              </div>
              <section className="metrics-grid">
                <PortalMetric
                  label="Total Clients"
                  value={clients.length}
                  detail={clients.length + " registered"}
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
                  label="Net Revenue"
                  value={
                    "Rs. " +
                    data.revenue.toLocaleString("en-IN", {
                      maximumFractionDigits: 2,
                    })
                  }
                  detail="Total revenue"
                  icon={CreditCard}
                  color="#047857"
                />
              </section>
              <section>
                <h2 className="quick-actions-title">Quick Actions</h2>
                <div className="quick-actions-grid">
                  {(
                    [
                      [
                        "Client",
                        "Add Client",
                        "Register a new client profile",
                        Users,
                      ],
                      [
                        "Project",
                        "New Project",
                        "Create a project and assign sites",
                        Network,
                      ],
                      [
                        "Kiosk",
                        "Assign Kiosk",
                        "Link machines to active clients",
                        PcCase,
                      ],
                    ] as const
                  ).map(([kind, title, hint, Icon]) => (
                    <button
                      key={kind}
                      className="quick-action-card"
                      onClick={() => setEditor({ kind })}
                    >
                      <span className="quick-action-icon-box">
                        <Icon size={26} />
                      </span>
                      <div>
                        <h3>{title}</h3>
                        <p>{hint}</p>
                      </div>
                      <ArrowRight size={22} />
                    </button>
                  ))}
                </div>
              </section>
              <FleetCharts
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
                      c.users[0]?.email,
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
                hint="Create kiosks under a project. Kiosk creation is available only to super admins."
                {...lookup}
                action="Assign Kiosk"
                create={() => setEditor({ kind: "Kiosk" })}
              />
              <List
                columns={[
                  "Client",
                  "Kiosk ID",
                  "Name",
                  "Branch",
                  "Status",
                  "Actions",
                ]}
                empty={empty || "No kiosks registered."}
                rows={devices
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
          {page === "Pricing" && (
            <>
              <Toolbar
                title="Pricing"
                hint="Choose a client to edit product prices, photos, variants and add-ons across its kiosks."
                {...lookup}
              />
              <List
                columns={["Client", "Products", "Status", "Actions"]}
                empty={empty || "No clients registered."}
                rows={clients
                  .filter((c) => matches(c.name))
                  .map((c) => ({
                    id: c.id,
                    cells: [
                      c.name,
                      String(c._count.menuItems),
                      <Status text={c.isActive ? "Active" : "Suspended"} />,
                      c.isActive ? (
                        <a
                          className="primary-button"
                          href={appPath("admin?client=" + c.id + "#products")}
                        >
                          Manage products
                        </a>
                      ) : (
                        "Suspended"
                      ),
                    ],
                  }))}
              />
            </>
          )}
          {page === "Alerts" && (
            <>
              <Toolbar
                title="Alerts"
                hint="Offline kiosks, printer issues and failed update checks."
                {...lookup}
              >
                <button className="primary-button" onClick={load}>
                  Refresh
                </button>
              </Toolbar>
              <List
                columns={[
                  "Client",
                  "Kiosk ID",
                  "Name",
                  "Issue",
                  "Last seen (IST)",
                  "Actions",
                ]}
                empty={empty || "No active alerts."}
                rows={alerts
                  .filter((k) =>
                    matches(k.name, code(k), k.issue, k.restaurant.name),
                  )
                  .map((k) => ({
                    id: k.id,
                    cells: [
                      k.restaurant.name,
                      code(k),
                      k.name,
                      k.issue ||
                        (k.updateStatus === "Update failed"
                          ? k.updateStatus
                          : k.status),
                      date(k.lastSeen),
                      service(k),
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
              key={page}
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
              reload={load}
            />
          )}
        </>
      )}
    </AdminShell>
  );
}
