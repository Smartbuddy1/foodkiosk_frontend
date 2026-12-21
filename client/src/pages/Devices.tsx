import { useEffect, useState } from "react";
import { api, code, date, Status, List, type Device } from "./FleetManagement";

export default function Devices() {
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
  }, []);
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <List
        columns={[
          "Kiosk ID",
          "Kiosk",
          "Project",
          "Branch",
          "Status",
          "Last seen (IST)",
          "Agent / Update",
        ]}
        empty="No kiosks registered."
        rows={devices.map((d) => ({
          id: d.id,
          cells: [
            code(d),
            d.name,
            d.project?.name,
            d.branch || "Unassigned Branch",
            <span>
              <Status text={d.status} />
              {d.status !== "Disabled" && d.issue !== d.status && <small>{d.issue}</small>}
            </span>,
            date(d.lastSeen),
            <span>
              {d.agentVersion || "—"}
              <small>{d.agentVersion?.endsWith("-pilot") && d.updateStatus==="Development" ? "Pilot · Website updates only" : d.updateStatus}</small>
            </span>,
          ],
        }))}
      />
    </>
  );
}
