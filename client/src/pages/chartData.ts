export const statusColors = new Map([
  ["Online", "#059669"],
  ["Printer issue", "#d97706"],
  ["Offline", "#dc3545"],
  ["No check-in", "#64748b"],
  ["Disabled", "#a5b4ce"],
]);

export function machineStatus(status: string) {
  return statusColors.has(status) ? status : "Unknown";
}

export function statusSegments(statuses: string[]) {
  const counts = new Map<string, number>();
  for (const status of statuses) {
    const label = machineStatus(status);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  let offset = 0;
  return [...statusColors.keys(), "Unknown"]
    .filter((label) => counts.has(label))
    .map((label) => {
      const value = counts.get(label)!;
      const start = offset;
      offset += value;
      const color = statusColors.get(label) ?? "#7147c6";
      return {
        label,
        color,
        value,
        portion: value / statuses.length,
        stop: `${color} ${(100 * start) / statuses.length}% ${(100 * offset) / statuses.length}%`,
      };
    });
}

export function indiaDay(ago = 0) {
  return new Date(Date.now() + 19800000 - ago * 86400000)
    .toISOString()
    .slice(0, 10);
}

export function week(
  trend: { date: string; revenue: number }[],
  asOf = indiaDay(),
) {
  const values = new Map(trend.map((d) => [d.date, d.revenue]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.parse(asOf) - (6 - i) * 86400000)
      .toISOString()
      .slice(0, 10);
    return { date, revenue: values.get(date) ?? 0 };
  });
}

export function axisMoney(value: number) {
  return (
    "₹" +
    Number(value).toLocaleString("en-IN", {
      notation: "compact",
      maximumFractionDigits: 2,
    })
  );
}

type Point = { name: string; value: number };
export function series(
  data: Point[],
  from: string,
  to: string,
  interval: "month" | "day" | undefined,
  asOf = indiaDay(),
) {
  const start = Date.parse(from),
    end = Date.parse(to);
  const monthly = interval
    ? interval === "month"
    : end - start >= 62 * 86400000;
  const showYear = monthly && end - start >= 365 * 86400000;
  const values = new Map(data.map((p) => [p.name, p.value]));
  const points = new Map<string, Point>();
  const lastDay = Math.min(end, Date.parse(asOf));
  for (let t = start; t <= lastDay; t += 86400000) {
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
