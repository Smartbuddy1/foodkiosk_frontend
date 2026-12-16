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
  clients?: { id: string; name: string }[];
}) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [error, setError] = useState("");
  const [key, setKey] = useState("");
  const token = getStoredToken() || "";
  async function load() {
    const res = await request<{ devices: Device[] }>("/devices", { token });
    setError("");
    setDevices(res.devices);
  }
  useEffect(() => {
    const refresh = () => load().catch((e) => setError(e.message));
    void refresh();
    const t = setInterval(refresh, 8000);
    return () => clearInterval(t);
  }, [token]);
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const res = await request<{ key: string }>("/devices", {
        token,
        method: "POST",
        body: JSON.stringify(values),
      });
      setKey(res.key);
      await load();
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {clients && (
        <form className="module-card settings-grid" onSubmit={add}>
          <label>
            Client
            <select name="restaurantId" required>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Kiosk name
            <input name="name" required maxLength={100} />
          </label>
          <button className="primary-button">Register kiosk</button>
        </form>
      )}
      {key && (
        <div className="module-card">
          <label>
            Copy this pairing key to the device’s KIOSK_KEY
            <input readOnly value={key} onFocus={(e) => e.target.select()} />
          </label>
          <button onClick={() => setKey("")}>Done</button>
        </div>
      )}
      <div className="table-wrap">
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
                <td>{d.name}</td>
                <td>{d.restaurant.name}</td>
                <td>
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
                <td>
                  {d.lastSeen ? new Date(d.lastSeen).toLocaleString() : "Never"}
                </td>
                <td>
                  {d.agentVersion || "Unknown"} /{" "}
                  {d.updateStatus || "Not reported"}
                </td>
                {clients && (
                  <td>
                    <button
                      className="ghost-button"
                      onClick={async () => {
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
