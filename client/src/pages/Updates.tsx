import { useState, useEffect, useRef } from "react";
import { type Device, api, code, date, List, Toolbar } from "./FleetManagement";

type History = {
  canPublish: boolean;
  rcEnabled?: boolean;
  history: {
    id: number;
    kioskId: string;
    version: string;
    status: string;
    requestedAt: string;
    rcRelease?: { fromVersion: string; notes: string } | null;
  }[];
};
type FileInfo = {
  version: string;
  from?: string;
  baseHash?: string;
  notes?: string;
  signature: string;
};
function readRelease(raw: string): FileInfo {
  const r = JSON.parse(raw);
  if (!r || typeof r.version !== "string" || typeof r.signature !== "string")
    throw Error("Choose a signed Food Kiosk release.");
  if (
    r.format === "food-kiosk/windows-x64/application-v1" &&
    typeof r.from === "string" &&
    typeof r.baseHash === "string" &&
    typeof r.notes === "string" &&
    r.files &&
    r.notes.length <= 400
  )
    return r;
  if (Object.keys(r).length === 2 && /^\d+\.\d+\.\d+$/.test(r.version))
    return r;
  throw Error("Unsupported release. Use a Food Kiosk .foodrelease file.");
}
export default function Updates({
  devices,
  reload,
}: {
  devices: Device[];
  reload: () => void;
}) {
  const [info, setInfo] = useState<History>();
  const [release, setRelease] = useState<FileInfo>();
  const [ids, select] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const isRC = !!release?.from;
  const enabled = isRC ? info?.rcEnabled : info?.canPublish;
  const running = new Set(
    info?.history
      .filter(
        (h) =>
          h.rcRelease &&
          ["Offered", "Ready", "Paused", "Applying"].includes(h.status),
      )
      .map((h) => h.kioskId),
  );
  const available = devices.filter(
    (k) => k.status !== "Disabled" && !!k.agentVersion,
  );
  const eligible = available.filter((k) =>
    isRC
      ? k.agentVersion === release?.from &&
        k.rcHash === release?.baseHash &&
        !running.has(k.id)
      : release
        ? !k.rcHash &&
          k.updateStatus !== "Development" &&
          !k.agentVersion?.includes("-rc.")
        : !!k.rcHash,
  );
  const selected = eligible.filter((k) => ids.includes(k.id));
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
  function reset() {
    select([]);
    setError("");
    setMessage("");
    setRelease(undefined);
  }
  function clear() {
    reset();
    if (file.current) file.current.value = "";
  }
  async function choose(input?: File) {
    reset();
    if (!input) return;
    if (
      input.size > 512 * 1024 ||
      !input.name.toLowerCase().endsWith(".foodrelease")
    )
      return setError("Select a .foodrelease file up to 512 KB.");
    try {
      const parsed = readRelease(await input.text());
      if (file.current?.files?.[0] === input) setRelease(parsed);
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? "Invalid release file."
          : (e as Error).message,
      );
    }
  }
  async function run(task: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
      clear();
      setMessage(success);
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function publish() {
    if (
      !release ||
      !enabled ||
      !selected.length ||
      selected.length !== ids.length
    )
      return;
    const names = selected.map(code).join(", ");
    if (!window.confirm("Publish " + release.version + " to " + names + "?"))
      return;
    void run(
      () =>
        api(isRC ? "/devices/rc/publish" : "/devices/updates", "POST", {
          ids,
          release,
        }),
      (isRC ? "Release offered to " : "Feed check requested for ") +
        names +
        ". Check history for confirmation.",
    );
  }
  function control(id: number, action: string) {
    if (
      action === "cancel" &&
      !window.confirm("Cancel this kiosk's pending release?")
    )
      return;
    void run(
      () => api("/devices/rc/control", "POST", { id, action }),
      "Rollout updated.",
    );
  }
  return (
    <>
      <Toolbar
        title="Kiosk Updates"
        hint="Upload a signed release and choose which kiosks should receive it."
      />
      <section className="module-card release-tools">
        <h2>Publish an application update</h2>
        <label>
          Signed release file
          <input
            type="file"
            ref={file}
            accept=".foodrelease"
            disabled={busy}
            onChange={(e) => void choose(e.target.files?.[0])}
          />
        </label>
        {!release && (
          <p>
            {eligible.length} kiosks have checked in with RC support. Pilots up
            to 1.2.2 need the RC1 installer once.
          </p>
        )}
        {release && (
          <div>
            <strong>
              {isRC
                ? release.from + " → " + release.version
                : "Windows feed check for " + release.version}
            </strong>
            <p>
              {isRC
                ? release.notes
                : "This older notice only asks signed Windows agents to check their configured feed."}
            </p>
            {info && !enabled && (
              <p role="alert">
                {isRC
                  ? "Deploy the Food RC API first."
                  : "The Windows feed notice key is not configured."}
              </p>
            )}
          </div>
        )}
        {release && (
          <fieldset>
            <legend>Compatible kiosks · {selected.length} selected</legend>
            {eligible.map((k) => (
              <label key={k.id} className="check-field">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={ids.includes(k.id)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...ids, k.id]
                        : ids.filter((id) => id !== k.id),
                    )
                  }
                />
                <strong>{code(k)}</strong> {k.name} · {k.restaurant.name} ·{" "}
                {k.agentVersion} · {k.status}
              </label>
            ))}
            {!eligible.length && (
              <p>
                No matching kiosks. Check the starting version and active
                releases, then refresh.
              </p>
            )}
            {selected.length !== ids.length && (
              <p role="alert">
                Eligibility changed. Clear the file and select again.
              </p>
            )}
          </fieldset>
        )}
        <div className="actions">
          <button
            className="primary-button"
            disabled={
              !release ||
              !enabled ||
              busy ||
              !selected.length ||
              selected.length !== ids.length ||
              ids.length > 200
            }
            onClick={publish}
          >
            Publish to selected kiosks
          </button>
          <button disabled={busy} onClick={reload}>
            Refresh status
          </button>
          <button disabled={busy} onClick={clear}>
            Clear
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <p>
          RC updates restart only on the idle welcome screen after payments and
          printing finish. Offline kiosks check again when connected.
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
            "Actions",
          ]}
          empty="No releases published yet."
          rows={(info?.history || []).map((h) => {
            const k = devices.find((device) => device.id === h.kioskId);
            const pending =
              h.rcRelease && ["Offered", "Ready", "Paused"].includes(h.status);
            const paused = h.status === "Paused";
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
                pending ? (
                  <div className="actions">
                    <button
                      disabled={busy}
                      onClick={() => control(h.id, paused ? "resume" : "pause")}
                    >
                      {paused ? "Resume" : "Pause"}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => control(h.id, "cancel")}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  "—"
                ),
              ],
            };
          })}
        />
      </section>
    </>
  );
}
