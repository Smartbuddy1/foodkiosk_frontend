import { getStoredToken } from "../lib/api";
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
type Sequence = {
  deviceId: string;
  releases: FileInfo[];
  index: number;
  afterId: number;
  token: string | null;
};
const PENDING = ["Offered", "Ready", "Paused", "Applying"];
function readFile(raw: string) {
  const parsed = JSON.parse(raw);
  if (parsed?.format !== "food-kiosk/sequence-v1") return [readRelease(parsed)];
  const entries: unknown[] = parsed.releases;
  if (!Array.isArray(entries) || entries.length < 2 || entries.length > 12)
    throw Error("Choose a complete RC update package.");
  const releases = entries.map(readRelease);
  for (const [index, step] of releases.entries()) {
    const match = step.from?.match(/^1\.2\.3-rc\.([1-9]\d{0,5})$/);
    if (!match || step.version !== "1.2.3-rc." + (Number(match[1]) + 1) ||
        !/^[a-f0-9]{64}$/.test(step.baseHash || "") ||
        (index && step.from !== releases[index - 1].version))
      throw Error("The package must contain consecutive signed Food RC releases.");
  }
  return releases;
}
function matches(kiosk: Device, step: FileInfo) {
  return kiosk.agentVersion === step.from && kiosk.rcHash === step.baseHash;
}
function readRelease(input: unknown): FileInfo {
  const r = input as FileInfo & { format?: string; files?: unknown };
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
  const [steps, setSteps] = useState<FileInfo[]>([]);
  const [sequence, setSequence] = useState<Sequence>();
  const release = steps[steps.length - 1];
  const packageSelected = steps.length > 1;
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
          PENDING.includes(h.status),
      )
      .map((h) => h.kioskId),
  );
  const available = devices.filter(
    (k) => k.status !== "Disabled" && !!k.agentVersion,
  );
  const eligible = available.filter((k) =>
    isRC
      ? steps.some(step => matches(k, step)) &&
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
    setSteps([]);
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
      const parsed = readFile(await input.text());
      if (file.current?.files?.[0] === input) setSteps(parsed);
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
  const publishing = useRef(false);
  async function offer(step: Sequence) {
    if (publishing.current) return;
    publishing.current = true;
    setBusy(true);
    setError("");
    try {
      await api("/devices/rc/publish", "POST", {
        ids: [step.deviceId], release: step.releases[step.index],
      });
      clear();
      setSequence(step);
      reload();
    } catch (e) {
      setSequence(undefined);
      setError("Sequence stopped. " + (e as Error).message);
    } finally {
      publishing.current = false;
      setBusy(false);
    }
  }
  // Only the tab where the operator confirmed this sequence may advance it.
  // The API and the Mini PC both verify each signed file independently.
  useEffect(() => {
    if (!sequence || !info || busy) return;
    const { deviceId, releases, index, afterId, token } = sequence;
    const latest = info.history
      .filter(h => h.kioskId === deviceId && h.rcRelease && h.id > afterId)
      .sort((a, b) => b.id - a.id)[0];
    if (!latest) return;
    const kiosk = devices.find(k => k.id === deviceId);
    if (!info.rcEnabled || !kiosk || kiosk.status === "Disabled" ||
        token !== getStoredToken() || latest.version !== releases[index].version ||
        latest.rcRelease?.fromVersion !== releases[index].from) {
      setSequence(undefined);
      setError("Update sequence stopped. Check the kiosk and release history.");
      return;
    }
    if (PENDING.includes(latest.status)) return;
    if (latest.status !== "Installed") {
      setSequence(undefined);
      setError("Sequence stopped at " + latest.version + " (" + latest.status + ").");
      return;
    }
    if (kiosk.agentVersion !== latest.version) return; // Wait for the new check-in.
    const next = releases[index + 1];
    if (!next) {
      setSequence(undefined);
      setMessage(code(kiosk) + " installed " + latest.version + ".");
    } else if (!matches(kiosk, next)) {
      setSequence(undefined);
      setError("Kiosk build does not match the next signed release. Sequence stopped.");
    } else if (!document.hidden && !running.has(deviceId)) {
      void offer({ ...sequence, index: index + 1, afterId: latest.id });
    }
  }, [sequence, info, devices, busy]);
  function publish() {
    if (
      !release ||
      !enabled ||
      !selected.length ||
      selected.length !== ids.length
    )
      return;
    const names = selected.map(code).join(", ");
    if (packageSelected) {
      if (sequence || !info || selected.length !== 1) return;
      const kiosk = selected[0];
      const first = steps.findIndex(step => matches(kiosk, step));
      if (first < 0) return;
      const releases = steps.slice(first);
      if (!window.confirm("Update " + names + " from " + kiosk.agentVersion + " to " +
          release.version + "? This will install " + releases.length +
          " signed update(s) in order, with a restart after each. Keep this tab open.")) return;
      void offer({
        deviceId: kiosk.id, releases, index: 0, token: getStoredToken(),
        afterId: Math.max(0, ...info.history.map(h => h.id)),
      });
      return;
    }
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
            disabled={busy || !!sequence}
            onChange={(e) => void choose(e.target.files?.[0])}
          />
        </label>
        {sequence && (
          <div role="status">
            <strong>Step {sequence.index + 1} of {sequence.releases.length} &middot; {sequence.releases[sequence.index].version}</strong>
            <p>Keep this tab open and visible. The next release waits for Installed and a matching kiosk check-in.</p>
            <button disabled={busy} onClick={() => {
              setSequence(undefined);
              setMessage("Automatic updates stopped. The current offer is still in release history.");
            }}>Stop after this step</button>
          </div>
        )}
        {!release && !sequence && (
          <p>
            {eligible.length} kiosks have checked in with RC support. Pilots up
            to 1.2.2 need the RC1 installer once.
          </p>
        )}
        {release && (
          <div>
            <strong>
              {packageSelected ? "Update through " + release.version : isRC
                ? release.from + " → " + release.version
                : "Windows feed check for " + release.version}
            </strong>
            <p>
              {isRC
                ? release.notes
                : "This older notice only asks signed Windows agents to check their configured feed."}
            </p>
            {packageSelected && <p>Select one kiosk. Only its remaining updates will run, in order.</p>}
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
                  type={packageSelected ? "radio" : "checkbox"}
                  disabled={busy}
                  checked={ids.includes(k.id)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? packageSelected ? [k.id] : [...ids, k.id]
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
          <button disabled={busy || !!sequence} onClick={clear}>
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
