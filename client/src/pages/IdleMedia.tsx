import { useEffect, useState } from "react";
import { photoUrl } from "../lib/api";
import type { Display } from "./ProfileFields";

export function IdleMedia({
  brand,
  start,
  close,
}: {
  brand: Display;
  start: () => void;
  close: () => void;
}) {
  const [index, select] = useState(0);
  const images = brand.idleImageUrls || [];
  const video = brand.idleMediaMode === "video" && brand.idleVideoUrl;
  useEffect(() => {
    if (video || images.length < 2) return;
    const timer = window.setInterval(
      () => select((i) => (i + 1) % images.length),
      6000,
    );
    return () => window.clearInterval(timer);
  }, [images.length, video]);
  return (
    <button
      type="button"
      className="kiosk-saver fixed inset-0 z-40 h-dvh w-full bg-ink"
      onClick={start}
      aria-label="Tap to Order"
    >
      {video ? (
        <video
          className="h-full w-full object-contain"
          key={video}
          autoPlay
          muted
          playsInline
          loop
          src={video}
          onError={close}
        />
      ) : (
        <img
          className="h-full w-full object-contain"
          src={photoUrl(images[index % images.length] || "")}
          alt=""
          onError={close}
        />
      )}
    </button>
  );
}
