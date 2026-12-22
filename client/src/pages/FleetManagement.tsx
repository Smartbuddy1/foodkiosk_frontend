import { DisplayFields, ProductPicker, readDisplay, selection, type Display } from "./ProfileFields";
import { statusColors } from "./chartData";
import { appPath } from "../lib/appPath";
import { useState, type ReactNode } from "react";
import { SquarePen, Trash2, Activity, Search } from "lucide-react";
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
  restaurant: { name: string; isActive?: boolean };
  setupExpires?: string | null;
  branch?: string;
  enabled: boolean;
  projectId: string;
  project?: { name: string; isActive: boolean };
  agentVersion?: string;
  rcHash?: string | null;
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
function PairingFields({ device, editOnly = false, reconnect = false }: {
  device?: Device; editOnly?: boolean; reconnect?: boolean;
}) {
  return (
    <>
      <label>
        Kiosk ID
        <input name="kioskCode" minLength={3} maxLength={32} readOnly={reconnect}
          pattern="[A-Za-z0-9][A-Za-z0-9_\-]{2,31}" placeholder="KIOSK-01"
          autoComplete="off" spellCheck={false} defaultValue={device ? code(device) : ""} required />
      </label>
      {!editOnly && (
        <>
          <label>
            Kiosk Passcode
            <input name="passcode" type="password" autoComplete="new-password"
              inputMode="numeric" pattern="[0-9]{10}" minLength={10} maxLength={10}
              placeholder={reconnect ? "Enter the same 10 digits" : "Choose 10 digits"}
              title="Enter a 10-digit passcode" required />
          </label>
          <small className="wide">Enter this ID and passcode on the Windows kiosk within 24 hours.
            Pairing works once. Keep the same passcode for staff exit with Ctrl + Shift + X on version 1.2.2 or later. You cannot view it after saving.</small>
        </>
      )}
    </>
  );
}
export type Editor =
  | { kind: "Client"; record?: Client; loginOnly?: boolean }
  | { kind: "Project"; record?: Project }
  | { kind: "Kiosk" | "Service"; record?: Device };
export function FleetEditor({
  editor,
  clients,
  close,
  reload,
  onLoginSaved,
}: {
  editor: Editor;
  clients: Client[];
  close: () => void;
  reload: () => void;
  onLoginSaved?: (message:string) => void;
}) {
  const { kind, record } = editor;
  const c = editor.kind === "Client" ? editor.record : undefined;
  const loginOnly = editor.kind === "Client" && !!editor.loginOnly && !!c;
  const [adminId, setAdminId] = useState(c?.users[0]?.id);
  const admin = c?.users.find(user => user.id === adminId);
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
  const [setupMode, setSetupMode] = useState<"change" | "reconnect">();
  const resetting = !!setupMode;
  const reconnect = setupMode === "reconnect";
  const inactiveOwner = kiosk?.restaurant.isActive === false || kiosk?.project?.isActive === false;
  const projects =
    clients.find((r) => r.id === owner)?.projects.filter((p) => p.isActive) ||
    [];
  const title = loginOnly ? (admin ? "Set password" : "Create login") : resetting
    ? reconnect ? "Reconnect Mini PC" : "Set ID and passcode"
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
      isActive = loginOnly ? c!.isActive : f.has("active");
    try {
      if (kind === "Client") {
        const restaurant = loginOnly
          ? {}
          : {
              name,
              isActive,
              kioskHeading: f.get("heading"),
              kioskDescription: f.get("description"),
              ...readDisplay(f),
            };
        const password = String(f.get("password") || "");
        const email = String(f.get("email") || "")
          .trim()
          .toLowerCase();
        const adminName = String(f.get("admin") || "").trim();
        const needsLogin =
          loginOnly ||
          !c ||
          !!admin ||
          !!(email || adminName || password || f.get("confirmPassword"));
        const passwordOnly = loginOnly && !!admin;
        if (needsLogin && !passwordOnly && (!email || adminName.length < 2))
          throw new Error(
            "Enter the admin name and email to set up this login.",
          );
        if (needsLogin && (!admin || loginOnly) && !password)
          throw new Error("Enter a password for this client login.");
        if (
          password &&
          (password.trim().length < 6 ||
            new TextEncoder().encode(password).length > 72)
        )
          throw new Error(
            "Use at least 6 characters and up to 72 bytes for the admin password.",
          );
        if (password !== f.get("confirmPassword"))
          throw new Error("Admin passwords do not match.");
        const user = passwordOnly
          ? { id: admin.id, password }
          : {
              id: admin?.id,
              name: adminName,
              email,
              password: password || undefined,
            };
        if (c) {
          const result = await api<{ passwordSaved?: boolean }>(
            "/super-admin/restaurants/" + c.id,
            "PUT",
            {
              ...restaurant,
              admin: needsLogin ? user : undefined,
            },
          );
          if (password && !result?.passwordSaved)
            throw new Error(
              "The API did not confirm the password change. Update the Food backend and retry.",
            );
        } else {
          await api("/super-admin/restaurants", "POST", {
            restaurant,
            admin: user,
          });
        }
        if (password)
          onLoginSaved?.(
            (admin ? "Password updated for " : "Client login created for ") +
              email +
              (isActive
                ? ". Sign in on the Admin Login page."
                : ". Activate this client before signing in."),
          );
      } else if (kind === "Project") {
        const data = { name, isActive, description: f.get("description") };
        if (project)
          await api("/super-admin/projects/" + project.id, "PUT", data);
        else
          await api("/super-admin/projects", "POST", {
            ...data,
            restaurantId: owner,
          });
      } else if (kind === "Service" && resetting) {
        const saved = await api<{ kioskCode: string; expiresAt: string }>("/devices/" + kiosk!.id + "/setup", "POST", {
          kioskCode: f.get("kioskCode"),
          passcode: f.get("passcode"),
        });
        if (!saved?.kioskCode || !saved.expiresAt)
          throw new Error("The server did not confirm setup. Refresh Kiosks before retrying.");
        onLoginSaved?.(
          "Setup ready for " + saved.kioskCode + " until " + date(saved.expiresAt) +
          " IST. On the Mini PC, enter this ID and the same 10 digits once. If setup is closed, open Configure kiosk from Windows Start."
        );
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
          await api("/devices/register", "POST", {
            ...data,
            passcode: f.get("passcode"),
            restaurantId: owner,
          });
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
        if (busy) e.preventDefault();
        else close();
      }}
    >
      <form onSubmit={submit}>
        <header>
          <h2>{title}</h2>
        </header>
        <div className="editor-fields">
          {resetting && kiosk ? (
            <>
              <p className="wide">{kiosk.restaurant.name} · {kiosk.name}</p>
              {reconnect && (
                <p className="wide">Keep this kiosk and its assigned products. Enter the same 10 digits you will use on the Mini PC. This renews setup even if the previous code expired or was already used.</p>
              )}
              <PairingFields device={kiosk} reconnect={reconnect} />
              <small className="wide">Saving disconnects the previous device and replaces its credentials.
                Finish payments and printing, then close the previous kiosk for 30 seconds before saving.</small>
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
              <div className="wide kiosk-reconnect">
                <strong>{inactiveOwner ? "Activate the client and project first"
                  : !kiosk.enabled ? "Enable this kiosk first"
                  : kiosk.setupExpires
                  ? Date.parse(kiosk.setupExpires) <= Date.now()
                    ? "Setup passcode expired"
                    : "Setup valid until " + date(kiosk.setupExpires) + " IST"
                  : "Reinstalling on the same Mini PC?"}</strong>
                <p>After an update, keep this kiosk. If setup asks for your passcode again, renew it here without deleting the kiosk.</p>
                <button className="primary-button" type="button"
                  disabled={busy || !kiosk.enabled || inactiveOwner}
                  onClick={() => { setError(""); setSetupMode("reconnect"); }}>
                  Reconnect Mini PC
                </button>
              </div>
              <button className="secondary-button wide" type="button" disabled={busy || !kiosk.enabled || inactiveOwner}
                onClick={() => { setError(""); setSetupMode("change"); }}>
                Set ID and passcode
              </button>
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
              {!loginOnly && <label>
                {kind === "Client" ? "Restaurant" : kind} name
                <input
                  name="name"
                  required
                  minLength={kind === "Kiosk" ? 1 : 2}
                  maxLength={100}
                  defaultValue={record?.name}
                />
              </label>}
              {kind === "Client" && (
                <>
                  <div className="wide">
                    <strong>{loginOnly ? c?.name : "Client admin login"}</strong>
                    <p>{loginOnly
                      ? admin ? "Enter a new password. This signs the admin out on all devices." : "Create an admin account for this client to manage products and view orders."
                      : admin
                      ? "Leave both password fields blank to keep the current password. A new password signs this admin out on all devices."
                      : c ? "No login yet. Fill in all four fields to create one, or leave them blank to edit only the shop."
                      : "The client uses this email and password to manage products and view orders."}</p>
                  </div>
                  {c && c.users.length > 1 && (
                    <label className="wide">Choose admin
                      <select value={adminId} onChange={e=>setAdminId(Number(e.target.value))}>
                        {c.users.map(user=><option key={user.id} value={user.id}>{user.email}</option>)}
                      </select>
                    </label>
                  )}
                  <div key={adminId || "new"} className="wide client-login-fields">
                      <label>
                        Admin name
                        <input
                          name="admin"
                          minLength={2}
                          autoComplete="off"
                          required={loginOnly || !c || !!admin}
                          readOnly={loginOnly && !!admin}
                          tabIndex={loginOnly && admin ? -1 : undefined}
                          defaultValue={admin?.name}
                        />
                      </label>
                      <label>
                        Admin email
                        <input
                          type="email"
                          name="email"
                          autoComplete="off"
                          required={loginOnly || !c || !!admin}
                          readOnly={loginOnly && !!admin}
                          tabIndex={loginOnly && admin ? -1 : undefined}
                          defaultValue={admin?.email}
                        />
                      </label>
                    <label>
                      {admin ? "New admin password" : "Admin password"}
                      <input
                        name="password"
                        required={loginOnly || !c}
                        autoFocus={loginOnly && !!admin}
                        type="password"
                        autoComplete="new-password"
                        placeholder={admin && !loginOnly ? "Keep current password" : "At least 6 characters"}
                        minLength={6}
                        maxLength={72}
                      />
                    </label>
                    <label>
                      Confirm password
                      <input name="confirmPassword" type="password" autoComplete="new-password"
                        required={loginOnly || !c} maxLength={72} placeholder="Repeat the password" />
                    </label>
                  </div>
                  {!loginOnly && <label>
                    Kiosk heading
                    <input
                      name="heading"
                      maxLength={80}
                      defaultValue={c?.kioskHeading || ""}
                    />
                  </label>}
                </>
              )}
              {kind==="Client" && !loginOnly && <DisplayFields value={c}/>}
              {kind === "Kiosk" ? (
                <>
                <PairingFields device={kiosk} editOnly={!!kiosk} />
                <label>
                  Branch
                  <input
                    name="branch"
                    maxLength={100}
                    defaultValue={kiosk?.branch || ""}
                  />
                </label>
                <ProductPicker key={owner} owner={owner} device={kiosk}/>
                {kiosk && <a className="wide back-link" target="_blank" rel="noopener" href={appPath("preview?previewMenu="+owner+"&kiosk="+kiosk.id)}>Preview saved kiosk</a>}
                </>
              ) : !loginOnly && (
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
            Cancel
          </button>
          <button className="primary-button" disabled={busy}>
              {busy
                ? "Saving…"
                : loginOnly ? (admin ? "Save password" : "Create login")
                : resetting ? reconnect ? "Renew setup" : "Save ID and passcode"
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
        </footer>
      </form>
    </dialog>
  );
}
