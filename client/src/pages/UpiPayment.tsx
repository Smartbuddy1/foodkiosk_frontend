import { useEffect, useRef, useState } from "react";
import { ArrowLeft, LoaderCircle, ScanLine, ShieldCheck } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import type { OrderDto } from "@food/shared";
import { markSubmitted, type UpiQr } from "../lib/checkout";
import { openDesktopQr } from "../lib/desktopQr";
import { formatRupees } from "../lib/format";
import "./upi.css";

type Props = {
  t: (text: string) => string;
  qr: UpiQr | null;
  preview: boolean;
  onPaid: (order: OrderDto) => void;
  onClose: (expired: boolean) => void;
  onDemo: () => void;
};

export default function UpiPayment(props: Props) {
  const { qr, preview, t } = props;
  const callbacks = useRef(props);
  callbacks.current = props;
  const [now, setNow] = useState(Date.now);
  const [closing, setClosing] = useState(false);
  const [submitted, setSubmitted] = useState(!!qr?.submitted);
  const [warning, setWarning] = useState("");
  const [imageError, setImageError] = useState(false);
  const [retry, setRetry] = useState(0);
  const seconds = qr ? Math.max(0, Math.ceil((qr.expiresAt - now) / 1000)) : 0;
  useEffect(() => {
    if (!qr) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [qr]);
  useEffect(() => {
    if (!qr) return;
    if (preview) {
      const timer = setTimeout(
        () => callbacks.current.onClose(true),
        Math.max(0, qr.expiresAt - Date.now()),
      );
      return () => clearTimeout(timer);
    }
    let live = true;
    let timer: number;
    const poll = async () => {
      if (!live) return;
      const started = Date.now();
      let delay = 3500;
      try {
        const result = await window.foodDevice!.payment(
          closing ? "qr-cancel" : "qr-status",
          closing ? { id: qr.id } : { id: qr.id, waitForCapture: true },
        );
        if (!live) return;
        if (result.status === "paid") {
          callbacks.current.onPaid(result.order);
          return;
        }
        if (result.status === "closed") {
          callbacks.current.onClose(!closing);
          return;
        }
        setWarning("");
        // The API returns early on a verified webhook. Pace older APIs and errors.
        if (!closing) delay = Math.max(150, 3500 - (Date.now() - started));
      } catch {
        if (!live) return;
        setWarning(
          "Checking with Razorpay again. If you paid, please don’t pay twice.",
        );
      }
      if (live) timer = window.setTimeout(poll, delay);
    };
    timer = window.setTimeout(poll, closing ? 0 : 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [qr, preview, closing]);

  const waiting = closing || !seconds || submitted;
  useEffect(() => {
    if (preview || !qr?.checkoutKeyId || waiting) return;
    const controller = new AbortController();
    void openDesktopQr(qr, controller.signal, () => {
      setSubmitted(true);
      markSubmitted(qr);
    }, () => setClosing(true)).catch(() => {
      if (!controller.signal.aborted) setImageError(true);
    });
    return () => controller.abort();
  }, [qr, preview, waiting, retry]);
  if (!qr)
    return (
      <section className="upi-screen">
        <div className="upi-card" role="status">
          <LoaderCircle className="animate-spin mx-auto text-ember" size={40} />
          <h1>{t("Generating UPI QR…")}</h1>
        </div>
      </section>
    );
  return (
    <section className="upi-screen">
      <div className="upi-card">
        <div className="upi-heading">
          <ScanLine size={26} />
          {t("UPI Payment")}
        </div>
        <h1>{preview ? t("Demo payment") : t(waiting ? "Checking payment" : "Scan & pay")}</h1>
        <strong className="upi-amount">{formatRupees(qr.amount / 100)}</strong>
        {waiting ? (
          <div className="upi-frame" role="status">
            <LoaderCircle size={46} className="animate-spin text-ember" />
          </div>
        ) : (
          <div className="upi-frame">
            {preview ? (
              <QRCodeSVG
                value={
                  "Food Kiosk demo only | No payment | " +
                  qr.id +
                  " | INR " +
                  (qr.amount / 100).toFixed(2)
                }
                size={360}
                level="M"
                marginSize={4}
                title={t("Demo QR, no payment")}
              />
            ) : imageError ? (
              <button
                className="upi-back"
                onClick={() => {
                  setImageError(false);
                  setRetry((n) => n + 1);
                }}
              >
                {t("Reload QR image")}
              </button>
            ) : qr.checkoutKeyId ? (
              <div role="status">
                <LoaderCircle className="animate-spin mx-auto text-ember" size={40} />
                <p>{t("Generating UPI QR…")}</p>
              </div>
            ) : (
              <img
                key={retry}
                src={qr.imageUrl}
                alt={t("Scan this QR code with your UPI app")}
                onError={() => setImageError(true)}
                referrerPolicy="no-referrer"
              />
            )}
          </div>
        )}
        {!waiting && (
          <div className="upi-timer">
            {t("QR expires in")}{" "}
            <b>
              {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
            </b>
          </div>
        )}
        {preview ? (
          <>
            <p>{t("Demo QR · No money will be charged")}</p>
            <button className="upi-demo" onClick={props.onDemo}>
              {t("Simulate test payment")}
            </button>
          </>
        ) : (
          <>
            <p>
              {t(
                waiting
                  ? "Please wait while we confirm your payment."
                  : "Open any UPI app and scan this QR. Your token will appear automatically.",
              )}
            </p>
            <span className="upi-provider">
              <ShieldCheck size={19} />
              {t("Powered by Razorpay")}
            </span>
          </>
        )}
        {warning && <p role="alert">{t(warning)}</p>}
        {!waiting && (
          <button
            className="upi-back"
            onClick={() => (preview ? props.onClose(false) : setClosing(true))}
          >
            <ArrowLeft size={19} />
            {t("Cancel payment")}
          </button>
        )}
      </div>
    </section>
  );
}
