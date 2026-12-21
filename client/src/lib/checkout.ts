import type { OrderDto } from "@food/shared";
import type { OrderInput } from "./api";
export type Signature = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
export type UpiQr = {
  id: string;
  amount: number;
  imageUrl?: string;
  checkoutKeyId?: string;
  submitted?: boolean;
  expiresAt: number;
};
export type QrResult =
  | { status: "pending" | "closed" }
  | { status: "paid"; order: OrderDto };
declare global {
  interface Window {
    foodDevice?: {
      upiQr?: boolean;
      idleUpdate?(): Promise<boolean | void>;
      status(): Promise<{ issue: string | null; restaurantId: string; kioskId?:string }>;
      payment(
        action: "quote",
        data: OrderInput,
      ): Promise<{
        subtotal: number;
        tax: number;
        discount: number;
        packagingCharge: number;
        total: number;
      }>;
      payment(action: "create", data: OrderInput & { checkoutQr: true }): Promise<UpiQr>;
      payment(
        action: "qr-status" | "qr-cancel",
        data: { id: string; waitForCapture?: boolean },
      ): Promise<QrResult>;
      payment(action: "verify", data: Signature): Promise<{ order: OrderDto }>;
    };
  }
}

const key = "food-upi-qr";
export function savedQr(): UpiQr | null {
  try {
    const qr = JSON.parse(sessionStorage.getItem(key) || "null");
    if (qr?.id && qr.expiresAt > Date.now() - 60000) return qr;
  } catch {
    /* Ignore unreadable previous sessions. */
  }
  return null;
}
export function markSubmitted(qr: UpiQr) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ...qr, submitted: true }));
  } catch {
    // Storage failure must not prevent server verification of the callback.
  }
}
export function clearQr() {
  sessionStorage.removeItem(key);
}
export async function checkout(input: OrderInput) {
  if (!window.foodDevice) throw new Error("Kiosk connection unavailable");
  if (!window.foodDevice.upiQr)
    throw new Error("Update the kiosk agent to enable UPI QR payments");
  const payment = await window.foodDevice.payment("create", { ...input, checkoutQr: true });
  if ((!payment.imageUrl && !payment.checkoutKeyId) || !payment.expiresAt)
    throw new Error("Please update the payment service");
  sessionStorage.setItem(key, JSON.stringify(payment));
  return payment;
}
// Finish a signed callback from a checkout opened before the QR-only upgrade.
export async function recoverPayment() {
  const saved = sessionStorage.getItem("food-pending-signature");
  if (!saved || !window.foodDevice) return null;
  const response = await window.foodDevice.payment("verify", JSON.parse(saved));
  sessionStorage.removeItem("food-pending-signature");
  return response;
}
