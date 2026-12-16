import { useState, useEffect } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Receipt,
  IndianRupee,
  ShoppingBag,
  Percent,
  Download,
  Printer,
} from "lucide-react";
import { request, getStoredToken } from "../lib/api";
import { formatRupees } from "../lib/format";
import { PortalMetric } from "./PortalMetric";
import "./sales.css";

type Named = { id: string; name: string };
type Row = Record<string, string | number | null>;
type Point = { name: string; value: number };
type Data = {
  summary: {
    orders: number;
    revenue: number;
    discount: number;
    tax: number;
    packaging: number;
  };
  kiosks: (Named & { restaurant: { name: string } })[];
  rows: Row[];
  count: number;
  pageSize: number;
  trend: Point[];
  methods: Point[];
  fleet: Point[];
  categories: Point[];
  top: Point[];
};
const labels = {
  transactions: "Paid transactions",
  dishes: "Dish sales",
  payments: "Payment log",
};
const money = ["Gross", "Total", "Tax", "Subtotal", "Discount", "Packaging"];
function cell(key: string, value: Row[string]) {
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
  const csv = [keys, ...rows.map((row) => keys.map((k) => row[k]))]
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

export default function SalesReports({
  clients,
  analytics,
}: {
  clients?: Named[];
  analytics: boolean;
}) {
  const today = day();
  const fy = Number(today.slice(0, 4)) - (today.slice(5, 7) < "04" ? 1 : 0);
  const [range, setRange] = useState("30");
  const [from, setFrom] = useState(day(29)),
    [to, setTo] = useState(today);
  const [client, setClient] = useState(""),
    [kiosk, setKiosk] = useState(""),
    [method, setMethod] = useState("");
  const [tab, setTab] = useState<keyof typeof labels>("transactions");
  const [q, setQ] = useState(""),
    [page, setPage] = useState(1),
    [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ url: string; data: Data }>(),
    [kiosks, setKiosks] = useState<Data["kiosks"]>([]);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const token = getStoredToken() || "";
  const params = new URLSearchParams({
    from,
    to,
    view: analytics ? "analytics" : tab,
    page: String(page),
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
            setKiosks(d.kiosks);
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
  function period(s: string) {
    setRange(s);
    setPage(1);
    if (s === "custom") return;
    if (Number(s) > 1000) {
      setFrom(s + "-04-01");
      setTo(Number(s) + 1 + "-03-31");
    } else {
      setFrom(day(Number(s) - 1));
      setTo(today);
    }
  }
  async function download(print: boolean) {
    setBusy(true);
    setError("");
    try {
      const d = await request<Data>(url + "&download=1", { token });
      exportRows(
        d.rows,
        labels[tab] + " · " + from + " to " + to + " IST · INR",
        print,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const data = result?.url === url ? result.data : undefined;
  const s = data?.summary;
  return (
    <div className="food-sales">
      <section className="module-card">
        <div className="dashboard-card-header">
          <h2>Filters</h2>
          <button
            className="secondary-button"
            onClick={() => setRefresh((x) => x + 1)}
          >
            Refresh
          </button>
        </div>
        <div className="food-filters" onChange={() => setPage(1)}>
          {clients && (
            <label>
              Client
              <select
                value={client}
                onChange={(e) => {
                  setClient(e.target.value);
                  setKiosk("");
                  setKiosks([]);
                }}
              >
                <option value="">All clients</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Kiosk
            <select value={kiosk} onChange={(e) => setKiosk(e.target.value)}>
              <option value="">All kiosks</option>
              {kiosks.map((k) => (
                <option key={k.id} value={k.id}>
                  {clients && !client ? k.restaurant.name + " / " : ""}
                  {k.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Period
            <select value={range} onChange={(e) => period(e.target.value)}>
              <option value="1">Today</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              {[fy, fy - 1, fy - 2].map((y) => (
                <option value={y} key={y}>
                  {fyLabel(y)}
                </option>
              ))}
              <option value="custom">Custom dates</option>
            </select>
          </label>
          <label>
            From (IST)
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                period("custom");
              }}
            />
          </label>
          <label>
            Through (IST)
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                period("custom");
              }}
            />
          </label>
          <label>
            Payment
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">All methods</option>
              <option>UPI</option>
              <option>CARD</option>
            </select>
          </label>
          <label>
            Search orders
            <input
              type="search"
              placeholder="Dish, token or payment ID"
              maxLength={100}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>
      </section>
      {error && (
        <p className="empty-note" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Loading sales…</p>}
      {data && s && (
        <>
          <div className="metrics-grid dashboard-metrics">
            <PortalMetric
              label="Paid orders"
              value={s.orders}
              detail="Selected dates"
              icon={Receipt}
              color="#2563eb"
            />
            <PortalMetric
              label="Collections"
              value={formatRupees(s.revenue)}
              detail="Including tax"
              icon={IndianRupee}
              color="#059669"
            />
            <PortalMetric
              label="Average order"
              value={formatRupees(s.orders ? s.revenue / s.orders : 0)}
              detail="Per paid order"
              icon={ShoppingBag}
              color="#7c3aed"
            />
            <PortalMetric
              label="Tax"
              value={formatRupees(s.tax)}
              detail="Paid orders"
              icon={Percent}
              color="#ea580c"
            />
          </div>
          <p>
            Discounts {formatRupees(s.discount)} · Packaging{" "}
            {formatRupees(s.packaging)} · Sales by order date in IST
          </p>
          {analytics ? (
            <div className="food-charts">
              {chart("Collections over time", data.trend, "#2563eb")}
              {chart("Top dishes by quantity", data.top, "#7c3aed", true)}
              {chart("Payment breakdown", data.methods, "#059669")}
              {chart(
                "Top categories by gross sales",
                data.categories,
                "#ea580c",
              )}
              {chart("Top kiosks by collections", data.fleet, "#0891b2")}
            </div>
          ) : (
            <section className="module-card">
              <div className="food-tools">
                {Object.entries(labels).map(([v, l]) => (
                  <button
                    key={v}
                    className={
                      v === tab ? "primary-button" : "secondary-button"
                    }
                    onClick={() => {
                      setTab(v as keyof typeof labels);
                      setPage(1);
                    }}
                  >
                    {l}
                  </button>
                ))}
                <button
                  className="secondary-button"
                  disabled={busy || !data.count}
                  onClick={() => download(false)}
                >
                  <Download size={17} /> CSV
                </button>
                <button
                  className="secondary-button"
                  disabled={busy || !data.count}
                  onClick={() => download(true)}
                >
                  <Printer size={17} /> Print / PDF
                </button>
              </div>
              {tab === "dishes" && (
                <p>
                  Gross sales include all dishes in matching paid orders, before
                  discounts, tax and packaging.
                </p>
              )}
              {tab === "payments" && (
                <p>
                  Includes unpaid attempts. Only paid orders count towards
                  collections.
                </p>
              )}
              {data.rows.length ? (
                <div className="food-table">
                  <table>
                    <thead>
                      <tr>
                        {Object.keys(data.rows[0]).map((k) => (
                          <th key={k}>{k}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.map((row, i) => (
                        <tr key={i}>
                          {Object.entries(row).map(([k, v]) => (
                            <td key={k}>{cell(k, v)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="empty-note">
                  No matching records. Try another period or kiosk.
                </p>
              )}
              <div className="food-tools">
                <span>
                  {data.count} records · Page {page} of{" "}
                  {Math.max(1, Math.ceil(data.count / data.pageSize))}
                </span>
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
