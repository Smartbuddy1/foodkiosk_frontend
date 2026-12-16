import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from "recharts";
export function FleetCharts({
  trend,
  statuses,
}: {
  trend: { date: string; revenue: number }[];
  statuses: string[];
}) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.now() + 19800000);
    date.setUTCDate(date.getUTCDate() - 6 + i);
    return {
      day: date.toLocaleDateString(undefined, {
        weekday: "short",
        timeZone: "UTC",
      }),
      revenue:
        trend.find((d) => d.date === date.toISOString().slice(0, 10))
          ?.revenue || 0,
    };
  });
  const distribution = ["Online", "Offline", "Disabled"].map((name) => ({
    name,
    value: statuses.filter((s) => s === name).length,
  }));
  return (
    <div className="dashboard-two-col">
      <section className="module-card">
        <div className="dashboard-card-header">
          <div>
            <h2>7-Day Daily Revenue (₹)</h2>
            <p>Daily collection trend over the last 7 days</p>
          </div>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={days}>
              <CartesianGrid
                vertical={false}
                stroke="#dbe5f2"
                strokeDasharray="4 4"
              />
              <XAxis dataKey="day" />
              <YAxis tickFormatter={(v) => "₹" + v} />
              <Tooltip />
              <Line
                type="monotone"
                dataKey="revenue"
                stroke="#2563eb"
                strokeWidth={3}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
      <section className="module-card">
        <div className="dashboard-card-header">
          <div>
            <h2>Kiosk Alert &amp; Status Distribution</h2>
            <p>Live hardware alerts and status across all food kiosks</p>
          </div>
        </div>
        <div className="h-52 ring-wrap">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={distribution}
                dataKey="value"
                innerRadius="68%"
                outerRadius="94%"
                stroke="none"
              >
                {["#10b981", "#ef4444", "#94a3b8"].map((c) => (
                  <Cell key={c} fill={c} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <div className="ring-total">
            <b>{statuses.length}</b>Total Kiosks
          </div>
        </div>
        <div className="flex flex-wrap gap-4">
          {distribution.map((d) => (
            <span key={d.name}>
              {d.value} {d.name.toLowerCase()}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
