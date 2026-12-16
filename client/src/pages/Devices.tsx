import { useEffect, useState, type FormEvent } from "react";
import { request, getStoredToken } from "../lib/api";
type Device = {
  id: string;
  name: string;
  agentVersion: string | null;
  updateStatus: string | null;
  issue: string | null;
  enabled: boolean;
  status: string;
  lastSeen: string | null;
  restaurant: { name: string };
};
export default function Devices({
  clients,
}: {
  clients?: { id: string; name: string; isActive?: boolean }[];
}) {
  const [saving, setSaving] = useState(false);
  const active = clients?.filter(c => c.isActive !== false);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loadError,setLoadError]=useState("");
  const [error, setError] = useState("");
  const [key, setKey] = useState("");
  const token = getStoredToken() || "";
  async function load() {
    const res = await request<{ devices: Device[] }>("/devices", { token });
    setLoadError("");
    setDevices(res.devices);
  }
  useEffect(() => {
    const refresh = () => load().catch((e) => setLoadError(e.message));
    void refresh();
    const t = setInterval(refresh, 8000);
    return () => clearInterval(t);
  }, [token]);
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || key) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setSaving(true);setError("");
    try {
      const res = await request<{ key: string }>("/devices", {
        token,
        method: "POST",
        body: JSON.stringify(values),
      });
      setKey(res.key);
      form.reset();
      await load();
    } catch (e) {
      setError(String(e));
    } finally { setSaving(false); }
  }
  return (
    <>
      {(error || loadError) && <p role="alert">{error || loadError}</p>}
      {active && (active.length ? (
        <section className="module-card">
          <h2>Register a kiosk</h2>
          <form className="device-register" onSubmit={add}>
            <label>Client
              <select name="restaurantId" required defaultValue="">
                <option value="" disabled>Select a client</option>
                {active.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label>Kiosk name
              <input name="name" required pattern={".*\\S.*"} maxLength={100} placeholder="e.g. Main counter" />
            </label>
            <button disabled={saving || !!key} className="primary-button">{saving ? "Registering…" : "Register kiosk"}</button>
          </form>
        </section>
      ) : <div className="module-card"><h2>Register a kiosk</h2><p>Add or activate a client in Clients before registering a kiosk.</p></div>)}
      {key && (
        <div className="module-card">
          <label>Save this pairing key as KIOSK_KEY on the device. It is shown only once.
            <input readOnly value={key} onFocus={e => e.target.select()} />
          </label>
          <button className="secondary-button" onClick={() => setKey("")}>Done</button>
        </div>
      )}
      <div className="table-wrap responsive-list">
        <table>
          <thead>
            <tr>
              <th>Kiosk</th>
              <th>Client</th>
              <th>Status</th>
              <th>Last seen</th>
              <th>Agent / Update</th>
              {clients && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {!devices.length && (
              <tr>
                <td colSpan={clients ? 6 : 5}>No kiosks registered.</td>
              </tr>
            )}
            {devices.map((d) => (
              <tr key={d.id}>
                <td data-label="Kiosk">{d.name}</td>
                <td data-label="Client">{d.restaurant.name}</td>
                <td data-label="Status">
                  <span
                    className={
                      "badge " + (d.status === "Online" ? "good" : "warn")
                    }
                  >
                    {d.status}
                  </span>
                  {d.issue && d.status !== "Disabled" && (
                    <small className="block">{d.issue}</small>
                  )}
                </td>
                <td data-label="Last seen">
                  {d.lastSeen ? new Date(d.lastSeen).toLocaleString() : "Never"}
                </td>
                <td data-label="Agent / Update">
                  {d.agentVersion || "Unknown"} /{" "}
                  {d.updateStatus || "Not reported"}
                </td>
                {clients && (
                  <td data-label="Actions">
                    <button
                      className="ghost-button"
                      onClick={async () => {
                        setError("");
                        try {
                          await request("/devices/" + d.id, {
                            method: "PATCH",
                            token,
                            body: JSON.stringify({ enabled: !d.enabled }),
                          });
                          await load();
                        } catch (e) {
                          setError(String(e));
                        }
                      }}
                    >
                      {d.enabled ? "Disable" : "Enable"}
                    </button>
                    <button
                      className="secondary-button"
                      disabled={
                        !d.enabled ||
                        d.status === "Disabled" ||
                        d.updateStatus === "Check requested" ||
                        d.updateStatus === "Development"
                      }
                      onClick={async () => {
                        setError("");
                        try {
                          await request("/devices/" + d.id + "/check-update", {
                            method: "POST",
                            token,
                          });
                          await load();
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                    >
                      Check for updates
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
