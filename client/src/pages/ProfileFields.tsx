import { useEffect, useState } from "react";
import { ArrowLeft, ImagePlus, X } from "lucide-react";
import { getStoredToken, photoUrl, request } from "../lib/api";
import type { MenuItemDto } from "@food/shared";
import type { Device } from "./FleetManagement";
import "./display.css";

export type Display = {
  name: string;
  logoUrl?: string | null;
  kioskHeading?: string | null;
  kioskDescription?: string | null;
  kioskName?: string;
  branch?: string;
  idleMediaMode?: "none" | "images" | "video";
  idleImageUrls?: string[];
  idleVideoUrl?: string | null;
  idleTimeoutSeconds?: number;
  sessionSeconds?: number;
};
export function readDisplay(f: FormData) {
  if (f.has("uploadPending"))
    throw new Error("Wait for the image to finish uploading.");
  const idleMediaMode = f.get("idleMediaMode");
  const idleImageUrls = f.getAll("slide");
  const idleVideoUrl = String(f.get("video") || "").trim() || null;
  if (idleMediaMode === "images" && !idleImageUrls.length)
    throw new Error("Add a slide or turn the screensaver off.");
  if (idleMediaMode === "video" && !idleVideoUrl)
    throw new Error("Enter a direct HTTPS video URL.");
  return {
    logoUrl: f.get("logoUrl") || null,
    idleMediaMode,
    idleImageUrls,
    idleVideoUrl,
    sessionSeconds: Number(f.get("sessionSeconds")),
    idleTimeoutSeconds: Number(f.get("idleTimeoutSeconds")),
  };
}

async function upload(file: File, max: number) {
  if (
    !/^image\/(png|jpeg|webp|gif)$/.test(file.type) ||
    file.size > 15 * 1024 * 1024
  )
    throw new Error("Choose a PNG, JPEG, GIF or WebP image up to 15 MB.");
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let image = canvas.toDataURL("image/webp", 0.87);
  if (image.length > 820000) image = canvas.toDataURL("image/webp", 0.58);
  if (image.length > 820000)
    throw new Error("This image is too large. Try a smaller image.");
  const result = await request<{ url: string }>("/devices/images", {
    token: getStoredToken()!,
    method: "POST",
    body: JSON.stringify({ image }),
  });
  return result.url;
}
export function DisplayFields({ value }: { value?: Display }) {
  const [logo, setLogo] = useState(value?.logoUrl || "");
  const [slides, setSlides] = useState(value?.idleImageUrls || []);
  const [mode, setMode] = useState(value?.idleMediaMode || "none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function add(files: File[], isLogo = false) {
    if (!files.length) return;
    setError("");
    setBusy(true);
    try {
      if (isLogo) setLogo(await upload(files[0], 512));
      else {
        if (files.length + slides.length > 10)
          throw new Error("Choose up to ten slides.");
        for (const file of files) {
          const url = await upload(file, 1600);
          setSlides((old) => [...old, url]);
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const choose = (isLogo = false) => (
    <label className="image-upload">
      <ImagePlus size={19} />
      {isLogo ? (logo ? "Replace logo" : "Upload shop logo") : "Add slides"}
      <input
        aria-label={isLogo ? "Shop logo" : "Slideshow images"}
        type="file"
        disabled={busy}
        multiple={!isLogo}
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(e) => {
          void add(Array.from(e.target.files || []), isLogo);
          e.target.value = "";
        }}
      />
    </label>
  );
  return (
    <>
      <div className="wide profile-logo">
        {logo && <img alt="Shop logo preview" src={photoUrl(logo)} />}
        {choose(true)}
        <input type="hidden" name="logoUrl" value={logo} />
        {logo && (
          <button
            className="icon-btn"
            type="button"
            aria-label="Remove logo"
            onClick={() => setLogo("")}
          >
            <X size={18} />
          </button>
        )}
        {busy && (
          <>
            <input name="uploadPending" type="hidden" />
            <span>Uploading…</span>
          </>
        )}
      </div>
      <div className="wide profile-section">
        <b>Customer inactivity</b>
        <small>
          Applies to every kiosk in this shop. Payment and printing keep their
          own timers.
        </small>
      </div>
      <label>
        Clear idle order (seconds)
        <input
          name="sessionSeconds"
          type="number"
          min={30}
          max={600}
          required
          defaultValue={value?.sessionSeconds ?? 60}
        />
      </label>
      <label>
        Start screensaver after (seconds)
        <input
          name="idleTimeoutSeconds"
          type="number"
          min={15}
          max={600}
          required
          defaultValue={value?.idleTimeoutSeconds ?? 60}
        />
      </label>
      <label className="wide">
        Welcome screensaver
        <select
          name="idleMediaMode"
          value={mode}
          onChange={(e) => setMode(e.target.value as typeof mode)}
        >
          <option value="none">Off</option>
          <option value="images">Image slideshow</option>
          <option value="video">Looping video</option>
        </select>
      </label>
      <div className="wide" hidden={mode !== "images"}>
        <div className="profile-slides">
          {slides.map((url, i) => (
            <div key={url}>
              <input type="hidden" name="slide" value={url} />
              <img src={photoUrl(url)} alt={"Slide " + (i + 1)} />
              <button
                type="button"
                aria-label={"Remove slide " + (i + 1)}
                onClick={() => setSlides(slides.filter((_, n) => i !== n))}
              >
                <X size={18} />
              </button>
              {i > 0 && (
                <button
                  type="button"
                  aria-label="Move slide earlier"
                  onClick={() => {
                    const a = [...slides];
                    [a[i], a[i - 1]] = [a[i - 1], a[i]];
                    setSlides(a);
                  }}
                >
                  <ArrowLeft size={18} />
                </button>
              )}
            </div>
          ))}
        </div>
        {slides.length < 10 && choose()}{" "}
        <small>Up to 10 images. Each plays for 6 seconds.</small>
      </div>
      <div className="wide" hidden={mode !== "video"}>
        <label>
          Direct HTTPS video URL
          <input
            name="video"
            type="url"
            pattern="https://.*"
            placeholder="https://…/specials.mp4"
            defaultValue={value?.idleVideoUrl || ""}
          />
        </label>
        <small>Use a hosted MP4 or WebM file. Video plays muted.</small>
      </div>
      {error && (
        <p className="wide" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function selection(f: FormData) {
  if (!f.has("productScope"))
    throw new Error("Wait for the shop menu or retry loading it.");
  return {
    allProducts: f.get("productScope") === "all",
    productIds: f.getAll("chosenId").map(Number),
  };
}

export function ProductPicker({
  owner,
  device,
}: {
  owner: string;
  device?: Device;
}) {
  const [items, setItems] = useState<MenuItemDto[]>();
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(device?.allProducts ?? true);
  const [ids, setIds] = useState(new Set(device?.productIds));
  useEffect(() => {
    if (!owner) return;
    let live = true;
    request<{ items: MenuItemDto[] }>("/admin/menu/items", {
      token: getStoredToken()!,
      headers: { "x-client-id": owner },
    })
      .then((data) => {
        if (live) setItems(data.items);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [owner]);
  if (!owner) return null;
  if (!items)
    return (
      <p className="wide" role="status">
        {error || "Loading shop menu…"}
      </p>
    );
  const selected = items.filter((p) => ids.has(p.id));
  const visible = items.filter((p) =>
    (p.name + " " + (p.category?.name || ""))
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="wide profile-section">
      <label>
        Products on this kiosk
        <select
          name="productScope"
          value={all ? "all" : "selected"}
          onChange={(e) => setAll(e.target.value === "all")}
        >
          <option value="all">All shop products, including new ones</option>
          <option value="selected">Only selected products</option>
        </select>
      </label>
      {all ? (
        <small>
          {items.length} products in the shop catalog. Prices and stock sync
          from Products.
        </small>
      ) : (
        <>
          <div className="profile-count">
            <b>
              {selected.length} of {items.length} selected
            </b>
            <button
              type="button"
              onClick={() => setIds(new Set(items.map((p) => p.id)))}
            >
              Select all
            </button>
            <button type="button" onClick={() => setIds(new Set())}>
              Clear
            </button>
          </div>
          <input
            type="search"
            placeholder="Find a product or category"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {selected.map((p) => (
            <input key={p.id} type="hidden" name="chosenId" value={p.id} />
          ))}
          <div className="profile-products">
            {visible.map((p) => (
              <label key={p.id}>
                <input
                  type="checkbox"
                  checked={ids.has(p.id)}
                  onChange={() => {
                    const next = new Set(ids);
                    if (next.has(p.id)) next.delete(p.id);
                    else next.add(p.id);
                    setIds(next);
                  }}
                />
                <span>
                  {p.name}
                  <small>
                    {p.category?.name}
                    {!p.isAvailable ? " · Sold out" : ""}
                  </small>
                </span>
                <b>₹{p.price}</b>
              </label>
            ))}
          </div>
          {!selected.length && (
            <small>No products will appear on this kiosk.</small>
          )}
        </>
      )}
    </div>
  );
}
