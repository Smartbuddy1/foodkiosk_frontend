import { useId } from "react";
import {
  Clock,
  IndianRupee,
  Monitor,
  PlusCircle,
  ReceiptIndianRupee,
  ClipboardList,
  ShoppingBag,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AnalyticsSummaryDto } from "@food/shared";
import { DashboardActions } from "./DashboardActions";
import { DashboardCharts } from "./DashboardCharts";
import { PortalMetric } from "./PortalMetric";
import type { Device } from "./FleetManagement";

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2,
});

type Props = {
  summary: AnalyticsSummaryDto;
  devices: Device[];
  kioskId: string;
};

export function ClientDashboard({ summary, devices, kioskId }: Props) {
  const gradient = useId().replace(/:/g, "");
  const statuses = devices
    .filter((d) => !kioskId || d.id === kioskId)
    .map((d) => d.status);
  const liveOrders = Object.values(summary.liveByStatus).reduce(
    (sum, n) => sum + n,
    0,
  );
  const maxUnits = Math.max(
    1,
    ...summary.topItems.map((item) => item.quantity),
  );

  return (
    <>
      <section className="metrics-grid" aria-label="Store totals">
        <PortalMetric
          label="Paid Orders"
          value={summary.totalOrders}
          detail="Today"
          color="#2563eb"
          icon={ReceiptIndianRupee}
        />
        <PortalMetric
          label="Revenue"
          value={currency.format(summary.revenue)}
          detail="Today"
          color="#047857"
          icon={IndianRupee}
        />
        <PortalMetric
          label="Avg Order Value"
          value={currency.format(summary.averageOrderValue)}
          detail="Today"
          color="#7c3aed"
          icon={ShoppingBag}
        />
        <PortalMetric
          label="Live Orders"
          value={liveOrders}
          detail="In progress"
          color="#ef7000"
          icon={Clock}
        />
      </section>
      <DashboardActions
        actions={[
          {
            title: "Add Product",
            hint: "Add a photo, price and options",
            icon: PlusCircle,
            onClick: () => {
              location.hash = "products?add=1";
            },
          },
          {
            title: "View Orders",
            hint: "Check orders and payments",
            icon: ClipboardList,
            onClick: () => {
              location.hash = "orders";
            },
          },
          {
            title: "Manage Kiosks",
            hint: "View machines and menus",
            icon: Monitor,
            onClick: () => {
              location.hash = "kiosks";
            },
          },
        ]}
      />
      <DashboardCharts
        asOf={summary.asOf}
        trend={summary.revenueTrend}
        statuses={statuses}
        kioskId={kioskId}
      />
      <div className="overview-charts store-breakdown">
        <section className="overview-panel" aria-labelledby="hourly-orders">
          <h2 id="hourly-orders">Paid Orders by Hour</h2>
          <p>Today · IST</p>
          {summary.totalOrders ? (
            <div className="collection-bars">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.hourlyVolume}
                  accessibilityLayer
                  margin={{ right: 10, top: 8 }}
                >
                  <defs>
                    <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#059669" />
                      <stop offset="100%" stopColor="#34d399" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    strokeDasharray="4 4"
                    stroke="var(--grid-rule)"
                  />
                  <XAxis
                    dataKey="hour"
                    axisLine={false}
                    tickLine={false}
                    minTickGap={18}
                    tickMargin={10}
                    tick={{ fill: "var(--dash-muted)" }}
                  />
                  <YAxis
                    width={38}
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "var(--dash-muted)" }}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--bar-hover)" }}
                    contentStyle={{
                      background: "var(--panel-surface)",
                      color: "var(--dash-text)",
                      borderColor: "var(--grid-rule)",
                      borderRadius: 10,
                    }}
                    itemStyle={{ color: "var(--dash-text)" }}
                  />
                  <Bar
                    dataKey="orders"
                    name="Paid orders"
                    fill={"url(#" + gradient + ")"}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={38}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="chart-empty">No paid orders today.</div>
          )}
        </section>
        <section className="overview-panel" aria-labelledby="top-products">
          <h2 id="top-products">Top Products</h2>
          <p>Units sold in the last 30 days</p>
          {summary.topItems.length ? (
            <ol className="store-best-sellers">
              {summary.topItems.map((item) => (
                <li key={item.name}>
                  <span translate="no">{item.name}</span>
                  <strong>{item.quantity.toLocaleString("en-IN")}</strong>
                  <div aria-hidden="true">
                    <i
                      style={{ width: (item.quantity / maxUnits) * 100 + "%" }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="chart-empty">
              No items sold in the last 30 days.
            </div>
          )}
        </section>
      </div>
    </>
  );
}
