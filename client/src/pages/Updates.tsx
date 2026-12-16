import { useState, useEffect, useRef } from "react";
import { type Device, api, code, date, List, Toolbar } from "./FleetManagement";
type History = {
  canPublish: boolean;
  history: {
    id: number;
    kioskId: string;
    version: string;
    status: string;
    requestedAt: string;
  }[];
};
export default function Updates({
  devices,
  reload,
}: {
  devices: Device[];
  reload: () => void;
}) {
  const [info, setInfo] = useState<History>();
  const [ids, select] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const eligible = devices.filter(
    (k) =>
      k.status !== "Disabled" &&
      k.agentVersion &&
      k.updateStatus !== "Development",
  );
  useEffect(() => {
    let live = true;
    api<History>("/devices/updates")
      .then((data) => {
        if (live) setInfo(data);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [devices]);
  function clear() {
    select([]);
    setError("");
    setMessage("");
    if (file.current) file.current.value = "";
  }
  async function publish() {
    const input = file.current?.files?.[0];
    if (!input || input.size > 4096 || !input.name.endsWith(".foodrelease"))
      return setError("Select a signed .foodrelease file up to 4 KB.");
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const release = JSON.parse(await input.text());
      await api("/devices/updates", "POST", { ids, release });
      clear();
      setMessage("Update checks queued for " + ids.length + " kiosks.");
      reload();
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? "Invalid release file."
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Toolbar
        title="Kiosk Updates"
        hint="Upload a signed release notice, choose kiosks and track their reported versions."
      />
      <section className="module-card release-tools">
        <h2>Publish an update</h2>
        <p>
          Publish the signed Windows installer to the configured Food release
          feed first. Selected kiosks will check the feed on their next
          heartbeat. Other agents still check hourly.
        </p>
        <label>
          Signed release file
          <input ref={file} type="file" accept=".foodrelease" />
        </label>
        <p>
          {info && !info.canPublish
            ? "Publishing is disabled. Set FOOD_RELEASE_PUBLIC_KEY on the Food API to verify signed release notices."
            : "Choose the .foodrelease file produced by the Food signing tool."}
        </p>
        <fieldset>
          <legend>Choose kiosks</legend>
          {eligible.map((k) => (
            <label key={k.id} className="check-field">
              <input
                type="checkbox"
                checked={ids.includes(k.id)}
                onChange={(e) =>
                  select(
                    e.target.checked
                      ? [...ids, k.id]
                      : ids.filter((id) => id !== k.id),
                  )
                }
              />
              <strong>{code(k)}</strong> {k.name} · {k.restaurant.name} · v
              {k.agentVersion} · {k.status} · {k.updateStatus}
            </label>
          ))}
          {!eligible.length && (
            <p>No eligible Windows agents have checked in.</p>
          )}
        </fieldset>
        <div className="actions">
          <button
            className="primary-button"
            disabled={!info?.canPublish || busy || !ids.length}
            onClick={publish}
          >
            Publish to selected kiosks
          </button>
          <button onClick={reload}>Refresh status</button>
          <button onClick={clear}>Clear</button>
        </div>
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <p>
          Agents verify the installer and install when idle during the 2–4 am
          maintenance window.
        </p>
      </section>
      <section className="module-card">
        <h2>Release history</h2>
        <List
          columns={[
            "Requested (IST)",
            "Kiosk",
            "Target",
            "Current version",
            "Status",
          ]}
          empty="No published checks."
          rows={(info?.history || []).map((h) => {
            const k = devices.find((k) => k.id === h.kioskId);
            return {
              id: String(h.id),
              cells: [
                date(h.requestedAt),
                k ? code(k) + " · " + k.name : "—",
                h.version,
                k?.agentVersion,
                h.status === "Checking" && k?.updateStatus
                  ? k.updateStatus
                  : h.status,
              ],
            };
          })}
        />
      </section>
    </>
  );
}
