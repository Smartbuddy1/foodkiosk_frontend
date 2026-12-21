import type { UpiQr, Signature } from "./checkout";

type Checkout = { open(): void; close(): void };
type CheckoutConstructor = new (options: Record<string, unknown>) => Checkout;
declare global {
  interface Window {
    Razorpay?: CheckoutConstructor;
  }
}
let loading: Promise<CheckoutConstructor> | undefined;

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (loading) return loading;
  loading = new Promise<CheckoutConstructor>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      loading = undefined;
      reject(new Error("Could not load UPI checkout"));
    };
    const timeout = window.setTimeout(fail, 12000);
    script.async = true;
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onerror = fail;
    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.Razorpay) resolve(window.Razorpay);
      else fail();
    };
    document.head.appendChild(script);
  });
  return loading;
}

// Desktop Checkout renders its own scannable UPI QR on the paired kiosk.
// Never turn the order into a web-link QR or send the customer to a phone browser.
export async function openDesktopQr(
  qr: UpiQr,
  signal: AbortSignal,
  onSubmitted: () => void,
  onDismissed: () => void,
) {
  if (
    !window.foodDevice?.upiQr ||
    import.meta.env.MODE === "demo" ||
    !qr.checkoutKeyId ||
    !/^order_[a-zA-Z0-9]+$/.test(qr.id)
  )
    throw new Error("Not a kiosk order");
  const Razorpay = await loadCheckout();
  const timeout = Math.floor((qr.expiresAt - Date.now()) / 1000);
  if (signal.aborted || timeout <= 0) return;
  let submitted = false;
  const checkout = new Razorpay({
    key: qr.checkoutKeyId,
    order_id: qr.id,
    amount: qr.amount,
    currency: "INR",
    name: "Food Kiosk",
    description: "UPI QR",
    theme: { color: "#bd420d" },
    remember_customer: false,
    hidden: { contact: true, email: true },
    timeout,
    retry: { enabled: false },
    config: {
      display: {
        blocks: {
          kiosk: {
            name: "Scan & pay",
            instruments: [{ method: "upi", flows: ["qr"] }],
          },
        },
        sequence: ["block.kiosk"],
        preferences: { show_default_blocks: false },
      },
    },
    modal: {
      backdropclose: false,
      escape: false,
      handleback: false,
      ondismiss: () => {
        if (!signal.aborted && !submitted) onDismissed();
      },
    },
    handler(result: Signature) {
      if (signal.aborted || submitted || result?.razorpay_order_id !== qr.id)
        return;
      submitted = true;
      onSubmitted();
      // A callback can speed up verification. Only the authenticated kiosk
      // status poll may display a receipt, even if this callback is lost.
      void window.foodDevice
        ?.payment("verify", {
          razorpay_order_id: qr.id,
          razorpay_payment_id: result.razorpay_payment_id,
          razorpay_signature: result.razorpay_signature,
        })
        .catch(() => {});
    },
  });
  signal.addEventListener(
    "abort",
    () => {
      try {
        checkout.close();
      } catch {
        // The SDK may already have removed its modal after a callback or dismissal.
      }
    },
    { once: true },
  );
  checkout.open();
}
