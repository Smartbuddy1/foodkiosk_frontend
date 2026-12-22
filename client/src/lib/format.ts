import { formatRupees } from "@food/shared";
import type { MenuItemDto, OrderStatus, OrderType } from "@food/shared";

export { formatRupees };

export function elapsedMinutes(createdAt: string) {
  return Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000));
}

export function urgencyClass(createdAt: string) {
  const minutes = elapsedMinutes(createdAt);
  if (minutes > 10) return "border-red-500 bg-red-50";
  if (minutes >= 5) return "border-amber-500 bg-amber-50";
  return "border-green-500 bg-green-50";
}

export function statusTone(status: OrderStatus) {
  if (status === "ready") return "bg-green-700 text-white";
  if (status === "preparing") return "bg-amber-500 text-ink";
  if (status === "cancelled") return "bg-red-700 text-white";
  if (status === "collected") return "bg-slate-700 text-white";
  return "bg-bun text-ink";
}

export function estimateTotals(
  lines: Array<{ item: MenuItemDto; quantity: number; unitPrice: number }>,
  _orderType: OrderType
) {
  const subtotal = lines.reduce(
    (sum, line) => sum + Math.round(line.unitPrice * 100) * line.quantity, 0
  ) / 100;
  return {
    subtotal,
    tax: 0,
    packagingCharge: 0,
    discount: 0,
    total: Math.max(subtotal, 0)
  };
}
