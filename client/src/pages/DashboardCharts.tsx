import { useId, useState, type CSSProperties } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { week, statusSegments } from "./chartData";
import "./dashboard.css";

const palette = [
  ["Online", "#10b981"],
  ["Offline", "#f44345"],
  ["Printer issue", "#f59e0b"],
  ["No check-in", "#0ea5e9"],
  ["Disabled", "#64748b"],
  ["Unknown", "#8b5cf6"],
] as const;

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const dateLabel = (date: string) => day.format(new Date(date));
const moneyLabel = (value: number) =>
  value < 1000 ? currency.format(value) : "₹" + compact.format(value);

function DailyRevenue({ days }: { days: ReturnType<typeof week> }) {
  const gradient = useId().replace(/:/g, "");
  const [width, setWidth] = useState(0);
  const total = days.reduce((sum, d) => sum + d.revenue, 0);
  const max = Math.max(...days.map((d) => d.revenue));
  const step = Math.max(1, Math.ceil((max * 1.15) / 3));
  const axisWidth = max >= 1000 ? 64 : 44;
  const slot = (width - axisWidth) / days.length;
  const longest = Math.max(...days.map((d) => moneyLabel(d.revenue).length));
  const showValues = slot > longest * (width < 450 ? 6.4 : 8.5) + 3;
  return (
    <section className="overview-panel" aria-labelledby="daily-revenue">
      <h2 id="daily-revenue">7-Day Daily Revenue (₹)</h2>
      <p>
        {slot < 54
          ? dateLabel(days[0].date) + " – " + dateLabel(days[6].date) + " · IST"
          : "Daily collection trend over the last 7 days"}
      </p>
      <div className="collection-bars">
        {max === 0 && <span className="no-collections">No revenue in the last 7 days</span>}
        <ResponsiveContainer width="100%" height="100%" onResize={(w) => setWidth(w)}>
          <BarChart
            data={days}
            margin={{ top: 20, right: 1, left: 0, bottom: 8 }}
            accessibilityLayer
            barCategoryGap="13%"
          >
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3b82f6" />
                <stop offset="100%" stopColor="#a37bf6" />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--grid-rule)" strokeDasharray="4 4" />
            <XAxis
              dataKey="date"
              tickFormatter={
                slot < 54 ? (date: string) => String(Number(date.slice(-2))) : dateLabel
              }
              tickMargin={14}
              height={36}
              axisLine={false}
              tickLine={false}
              interval={0}
              tick={{ fill: "var(--dash-text)", fontWeight: 600 }}
            />
            <YAxis
              ticks={[0, step, step * 2, step * 3]}
              domain={[0, step * 3]}
              width={axisWidth}
              tickFormatter={moneyLabel}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "var(--dash-muted)" }}
            />
            <Tooltip
              labelFormatter={dateLabel}
              formatter={(value) => [currency.format(Number(value)), "Paid"]}
              cursor={{ fill: "var(--bar-hover)" }}
              contentStyle={{
                background: "var(--panel-surface)",
                border: "1px solid var(--grid-rule)",
                borderRadius: 10,
              }}
              itemStyle={{ color: "var(--dash-text)" }}
              separator=" · "
            />
            <Bar
              dataKey="revenue"
              fill={"url(#" + gradient + ")"}
              radius={[9, 9, 0, 0]}
              isAnimationActive={false}
            >
              {showValues && (
                <LabelList
                  dataKey="revenue"
                  position="top"
                  offset={7}
                  formatter={(value: number) => moneyLabel(value)}
                  fill="var(--dash-text)"
                  fontWeight={700}
                />
              )}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="sr-only">
        {days.map((d) => (
          <li key={d.date}>
            {dateLabel(d.date)} · {currency.format(d.revenue)}
          </li>
        ))}
      </ul>
      <div className="collection-total">
        7-day total <b>{currency.format(total)}</b>
      </div>
    </section>
  );
}

function MachineStatus({ statuses, kioskId }: { statuses: string[]; kioskId?: string }) {
  function machines(status?: string) {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (kioskId) params.set("device", kioskId);
    return params.size ? "#kiosks?" + params.toString().replace(/\+/g, "%20") : "#kiosks";
  }
  const [highlight, setHighlight] = useState("");
  const segments = statusSegments(statuses);
  const groups = palette.flatMap(([label, color]) => {
    const segment = segments.find((s) => s.label === label);
    return label === "Unknown" && !segment
      ? []
      : [{ label, color, count: segment?.value ?? 0, portion: segment?.portion ?? 0 }];
  });
  const active = groups.find((s) => s.label === highlight);
  return (
    <section className="overview-panel" aria-labelledby="machine-status">
      <h2 id="machine-status">Machine Status Distribution</h2>
      <p>{kioskId ? "Live status of the selected kiosk" : "Live operational status of all registered machines"}</p>
      <div className="machine-plot">
        <a
          className="machine-donut"
          href={machines()}
          aria-label={"View all " + statuses.length + " machines"}
        >
          <svg viewBox="0 0 200 200" aria-hidden="true">
            {!statuses.length && <circle cx="100" cy="100" r="88" stroke="var(--grid-rule)" />}
            {groups.map(({ label, color, portion }, i) => {
              if (!portion) return null;
              const start = groups.slice(0, i).reduce((n, s) => n + s.portion, 0) * 100;
              const gap = segments.length === 1 ? 0 : Math.min(1.2, portion * 20);
              const arc = portion * 100 - gap;
              return (
                <circle
                  key={label}
                  cx="100"
                  cy="100"
                  r="88"
                  pathLength="100"
                  stroke={color}
                  strokeDasharray={arc + " " + (100 - arc)}
                  strokeDashoffset={-start - gap / 2}
                  opacity={active && active.label !== label ? 0.28 : 1}
                />
              );
            })}
          </svg>
          <strong>{(active?.count ?? statuses.length).toLocaleString("en-IN")}</strong>
          <span>
            {active
              ? active.portion.toLocaleString("en-IN", {
                  style: "percent",
                  maximumFractionDigits: 1,
                }) +
                " " +
                active.label
              : "Total Machines"}
          </span>
        </a>
      </div>
      <div className="machine-legend">
        {groups.map(({ label, color, count }) => (
          <a
            key={label}
            href={machines(label)}
            style={{ "--tone": color } as CSSProperties}
            onMouseEnter={() => setHighlight(label)}
            onMouseLeave={() => setHighlight("")}
            onFocus={() => setHighlight(label)}
            onBlur={() => setHighlight("")}
          >
            <span>{label}</span>
            <strong>{count.toLocaleString("en-IN")}</strong>
          </a>
        ))}
      </div>
    </section>
  );
}

export function DashboardCharts({
  trend,
  statuses,
  kioskId,
  asOf,
}: {
  trend: { date: string; revenue: number }[];
  statuses: string[];
  kioskId?: string;
  asOf?: string;
}) {
  return (
    <div className="overview-charts">
      <DailyRevenue days={week(trend, asOf)} />
      <MachineStatus statuses={statuses} kioskId={kioskId} />
    </div>
  );
}
