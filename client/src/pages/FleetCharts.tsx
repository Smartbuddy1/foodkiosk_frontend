import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { formatRupees } from "../lib/format";
import { axisMoney, statusSegments, week } from "./chartData";

function dateLabel(value: string) {
  return new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function FleetCharts({
  trend,
  statuses,
  asOf,
}: {
  trend: { date: string; revenue: number }[];
  statuses: string[];
  asOf?: string;
}) {
  const days = week(trend, asOf);
  const total = days.reduce((sum, d) => sum + d.revenue, 0);
  const segments = statusSegments(statuses);
  return (
    <div className="dashboard-two-col">
      <section className="module-card">
        <div className="dashboard-card-header">
          <div>
            <h2>Daily revenue</h2>
            <p>
              Paid orders · {dateLabel(days[0].date)} –{" "}
              {dateLabel(days[6].date)} IST
            </p>
          </div>
          <strong className="week-total">{formatRupees(total)}</strong>
        </div>
        {days.every((d) => d.revenue === 0) ? (
          <div className="chart-empty">No revenue in the last 7 days.</div>
        ) : (
          <div className="daily-plot">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={days}
                margin={{ top: 12, right: 20, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  vertical={false}
                  stroke="#dbe5f2"
                  strokeDasharray="4 4"
                />
                <XAxis
                  dataKey="date"
                  tickFormatter={dateLabel}
                  tickMargin={8}
                  minTickGap={6}
                  interval="preserveStartEnd"
                  tickLine={false}
                  stroke="#64748b"
                />
                <YAxis
                  width={58}
                  tickFormatter={axisMoney}
                  axisLine={false}
                  tickLine={false}
                  stroke="#64748b"
                />
                <Tooltip
                  labelFormatter={dateLabel}
                  formatter={(v) => formatRupees(Number(v))}
                />
                <Line
                  name="Revenue"
                  type="linear"
                  dataKey="revenue"
                  stroke="#2563eb"
                  strokeWidth={3}
                  dot={{ r: 3, strokeWidth: 2, fill: "white" }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
      <section className="module-card">
        <div className="dashboard-card-header">
          <div>
            <h2>Kiosk status</h2>
            <p>Based on the latest check-in</p>
          </div>
        </div>
        {!statuses.length ? (
          <div className="chart-empty">No kiosks registered.</div>
        ) : (
          <div className="status-breakdown">
            <div
              className="status-ring"
              style={{
                background:
                  "conic-gradient(" +
                  segments.map((s) => s.stop).join(",") +
                  ")",
              }}
            >
              <div>
                <strong>{statuses.length}</strong>
                {statuses.length === 1 ? "Kiosk" : "Kiosks"}
              </div>
            </div>
            <ul>
              {segments.map((s) => (
                <li key={s.label}>
                  <i style={{ background: s.color }} />
                  <span>{s.label}</span>
                  <b>{s.value}</b>
                  <small>
                    {s.portion.toLocaleString("en-IN", {
                      style: "percent",
                      maximumFractionDigits: 1,
                    })}
                  </small>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
