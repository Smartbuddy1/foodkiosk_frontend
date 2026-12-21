import { DisplayFields, ProductPicker, readDisplay, selection, type Display } from "./ProfileFields";
import { statusColors } from "./chartData";
import { appPath } from "../lib/appPath";
import { useState, type ReactNode } from "react";
import { SquarePen, Trash2, Check, Copy, Activity, Search } from "lucide-react";
import { getStoredToken, request } from "../lib/api";

export type Project = {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  isActive: boolean;
  createdAt: string;
  _count: { kiosks: number };
};
export type Client = Display & {
  id: string;
  name: string;
  isActive: boolean;
  projects: Project[];
  users: { id: number; name: string; email: string }[];
  _count: { menuItems: number };
};
export type Device = {
  id: string;
  name: string;
  number: number;
  kioskCode?:string;
  allProducts?:boolean;
  productIds?:number[];
  restaurantId: string;
  restaurant: { name: string };
  branch?: string;
  enabled: boolean;
  projectId: string;
  project?: { name: string; isActive: boolean };
  agentVersion?: string;
  updateStatus?: string;
  status: string;
  issue?: string;
  lastSeen?: string;
};
export const code = (k: Device) => k.kioskCode || "KIOSK-" + String(k.number).padStart(2, "0");
export const date = (s?: string) =>
  s
    ? new Date(s).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "Never";
export function api<T = void>(url: string, method = "GET", data?: unknown) {
  return request<T>(url, {
    token: getStoredToken()!,
    method,
    body: JSON.stringify(data),
  });
}
export function Status({ text }: { text: string }) {
  return (
    <span
      className={text === "Active" ? "status-dot up" : "status-dot"}
      style={{ "--status-color": statusColors.get(text) } as React.CSSProperties}
    >
      {text.toLowerCase()}
    </span>
  );
}
export function Toolbar({
  title,
  hint,
  search,
  update,
  action,
  create,
  children,
}: {
  title: string;
  hint: string;
  search?: string;
  update?: (s: string) => void;
  action?: string;
  create?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="page-tools">
      <div>
        <h1>{title}</h1>
        <p>{hint}</p>
      </div>
      <div className="actions">
        {update && (
          <label className="lookup">
            <Search size={19} />
            <input
              type="search"
              aria-label={"Search " + title}
              placeholder={"Search " + title.split(" ")[0] + "..."}
              value={search}
              onChange={(e) => update(e.target.value)}
            />
          </label>
        )}
        {create && (
          <button className="primary-button" onClick={create}>
            <Activity size={18} />
            {action}
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
export function List({
  columns,
  rows,
  empty,
}: {
  columns: string[];
  rows: { id: string; cells: ReactNode[] }[];
  empty: string;
}) {
  return (
    <div className="table-wrap responsive-list management">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              {r.cells.map((c, i) => (
                <td key={columns[i]} data-label={columns[i]}>
                  {c || "—"}
                </td>
              ))}
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={columns.length}>{empty}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
export function Actions({
  name,
  edit,
  remove,
  children,
}: {
  name: string;
  edit: () => void;
  remove: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="actions">
      {children}
      <button className="icon-btn" aria-label={"Edit " + name} onClick={edit}>
        <SquarePen size={22} />
      </button>
      <button
        className="icon-btn trash"
        aria-label={"Delete " + name}
        onClick={remove}
      >
        <Trash2 size={22} />
      </button>
    </div>
  );
}
type Pairing={kioskCode:string;passcode:string;expiresAt:string};
export type Editor =
  | { kind: "Client"; record?: Client }
  | { kind: "Project"; record?: Project }
  | { kind: "Kiosk" | "Service"; record?: Device };
export function FleetEditor({
  editor,
  clients,
  close,
  reload,
}: {
  editor: Editor;
  clients: Client[];
  close: () => void;
  reload: () => void;
}) {
  const { kind, record } = editor;
  const c = editor.kind === "Client" ? editor.record : undefined;
  const admin = c?.users[0];
  const project = editor.kind === "Project" ? editor.record : undefined;
  const kiosk =
    editor.kind === "Kiosk" || editor.kind === "Service"
      ? editor.record
      : undefined;
  const [owner, setOwner] = useState(
    kiosk?.restaurantId || project?.restaurantId || "",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<Pairing>();
  const [copied, setCopied] = useState(false);
  const projects =
    clients.find((r) => r.id === owner)?.projects.filter((p) => p.isActive) ||
    [];
  const title = key
    ? "Pair your kiosk"
    : kind === "Service"
      ? "Service · " + code(kiosk!)
      : record
        ? "Edit " + kind
        : kind === "Kiosk"
          ? "Assign Kiosk"
          : kind === "Client"
            ? "Add Client"
            : "New Project";
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    const name = f.get("name"),
      isActive = f.has("active");
    try {
      if (kind === "Client") {
        const restaurant = {
          name,
          isActive,
          kioskHeading: f.get("heading"),
          kioskDescription: f.get("description"),
          ...readDisplay(f),
        };
        const user = {
          id: admin?.id,
          name: f.get("admin"),
          email: f.get("email"),
          password: f.get("password") || undefined,
        };
        if (c)
          await api("/super-admin/restaurants/" + c.id, "PUT", {
            ...restaurant,
            admin: admin ? user : undefined,
          });
        else
          await api("/super-admin/restaurants", "POST", {
            restaurant,
            admin: user,
          });
      } else if (kind === "Project") {
        const data = { name, isActive, description: f.get("description") };
        if (project)
          await api("/super-admin/projects/" + project.id, "PUT", data);
        else
          await api("/super-admin/projects", "POST", {
            ...data,
            restaurantId: owner,
          });
      } else if (kind === "Service") {
        await api("/devices/" + kiosk!.id, "PATCH", {
          enabled: !kiosk!.enabled,
        });
      } else {
        const data = {
          name,
          branch: f.get("branch"),
          projectId: f.get("project"),
          kioskCode: String(f.get("kioskCode")||"").trim()||undefined,
          ...selection(f),
        };
        if (kiosk) await api("/devices/" + kiosk.id, "PATCH", data);
        else {
          const result = await api<Pairing>("/devices", "POST", {
            pairByCode:true,
            ...data,
            restaurantId: owner,
          });
          if(!result.passcode) {reload();throw new Error("The kiosk was created on an older server. Update the API, then issue a passcode under Service.")}
          setKey(result);
          reload();
          return;
        }
      }
      reload();
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      className="product-dialog"
      aria-label={title}
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={(e) => {
        if (busy || key) e.preventDefault();
        else close();
      }}
    >
      <form onSubmit={submit}>
        <header>
          <h2>{title}</h2>
        </header>
        <div className="editor-fields">
          {key ? (
            <>
              <div className="wide pairing-card">
                <small>Kiosk ID</small><strong>{key.kioskCode}</strong>
                <small>One-time passcode</small><strong>{key.passcode}</strong>
                <p>Enter both in Food Kiosk Pilot 1.2.0. Expires {date(key.expiresAt)} IST.</p>
                <p>Keep this code private. Issue a replacement in Service if needed.</p>
              </div>
              <button
                className="secondary-button"
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(key.kioskCode+"\n"+key.passcode);
                    setCopied(true);
                  } catch {
                    setError("Select and copy both values manually.");
                  }
                }}
              >
                {copied ? <Check /> : <Copy />}
                {copied ? "Copied" : "Copy details"}
              </button>
            </>
          ) : kind === "Service" && kiosk ? (
            <>
              <p className="wide">
                {kiosk.restaurant.name} · {kiosk.project?.name} · {kiosk.name}
              </p>
              <div>
                Status <Status text={kiosk.status} />
                {kiosk.issue && kiosk.issue !== kiosk.status && <p>{kiosk.issue}</p>}
              </div>
              <div>
                Last seen (IST)<p>{date(kiosk.lastSeen)}</p>
              </div>
              <div>
                Agent version<p>{kiosk.agentVersion || "No check-in"}</p>
              </div>
              <div>
                Update status<p>{kiosk.agentVersion?.endsWith("-pilot") && kiosk.updateStatus === "Development" ? "Pilot · Website updates only" : kiosk.updateStatus || "Unknown"}</p>
              </div>
              <button
                disabled={
                  busy ||
                  kiosk.status === "Disabled" ||
                  kiosk.updateStatus === "Check requested" ||
                  (kiosk.updateStatus === "Development" && !kiosk.agentVersion?.endsWith("-pilot"))
                }
                type="button"
                className="secondary-button"
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api("/devices/" + kiosk.id + "/check-update", "POST");
                    reload();
                    close();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {kiosk.agentVersion?.endsWith("-pilot") ? "Check website update" : "Check for updates"}
              </button>
              {clients.find((c) => c.id === kiosk.restaurantId)?.isActive && (
                <a
                  className="secondary-button"
                  href={appPath(
                    "admin?client=" + kiosk.restaurantId + "#products",
                  )}
                >
                  Manage products
                </a>
              )}
              <button className="secondary-button" type="button" disabled={busy} onClick={async()=>{
                setBusy(true); setError("");
                try{setKey(await api<Pairing>("/devices/"+kiosk.id+"/passcode","POST",{}))}
                catch(e){setError((e as Error).message)}
                finally{setBusy(false)}
              }}>New setup passcode</button>
              <small className="wide">This replaces any unused code. Finish all payments and close the previous kiosk for 30 seconds before pairing a replacement.</small>
            </>
          ) : (
            <>
              {kind !== "Client" && (
                <label>
                  Client
                  <select
                    required
                    disabled={!!record}
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                  >
                    <option value="">Select client</option>
                    {clients
                      .filter((c) => c.isActive || owner === c.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {kind === "Kiosk" && (
                <label>
                  Project
                  <select
                    key={owner}
                    required
                    name="project"
                    defaultValue={
                      projects.find((p) => p.id === kiosk?.projectId)?.id || ""
                    }
                  >
                    <option value="">
                      {owner && !projects.length
                        ? "Create an active project first"
                        : "Select project"}
                    </option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                {kind === "Client" ? "Restaurant" : kind} name
                <input
                  name="name"
                  required
                  minLength={kind === "Kiosk" ? 1 : 2}
                  maxLength={100}
                  defaultValue={record?.name}
                />
              </label>
              {kind === "Client" && (
                <>
                  {(!c || admin) && (
                    <>
                      <label>
                        Admin name
                        <input
                          name="admin"
                          minLength={2}
                          required
                          defaultValue={admin?.name}
                        />
                      </label>
                      <label>
                        Admin email
                        <input
                          type="email"
                          name="email"
                          required
                          defaultValue={admin?.email}
                        />
                      </label>
                    </>
                  )}
                  {!c && (
                    <label>
                      Admin password
                      <input
                        name="password"
                        required
                        type="password"
                        autoComplete="new-password"
                        minLength={6}
                        maxLength={72}
                      />
                    </label>
                  )}
                  <label>
                    Kiosk heading
                    <input
                      name="heading"
                      maxLength={80}
                      defaultValue={c?.kioskHeading || ""}
                    />
                  </label>
                </>
              )}
              {kind==="Client" && <DisplayFields value={c}/>}
              {kind === "Kiosk" ? (
                <>
                <label>Kiosk ID
                  <input name="kioskCode" minLength={3} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9_\-]{2,31}" placeholder="Automatic ID" defaultValue={kiosk?code(kiosk):""} required={!!kiosk}/>
                </label>
                <label>
                  Branch
                  <input
                    name="branch"
                    maxLength={100}
                    defaultValue={kiosk?.branch || ""}
                  />
                </label>
                {!kiosk&&<small className="wide">A one-time passcode will appear after registration. Leave the ID blank to generate one.</small>}
                <ProductPicker key={owner} owner={owner} device={kiosk}/>
                {kiosk && <a className="wide back-link" target="_blank" rel="noopener" href={appPath("preview?previewMenu="+owner+"&kiosk="+kiosk.id)}>Preview saved kiosk</a>}
                </>
              ) : (
                <>
                  <label className="wide">
                    {kind === "Client" ? "Kiosk description" : "Description"}
                    <textarea
                      name="description"
                      maxLength={kind === "Client" ? 240 : 500}
                      defaultValue={
                        c?.kioskDescription || project?.description || ""
                      }
                    />
                  </label>
                  <label className="check-field wide">
                    <input
                      type="checkbox"
                      name="active"
                      defaultChecked={c?.isActive ?? project?.isActive ?? true}
                    />{" "}
                    Active
                  </label>
                  {record && (
                    <small className="wide">
                      Deactivating this {kind.toLowerCase()} stops its kiosks.
                    </small>
                  )}
                </>
              )}
            </>
          )}
        </div>
        <footer>
          {error && <p role="alert">{error}</p>}
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={close}
          >
            {key ? "Done" : "Cancel"}
          </button>
          {!key && (
            <button className="primary-button" disabled={busy}>
              {busy
                ? "Saving…"
                : kind === "Service"
                  ? kiosk?.enabled
                    ? "Disable kiosk"
                    : "Enable kiosk"
                  : record
                    ? "Save changes"
                    : kind === "Kiosk"
                      ? "Register kiosk"
                      : "Create " + kind.toLowerCase()}
            </button>
          )}
        </footer>
      </form>
    </dialog>
  );
}
