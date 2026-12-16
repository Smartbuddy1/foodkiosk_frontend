import { useState, useEffect } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download, Filter, CreditCard } from "lucide-react";
import { request, getStoredToken } from "../lib/api";
import { formatRupees } from "../lib/format";
import "./sales.css";
import { Toolbar, api, code, type Device } from "./FleetManagement";

type Named = { id: string; name: string };
type Row = Record<string, string | number | null>;
type Point = { name: string; value: number };
type Data = {
  summary: {
    orders: number;
    units?: number;
    gross?: number;
    revenue: number;
    discount: number;
    tax: number;
    packaging: number;
  };
  kiosks: (Named & { restaurant: { name: string } })[];
  rows: Row[];
  count: number;
  pageSize: number;
  interval?: "day" | "month";
  trend: Point[];
  methods: Point[];
  fleet: Point[];
  categories: Point[];
  top: Point[];
};
const labels = {
  transactions: "Revenue Report",
  dishes: "Dish Report",
  payments: "Payment Log",
};
const money = ["Gross", "Total", "Tax", "Subtotal", "Discount", "Packaging"];
function cell(key: string, value: Row[string]) {
  if (key === "Machine" && value)
    return "KIOSK-" + String(value).padStart(2, "0");
  return money.includes(key)
    ? formatRupees(Number(value))
    : String(value ?? "—");
}
function exportRows(rows: Row[], title: string, print: boolean) {
  if (!rows.length) throw new Error("No matching rows to export");
  const keys = Object.keys(rows[0]);
  if (print) {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0";
    document.body.append(frame);
    const win = frame.contentWindow!,
      doc = win.document;
    doc.title = title;
    const style = doc.createElement("style");
    style.textContent =
      "@page{size:landscape;margin:10mm} body{font:9pt Arial;color:#16233a} table{border-collapse:collapse;table-layout:fixed;width:100%;font-size:7pt}thead{background:#edf2ff;font-weight:bold}td{padding:4px;border:1px solid #cbd5e1;overflow-wrap:anywhere}tr{break-inside:avoid}";
    doc.head.append(style);
    doc.body.appendChild(doc.createElement("h2")).textContent = title;
    const table = doc.body.appendChild(doc.createElement("table"));
    const heading = table.createTHead().insertRow();
    keys.forEach((k) => (heading.insertCell().textContent = k));
    const body = table.createTBody();
    rows.forEach((row) => {
      const tr = body.insertRow();
      keys.forEach((k) => (tr.insertCell().textContent = cell(k, row[k])));
    });
    win.onafterprint = () => frame.remove();
    win.print();
    setTimeout(() => frame.remove(), 60000);
    return;
  }
  function quote(v: Row[string]) {
    const s = String(v ?? "");
    return (
      '"' +
      (typeof v === "string" && /^\s*[=+@-]/.test(s) ? "'" : "") +
      s.replace(/"/g, '""') +
      '"'
    );
  }
  const csv = [
    keys,
    ...rows.map((row) =>
      keys.map((k) => (k === "Machine" ? cell(k, row[k]) : row[k])),
    ),
  ]
    .map((row) => row.map(quote).join(","))
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = title.replace(/[^a-z0-9-]+/gi, "-") + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function chart(title: string, data: Point[], color: string, qty = false) {
  return (
    <section className="module-card">
      <div className="dashboard-card-header">
        <h2>{title}</h2>
      </div>
      {!data.length ? (
        <p className="empty-note">No paid orders for this selection.</p>
      ) : (
        <div style={{ height: 260 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis
                dataKey="name"
                fontSize={11}
                tickFormatter={(s) =>
                  s.length > 18 ? s.slice(0, 17) + "…" : s
                }
              />
              <YAxis width={68} fontSize={12} />
              <Tooltip
                formatter={(v) => (qty ? Number(v) : formatRupees(Number(v)))}
              />
              <Bar
                name={qty ? "Units" : "Sales"}
                dataKey="value"
                fill={color}
                radius={[5, 5, 0, 0]}
                maxBarSize={56}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
function day(ago = 0) {
  return new Date(Date.now() + 19800000 - ago * 86400000)
    .toISOString()
    .slice(0, 10);
}
const fyLabel = (y: number) => "FY " + y + "–" + (y + 1);

function series(
  data: Point[],
  from: string,
  to: string,
  interval: Data["interval"],
) {
  const start = Date.parse(from),
    end = Date.parse(to);
  const monthly = interval
    ? interval === "month"
    : end - start >= 62 * 86400000;
  const showYear =
    monthly &&
    from.slice(0, 4) !== to.slice(0, 4) &&
    from.slice(5, 7) === to.slice(5, 7);
  const values = new Map(data.map((p) => [p.name, p.value]));
  const points = new Map<string, Point>();
  for (let t = start; t <= end; t += 86400000) {
    const d = new Date(t),
      key = d.toISOString().slice(0, monthly ? 7 : 10);
    if (!points.has(key))
      points.set(key, {
        name: d.toLocaleDateString("en-IN", {
          month: "short",
          day: monthly ? undefined : "numeric",
          year: showYear ? "2-digit" : undefined,
          timeZone: "UTC",
        }),
        value: values.get(key) || 0,
      });
  }
  return [...points.values()];
}
function reportDate(value: string) {
  return new Date(value + "T00:00:00+05:30").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}
function RevenueCharts({
  points,
  total,
  annual,
}: {
  points: Point[];
  total: number;
  annual: boolean;
}) {
  const axes = (
    <>
      <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="#dbe5f2" />
      <XAxis
        dataKey="name"
        stroke="#64748b"
        minTickGap={12}
        interval="preserveStartEnd"
      />
      <YAxis
        width={62}
        stroke="#64748b"
        tickFormatter={(v) =>
          "₹" + Number(v).toLocaleString("en-IN", { notation: "compact" })
        }
      />
      <Tooltip formatter={(v) => formatRupees(Number(v))} />
    </>
  );
  return (
    <>
      <section className="module-card revenue-chart">
        <h2>{annual ? "Yearly " : ""}Transaction Revenue (₹)</h2>
        <div className="chart-total">
          Total Amount <b>{formatRupees(total)}</b>
        </div>
        <div className="monthly-plot">
          <ResponsiveContainer>
            <BarChart data={points}>
              {axes}
              <Bar
                dataKey="value"
                name="Revenue"
                maxBarSize={32}
                radius={[6, 6, 0, 0]}
                fill="#10b981"
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p>Paid amount (Rs.)</p>
      </section>
      <section className="module-card revenue-chart">
        <h2>Food Kiosk Performance &amp; Revenue Trend</h2>
        <div className="trend-plot">
          <ResponsiveContainer>
            <AreaChart data={points} margin={{ right: 24, top: 18 }}>
              <defs>
                <linearGradient id="revenue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity=".35" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity=".01" />
                </linearGradient>
              </defs>
              {axes}
              <Area
                type="monotone"
                name="Revenue"
                dataKey="value"
                fill="url(#revenue)"
                stroke="#059669"
                strokeWidth={4}
                dot={
                  points.length > 20
                    ? false
                    : { r: 4, strokeWidth: 3, fill: "white" }
                }
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </>
  );
}
export default function SalesReports({
  clients,
  analytics,
}: {
  clients?: Named[];
  analytics: boolean;
}) {
  const today = day();
  const fy = Number(today.slice(0, 4)) - (today.slice(5, 7) < "04" ? 1 : 0);
  const [draft, setDraft] = useState({
    from: fy + "-04-01",
    to: fy + 1 + "-03-31",
    range: String(fy),
    client: "",
    kiosk: "",
    method: "",
    q: "",
  });
  const [filter, setFilter] = useState(draft);
  const { from, to, client, kiosk, method, q } = filter;
  const [selected, setTab] = useState<keyof typeof labels>("transactions");
  const tab = analytics && selected === "payments" ? "transactions" : selected;
  const [page, setPage] = useState(1),
    [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ url: string; data: Data }>();
  const [kiosks, setKiosks] = useState<Device[]>([]);
  useEffect(() => {
    let live = true;
    api<{ devices: Device[] }>("/devices")
      .then((r) => {
        if (live) setKiosks(r.devices);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [refresh]);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const token = getStoredToken() || "";
  const params = new URLSearchParams({
    from,
    to,
    view: analytics ? "analytics" : tab,
    page: analytics ? "1" : String(page),
  });
  if (client) params.set("clientId", client);
  if (kiosk) params.set("kioskId", kiosk);
  if (method) params.set("method", method);
  if (q.trim()) params.set("q", q.trim());
  const url = "/reports?" + params;
  useEffect(() => {
    const abort = new AbortController();
    setError("");
    setResult(undefined);
    if (!from || !to || from > to) {
      setError("Choose a valid start and end date");
      return;
    }
    const timer = setTimeout(() => {
      request<Data>(url, { token, signal: abort.signal })
        .then((d) => {
          if (!abort.signal.aborted) {
            setResult({ url, data: d });
          }
        })
        .catch((e) => {
          if (!abort.signal.aborted) setError(e.message);
        });
    }, 250);
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [url, token, refresh]);
  async function download(print: boolean) {
    setBusy(true);
    setError("");
    try {
      const d = await request<Data>(url + "&download=1", { token });
      exportRows(
        print && tab === "transactions"
          ? d.rows.map((row) =>
              Object.fromEntries(fields.map((k) => [k, display(row, k)])),
            )
          : d.rows,
        labels[tab] +
          " · " +
          from +
          " to " +
          to +
          " IST · INR" +
          (print
            ? " · " +
              (tab === "dishes"
                ? "Gross sales " + formatRupees(d.summary.gross ?? 0)
                : "Paid " + formatRupees(d.summary.revenue))
            : ""),
        print,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const pending = (Object.keys(filter) as (keyof typeof filter)[]).some(
    (k) => filter[k] !== draft[k],
  );
  const data = result?.url === url ? result.data : undefined;
  const s = data?.summary;
  const custom = draft.range === "custom";
  const fields = analytics
    ? []
    : tab === "transactions"
      ? [
          "Date (IST)",
          "Client",
          "Kiosk",
          "Service",
          "Amount",
          "Status",
          "Gateway Ref",
        ]
      : Object.keys(data?.rows?.[0] || {});
  function display(row: Row, k: string) {
    if (tab !== "transactions") return cell(k, row[k]);
    switch (k) {
      case "Date (IST)":
        return new Date(
          String(row.IST).replace(" ", "T") + "+05:30",
        ).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        });
      case "Kiosk":
        return row.Machine
          ? "KIOSK-" + String(row.Machine).padStart(2, "0")
          : row.Kiosk;
      case "Service":
        return row.Items || "Food order";
      case "Amount":
        return formatRupees(Number(row.Total));
      case "Status":
        return row.State === "PAID" ? "Success" : row.State;
      case "Gateway Ref":
        return row.Payment || row.GatewayReference || "—";
      default:
        return row[k];
    }
  }
  return (
    <div className="food-sales">
      <Toolbar
        title={analytics ? "Graphical Analytics" : "Report"}
        hint={
          analytics
            ? "Track collections and dish sales by client and kiosk."
            : "Transaction logs, filters, and payment reconciliation " +
              (clients ? "across every client." : "across your kiosks.")
        }
      >
        {!analytics && (
          <button
            className="primary-button"
            disabled={pending || busy || !data?.count}
            onClick={() => download(true)}
          >
            <Download size={18} />
            {tab === "transactions"
              ? "Revenue"
              : tab === "payments"
                ? "Payment"
                : "Dish"}{" "}
            PDF
          </button>
        )}
      </Toolbar>
      <div className="report-tabs">
        {Object.entries(labels)
          .filter(([key]) => !analytics || key !== "payments")
          .map(([key, label]) => (
            <button
              key={key}
              aria-pressed={tab === key}
              onClick={() => {
                setPage(1);
                setTab(key as keyof typeof labels);
              }}
            >
              {label}
            </button>
          ))}
      </div>
      <form
        className={"module-card report-form" + (analytics ? " graphical" : "")}
        onSubmit={(e) => {
          e.preventDefault();
          setFilter(draft);
          setPage(1);
          setRefresh((n) => n + 1);
        }}
      >
        <div className="report-selects">
          {clients && (
            <label>
              Client Name
              <select
                value={draft.client}
                onChange={(e) =>
                  setDraft({ ...draft, client: e.target.value, kiosk: "" })
                }
              >
                <option value="">All Clients</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Kiosk ID
            <select
              value={draft.kiosk}
              onChange={(e) => setDraft({ ...draft, kiosk: e.target.value })}
            >
              <option value="">All Kiosks</option>
              {kiosks
                .filter((k) => !draft.client || k.restaurantId === draft.client)
                .map((k) => (
                  <option key={k.id} value={k.id}>
                    {code(k)} · {k.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <fieldset>
          {analytics && <legend>Filter Type</legend>}
          <label>
            <input
              name="type"
              type="radio"
              checked={!custom}
              onChange={() =>
                setDraft({
                  ...draft,
                  range: String(fy),
                  from: fy + "-04-01",
                  to: fy + 1 + "-03-31",
                })
              }
            />{" "}
            Financial Year
          </label>
          <label>
            <input
              name="type"
              type="radio"
              checked={custom}
              onChange={() =>
                setDraft({
                  ...draft,
                  range: "custom",
                  from: day(29),
                  to: today,
                })
              }
            />{" "}
            Date Range
          </label>
        </fieldset>
        <div className="report-period">
          {!custom ? (
            <label>
              Financial Year
              <select
                value={draft.range}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  setDraft({
                    ...draft,
                    range: String(y),
                    from: y + "-04-01",
                    to: y + 1 + "-03-31",
                  });
                }}
              >
                {[fy, fy - 1, fy - 2, fy - 3, fy - 4].map((y) => (
                  <option key={y} value={y}>
                    {y === fy ? "Current FY (Apr-Mar)" : fyLabel(y)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <label>
                From (IST)
                <input
                  required
                  type="date"
                  value={draft.from}
                  onChange={(e) => setDraft({ ...draft, from: e.target.value })}
                />
              </label>
              <label>
                Through (IST)
                <input
                  required
                  type="date"
                  min={draft.from}
                  value={draft.to}
                  onChange={(e) => setDraft({ ...draft, to: e.target.value })}
                />
              </label>
            </>
          )}
          <button className="primary-button">
            <Filter size={19} />
            Apply Filter
          </button>
        </div>
        <details>
          <summary>
            Payment and order filters
            {(draft.method || draft.q) &&
              " · " + [draft.method, draft.q].filter(Boolean).join(" · ")}
          </summary>
          <div className="report-period">
            <label>
              Payment
              <select
                value={draft.method}
                onChange={(e) => setDraft({ ...draft, method: e.target.value })}
              >
                <option value="">All methods</option>
                <option>UPI</option>
                <option>CARD</option>
                <option>CASH</option>
              </select>
            </label>
            <label>
              Search orders
              <input
                type="search"
                placeholder="Dish, kiosk ID, token or payment ID"
                value={draft.q}
                maxLength={100}
                onChange={(e) => setDraft({ ...draft, q: e.target.value })}
              />
            </label>
            {[1, 7, 30].map((n) => (
              <button
                key={n}
                type="button"
                className="secondary-button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    from: day(n - 1),
                    to: today,
                    range: "custom",
                  })
                }
              >
                {n === 1 ? "Today" : "Last " + n + " days"}
              </button>
            ))}
          </div>
        </details>
        {pending && (
          <p className="filter-prompt">
            Apply the new filters to see results.{" "}
            <button type="button" onClick={() => setDraft(filter)}>
              Undo changes
            </button>
          </p>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
      {!pending && !data && !error && <p role="status">Loading sales…</p>}
      {!pending && data && s && (
        <>
          <div className="report-summary">
            <div>
              <small>Order dates · IST</small>
              <strong>
                {reportDate(from)} – {reportDate(to)}
              </strong>
            </div>
            {tab === "dishes" ? (
              <>
                <div>
                  <small>Units sold</small>
                  <strong>{s.units ?? "—"}</strong>
                </div>
                <div>
                  <small>Gross dish sales</small>
                  <strong>
                    {s.gross === undefined ? "—" : formatRupees(s.gross)}
                  </strong>
                </div>
              </>
            ) : (
              <>
                <div>
                  <small>Paid orders</small>
                  <strong>{s.orders}</strong>
                </div>
                <div>
                  <small>Paid amount</small>
                  <strong>{formatRupees(s.revenue)}</strong>
                </div>
                <div>
                  <small>Average order</small>
                  <strong>
                    {formatRupees(s.orders ? s.revenue / s.orders : 0)}
                  </strong>
                </div>
              </>
            )}
            <div>
              <small>Discounts</small>
              <strong>{formatRupees(s.discount)}</strong>
            </div>
            <div>
              <small>Tax</small>
              <strong>{formatRupees(s.tax)}</strong>
            </div>
            <div>
              <small>Packaging</small>
              <strong>{formatRupees(s.packaging)}</strong>
            </div>
          </div>
          {analytics && !s.orders ? (
            <section className="module-card empty-note">
              No paid orders for these filters. Simulated checkout is excluded
              from sales.
            </section>
          ) : analytics ? (
            tab === "transactions" ? (
              <>
                <RevenueCharts
                  points={series(data.trend, from, to, data.interval)}
                  total={s.revenue}
                  annual={filter.range !== "custom"}
                />
                <div className="food-charts">
                  {chart("Payment breakdown", data.methods, "#059669")}
                  {chart("Top kiosks by collections", data.fleet, "#0891b2")}
                </div>
              </>
            ) : (
              <>
                {chart("Top dishes by quantity", data.top, "#7c3aed", true)}
                {chart(
                  "Top categories by gross sales",
                  data.categories,
                  "#ea580c",
                )}
              </>
            )
          ) : (
            <section className="module-card transactions">
              <div className="dashboard-card-header">
                <h2>
                  <CreditCard size={22} />
                  {tab === "transactions" ? "Transaction Logs" : labels[tab]}
                </h2>
                <strong>{data.count} records</strong>
              </div>
              {tab === "dishes" && (
                <p>Gross dish sales before discounts, tax and packaging.</p>
              )}
              {tab === "payments" && (
                <p>
                  Includes unpaid attempts. Only paid orders contribute to
                  revenue.
                </p>
              )}
              {data.rows.length ? (
                <div className="food-table">
                  <table>
                    <thead>
                      <tr>
                        {fields.map((k) => (
                          <th key={k}>{k}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.map((row, i) => (
                        <tr key={i}>
                          {fields.map((k) => (
                            <td data-label={k} key={k}>
                              {display(row, k)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="empty-note">
                  {tab === "payments"
                    ? "No payment attempts for these filters."
                    : "No paid orders for these filters. Simulated checkout is excluded from sales."}
                </p>
              )}
              <div className="food-tools">
                <span>
                  Page {page} of{" "}
                  {Math.max(1, Math.ceil(data.count / data.pageSize))}
                </span>
                <button
                  className="secondary-button"
                  disabled={pending || busy || !data.count}
                  onClick={() => download(false)}
                >
                  <Download size={17} /> CSV
                </button>
                <button
                  className="secondary-button"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                <button
                  className="secondary-button"
                  disabled={page * data.pageSize >= data.count}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
