import { useEffect, useState } from "react";
import { api, code, date, Status, List, type Device } from "./FleetManagement";

import {
  DisplayFields,
  readDisplay,
  ProductPicker,
  selection,
  type Display,
} from "./ProfileFields";
import { machineStatus } from "./chartData";
import { appPath } from "../lib/appPath";

export default function Devices({
  canEdit = false,
  statusFilter,
  deviceFilter,
  onRename,
}: {
  canEdit?: boolean;
  statusFilter?: string;
  deviceFilter?: string;
  onRename?: (name: string) => void;
}) {
  const [editing, setEditing] = useState<Device>();
  const [display, setDisplay] = useState<Display>();
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [revision, reload] = useState(0);
  function close() {
    setEditing(undefined);
    setDisplay(undefined);
    setSaveError("");
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    try {
      if (editing)
        await api("/devices/" + editing.id, "PATCH", {
          name: f.get("name"),
          branch: f.get("branch"),
          ...selection(f),
        });
      else
        await api("/devices/display", "PUT", {
          name: f.get("name"),
          kioskHeading: f.get("heading"),
          kioskDescription: f.get("description"),
          ...readDisplay(f),
        });
      if (!editing) onRename?.(String(f.get("name")));
      close();
      reload((n) => n + 1);
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const [devices, setDevices] = useState<Device[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    async function refresh() {
      try {
        const result = await api<{ devices: Device[] }>("/devices");
        if (live) {
          setDevices(result.devices);
          setError("");
        }
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    }
    refresh();
    const timer = setInterval(refresh, 8000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [revision]);
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {canEdit && (
        <div className="profile-actions">
          <button
            className="primary-button"
            onClick={async () => {
              try {
                setDisplay(await api<Display>("/devices/display"));
              } catch (e) {
                setSaveError((e as Error).message);
              }
            }}
          >
            Shop branding & inactivity
          </button>
          {!(editing || display) && saveError && (
            <span role="alert">{saveError}</span>
          )}
        </div>
      )}
      {(editing || display) && (
        <dialog
          className="product-dialog"
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) close();
          }}
        >
          <form onSubmit={save}>
            <header>
              <h2>
                {editing
                  ? "Edit " + code(editing)
                  : "Shop branding & inactivity"}
              </h2>
            </header>
            <div className="editor-fields">
              <label>
                {editing ? "Kiosk name" : "Shop name"}
                <input
                  required
                  name="name"
                  minLength={editing ? 1 : 2}
                  maxLength={100}
                  defaultValue={editing?.name || display?.name}
                />
              </label>
              {editing ? (
                <>
                  <label>
                    Branch
                    <input
                      maxLength={100}
                      name="branch"
                      defaultValue={editing.branch || ""}
                    />
                  </label>
                  <ProductPicker
                    owner={editing.restaurantId}
                    device={editing}
                  />
                  <a
                    className="wide back-link"
                    target="_blank"
                    rel="noopener"
                    href={appPath(
                      "preview?previewMenu=" +
                        editing.restaurantId +
                        "&kiosk=" +
                        editing.id,
                    )}
                  >
                    Preview saved kiosk
                  </a>
                </>
              ) : (
                <>
                  <label>
                    Kiosk heading
                    <input
                      name="heading"
                      maxLength={80}
                      defaultValue={display?.kioskHeading || ""}
                    />
                  </label>
                  <label className="wide">
                    Kiosk description
                    <textarea
                      name="description"
                      maxLength={240}
                      defaultValue={display?.kioskDescription || ""}
                    />
                  </label>
                  <DisplayFields value={display} />
                </>
              )}
            </div>
            <footer>
              {saveError && <p role="alert">{saveError}</p>}
              <button
                className="secondary-button"
                type="button"
                onClick={close}
                disabled={busy}
              >
                Cancel
              </button>
              <button disabled={busy} className="primary-button">
                {busy ? "Saving…" : "Save changes"}
              </button>
            </footer>
          </form>
        </dialog>
      )}
      {(statusFilter || deviceFilter) && (
        <a className="machine-filter" href="#kiosks" aria-label="Clear kiosk filters">
          {[statusFilter, devices.find(d => d.id === deviceFilter)?.name].filter(Boolean).join(" / ") || "Selected kiosk"} · Clear filter
        </a>
      )}
      <List
        columns={[
          "Kiosk ID",
          "Kiosk",
          "Project",
          "Branch",
          "Status",
          "Last seen (IST)",
          "Agent / Update",
          ...(canEdit ? ["Menu"] : []),
        ]}
        empty={statusFilter || deviceFilter ? "No matching kiosks." : "No kiosks registered."}
        rows={devices.filter(d => (!deviceFilter || d.id === deviceFilter) &&
          (!statusFilter || machineStatus(d.status) === statusFilter)).map((d) => ({
          id: d.id,
          cells: [
            code(d),
            d.name,
            d.project?.name,
            d.branch || "Unassigned Branch",
            <span>
              <Status text={d.status} />
              {d.status !== "Disabled" && d.issue !== d.status && (
                <small>{d.issue}</small>
              )}
            </span>,
            date(d.lastSeen),
            <span>
              {d.agentVersion || "—"}
              <small>
                {d.agentVersion?.endsWith("-pilot") &&
                d.updateStatus === "Development"
                  ? "Pilot · Website updates only"
                  : d.updateStatus}
              </small>
            </span>,
            ...(canEdit
              ? [
                  <button
                    className="secondary-button"
                    onClick={() => setEditing(d)}
                  >
                    Edit kiosk
                  </button>,
                ]
              : []),
          ],
        }))}
      />
    </>
  );
}
