import { marathiMenu } from "../data/marathiMenu";
import { photoUrl } from "../lib/api";
import { appPath } from "../lib/appPath";
import { fallbackCategories, fallbackItems } from "../data/fallbackMenu";
import MenuSearch from "./MenuSearch";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronUp, ShoppingBag, Headset, Home, Minus, Plus, ShoppingCart, Trash2, Utensils } from "lucide-react";
import { getTranslation } from "../utils/translations";
import type { MenuItemDto, OrderDto, OrderType } from "@food/shared";
import { api, type OrderInput } from "../lib/api";
import { estimateTotals, formatRupees } from "../lib/format";
import UpiPayment from "./UpiPayment";
import TokenPickup from "./TokenPickup";
import {checkout,recoverPayment,savedQr,clearQr,type UpiQr} from "../lib/checkout";
import type { CategoryDto } from "@food/shared";
import { IdleMedia } from "./IdleMedia";
import type { Display } from "./ProfileFields";
import { useIdleReset } from "../hooks/useIdleReset";
import { summarizeCart } from "../lib/summarizeCart";
import { getKioskMode } from "../lib/kioskMode";

const { hostedDemo, preview, previewClient, previewMenu } = getKioskMode({
  demoBuild: import.meta.env.MODE === "demo",
  hasDevice: Boolean(window.foodDevice),
  userAgent: navigator.userAgent,
  previewPath: location.pathname === appPath("preview"),
  menuId: new URLSearchParams(location.search).get("previewMenu"),
  devClient: import.meta.env.DEV ? import.meta.env.VITE_PREVIEW_CLIENT_ID : undefined,
});

const previewId = previewMenu ? new URLSearchParams(location.search).get("kiosk") || "" : "";
const initialScreen = previewMenu && !previewId ? "menu" : "welcome";
const RECEIPT_SECONDS = 15;
const languages = {
  English: { code: "en", label: "English" },
  Hindi: { code: "hi", label: "हिन्दी" },
  Marathi: { code: "mr", label: "मराठी" }
};
type Language = keyof typeof languages;
type Translate = (text: string) => string;
const original = (text: string) => text;

type Receipt = Pick<OrderDto, "total" | "tokenNumber"> & {
  items: Array<Pick<OrderDto["items"][number], "id" | "name" | "quantity" | "unitPrice">>;
};

type Step = "welcome" | "language" | "orderType" | "menu" | "review" | "payment" | "receipt";
type SpiceLevel = "mild" | "medium" | "hot";

type CartLine = {
  lineId: string;
  item: MenuItemDto;
  quantity: number;
  variantId?: number;
  variantLabel?: string;
  variantDelta: number;
  addons: Array<{ id: number; label: string; price: number }>;
  removeIngredients: string[];
  spiceLevel: SpiceLevel;
  specialInstructions?: string;
};

const removeOptions = ["lettuce", "onion", "pickle"];

type CartAddition = { line: CartLine; from: DOMRect };

function CartFlight({ line, from }: CartAddition) {
  const photo = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const element = photo.current;
    if (!element?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // The first addition also mounts the cart. Measure its destination after layout.
    const to = element.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const lift = Math.min(window.innerHeight * .22, window.innerWidth * .38, 420);
    const frames = Array.from({ length: 31 }, (_, index) => {
      const t = index / 30;
      const x = dx * (1 - t);
      const y = dy * (1 - t) - 4 * lift * t * (1 - t);
      const scale = .75 - .45 * t + .5 * Math.sin(Math.PI * t);
      return {
        transform: `translate(${x}px, ${y}px) scale(${scale})`,
        opacity: Math.min(1, 10 * t, 8 * (1 - t))
      };
    });
    const flight = element.animate(frames, { duration: 780, easing: "cubic-bezier(.32,.08,.52,1)" });
    return () => flight.cancel();
  }, [from]);

  return (
    <span ref={photo} className="cart-flight" aria-hidden="true">
      <Utensils />
      <img src={line.item.imageUrl} alt="" onError={event => { event.currentTarget.style.visibility = "hidden"; }} />
      <strong>+{line.quantity}</strong>
    </span>
  );
}

function makeId() {
  return "line-" + Math.random().toString(16).slice(2) + Date.now();
}

function getLineUnitPrice(line: CartLine) {
  return line.item.price + line.variantDelta + line.addons.reduce((sum, addon) => sum + addon.price, 0);
}

function toOrderInput(
  cart: CartLine[],
  orderType: OrderType,
  paymentMethod: "upi"
): OrderInput {
  return {
    orderType,
    paymentMethod,
    items: cart.map((line) => ({
      menuItemId: line.item.id,
      quantity: line.quantity,
      variantId: line.variantId,
      addonIds: line.addons.map((addon) => addon.id),
      removeIngredients: line.removeIngredients,
      spiceLevel: line.spiceLevel,
      specialInstructions: line.specialInstructions
    }))
  };
}

function ProductPhoto({src, className}: {src: string; className: string}) {
  const [failed, setFailed] = useState<string>();
  if (!src || failed === src) {
    return <span aria-hidden="true" className={className + " grid place-items-center bg-amber-50 text-amber-700"}>
      <Utensils size={36}/>
    </span>;
  }
  return <img src={src} className={className + " object-contain"} alt="" onError={() => setFailed(src)} />;
}

function MenuCart({
  cart, orderType, total, addition, t, onEdit, onReview,
}: {
  cart: CartLine[];
  orderType: OrderType;
  total: number;
  addition: CartAddition | null;
  t: Translate;
  onEdit: () => void;
  onReview: () => void;
}) {
  const { count, products } = useMemo(() => summarizeCart(cart), [cart]);
  const service = t(orderType === "dine_in" ? "Dine In" : "Takeaway");
  const more = (quantity: number) => quantity > 0 && (
    <span className="cart-more">{t("+{count} more").replace("{count}", String(quantity))}</span>
  );
  const remaining = count - products[0].quantity;

  return (
    <aside aria-label={t("Cart")} className="menu-cart" data-added={!!addition}>
      <div className="menu-cart-inner">
        <button type="button" className="menu-cart-summary" aria-haspopup="dialog" onClick={onEdit}>
          <span className="menu-cart-icon">
            <ShoppingBag aria-hidden="true" />
            <span className="cart-count"><span className="sr-only">{t("Items in cart")} </span>{count}</span>
            {addition && <CartFlight key={addition.line.lineId} {...addition} />}
          </span>
          <span className="menu-cart-copy">
            <strong>{t("Your order")} <ChevronUp aria-hidden="true" /></strong>
            <span className="cart-service" aria-live="polite">
              {addition ? <><Check aria-hidden="true" />{t("Added to cart")}</> : service}
            </span>
          </span>
          <span className="cart-products">
            {products.slice(0, 2).map(({ item, quantity }) => (
              <span key={item.id} className="cart-product">
                <ProductPhoto className="cart-thumbnail" src={item.imageUrl} />
                <span className="cart-product-text" translate="no">
                  <b>{quantity} × </b>{item.name}
                </span>
              </span>
            ))}
            <span className="cart-more-small">{more(remaining)}</span>
            <span className="cart-more-wide">{more(remaining - (products[1]?.quantity ?? 0))}</span>
          </span>
        </button>
        <div className="menu-cart-total" aria-live="polite" aria-atomic="true">
          <span>{t("Total")}</span>
          <strong>{formatRupees(total)}</strong>
        </div>
        <button type="button" className="menu-checkout" onClick={onReview}>
          {t("Review order")} <span><ArrowRight aria-hidden="true" /></span>
        </button>
      </div>
    </aside>
  );
}

function VegBadge({ isVeg, t }: { isVeg: boolean; t: Translate }) {
  return (
    <span className={`diet-badge shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold text-white ${isVeg ? "bg-leaf" : "bg-ember"}`}>
      {t(isVeg ? "VEG" : "NON-VEG")}
    </span>
  );
}

function TotalsTable({
  totals,
  t
}: {
  totals: { total: number };
  t: (text: string) => string;
}) {
  return (
    <div className="review-totals space-y-2 text-lg">
      <div className="flex justify-between text-2xl">
        <span>{t("Total")}</span>
        <strong>{formatRupees(totals.total)}</strong>
      </div>
    </div>
  );
}

function ItemDetailModal({
  t, menuText,
  item,
  onClose,
  onAdd
}: {
  t: Translate; menuText: Translate;
  item: MenuItemDto;
  onClose: () => void;
  onAdd: (line: CartLine, from: DOMRect) => void;
}) {
  const defaultVariant = item.variants.find(v=>v.priceDelta===0) || item.variants[0];
  const [variantId, setVariantId] = useState(defaultVariant?.id);
  const [addonIds, setAddonIds] = useState<number[]>(item.addons.filter((addon) => addon.isDefault).map((a) => a.id));
  const [removeIngredients, setRemoveIngredients] = useState<string[]>([]);
  const [spiceLevel, setSpiceLevel] = useState<SpiceLevel>("medium");
  const [quantity, setQuantity] = useState(1);
  const [specialInstructions, setSpecialInstructions] = useState("");

  const variant = item.variants.find((candidate) => candidate.id === variantId);
  const simpleDemoItem = hostedDemo && [4,6].includes(item.categoryId);
  const addons = item.addons.filter((addon) => addonIds.includes(addon.id));
  const unitPrice = item.price + (variant?.priceDelta ?? 0) + addons.reduce((sum, addon) => sum + addon.price, 0);

  return (
    <div className="kiosk-detail fixed inset-0 z-40 flex items-end bg-black/40 p-3 sm:items-center sm:justify-center">
      <div role="dialog" aria-modal="true" aria-label={item.name} className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-lg bg-white shadow-kiosk">
        <div className="detail-content grid min-h-0 gap-x-4 overflow-y-auto overscroll-contain p-4">
          <ProductPhoto className="detail-photo rounded-md" src={item.imageUrl} />
          <div className="min-w-0 self-center">
            <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
              <h2 translate="no" className="text-3xl font-bold">{item.name}</h2>
              <VegBadge t={t} isVeg={item.isVeg} />
            </div>
            {item.description?.trim() && <p className="text-lg text-steel">{menuText(item.description)}</p>}
            <p className="mt-2 text-sm font-bold text-steel">
              {t("Allergens")}: {item.allergens?.length ? item.allergens.map(menuText).join(", ") : t("Not specified")}
            </p>
          </div>
          <div className="detail-options min-w-0">
            {item.variants.length > 0 && <section className="mt-5">
              <h3 className="mb-2 text-xl font-bold">{t("Size")}</h3>
              <div className="detail-sizes grid grid-cols-2 gap-2 sm:grid-cols-3">
                {item.variants.map((candidate) => (
                  <button
                    key={candidate.id}
                    className={`rounded-md border px-3 py-3 text-left font-bold ${
                      variantId === candidate.id ? "border-ember bg-red-50" : "border-amber-200 bg-white"
                    }`}
                    onClick={() => setVariantId(candidate.id)}
                  >
                    <span translate="no">{candidate.label}</span>
                    <span className="block text-sm text-steel">{formatRupees(item.price + candidate.priceDelta)}</span>
                  </button>
                ))}
              </div>
            </section>}

            {item.addons.length > 0 && <section className="mt-5">
              <h3 className="mb-2 text-xl font-bold">{t("Add-ons")}</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {
                  item.addons.map((addon) => (
                    <button
                      key={addon.id}
                      className={`rounded-md border px-3 py-3 text-left font-bold ${
                        addonIds.includes(addon.id) ? "border-leaf bg-green-50" : "border-amber-200 bg-white"
                      }`}
                      onClick={() =>
                        setAddonIds((current) =>
                          current.includes(addon.id)
                            ? current.filter((id) => id !== addon.id)
                            : [...current, addon.id]
                        )
                      }
                    >
                      <span translate="no">{addon.label}</span>
                      <span className="block text-sm text-steel">+{formatRupees(addon.price)}</span>
                    </button>
                  ))}
              </div>
            </section>}

            {!simpleDemoItem && <>
            <section className="mt-5">
              <h3 className="mb-2 text-xl font-bold">{t("Remove")}</h3>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-2">
                {removeOptions.map((option) => (
                  <button
                    key={option}
                    className={`rounded-md border px-3 py-3 font-bold capitalize ${
                      removeIngredients.includes(option) ? "border-ember bg-red-50" : "border-amber-200 bg-white"
                    }`}
                    onClick={() =>
                      setRemoveIngredients((current) =>
                        current.includes(option)
                          ? current.filter((ingredient) => ingredient !== option)
                          : [...current, option]
                      )
                    }
                  >
                    {t(option)}
                  </button>
                ))}
              </div>
            </section>

            <section className="mt-5">
              <h3 className="mb-2 text-xl font-bold">{t("Spice")}</h3>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-2">
                {(["mild", "medium", "hot"] as SpiceLevel[]).map((level) => (
                  <button
                    key={level}
                    className={`rounded-md border px-3 py-3 font-bold capitalize ${
                      spiceLevel === level ? "border-ember bg-red-50" : "border-amber-200 bg-white"
                    }`}
                    onClick={() => setSpiceLevel(level)}
                  >
                    {t(level)}
                  </button>
                ))}
              </div>
            </section>
            </>}

            <textarea
              className="mt-5 min-h-24 w-full rounded-md border border-amber-200 p-3 outline-none focus:border-ember"
              placeholder={t("Special instructions")}
              value={specialInstructions}
              onChange={(event) => setSpecialInstructions(event.target.value)}
              maxLength={160}
            />
          </div>
        </div>

        <div className="detail-actions flex shrink-0 flex-col gap-3 border-t border-amber-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="kiosk-quantity flex items-center gap-2">
            <button aria-label={t("Decrease quantity")} className="rounded-md border border-amber-200 px-4" onClick={() => setQuantity(Math.max(1, quantity - 1))}>
              <Minus size={22} />
            </button>
            <span className="w-12 text-center text-2xl font-bold">{quantity}</span>
            <button aria-label={t("Increase quantity")} className="rounded-md border border-amber-200 px-4" onClick={() => setQuantity(quantity + 1)}>
              <Plus size={22} />
            </button>
          </div>
          <div className="detail-buttons flex gap-2">
            <button className="rounded-md border border-amber-200 px-5 font-bold" onClick={onClose}>
              {t("Close")}
            </button>
            <button
              className="kiosk-action rounded-md bg-ember px-5 font-bold text-white"
              onClick={event => {
                onAdd({
                  lineId: makeId(),
                  item,
                  quantity,
                  variantId,
                  variantLabel: variant?.label,
                  variantDelta: variant?.priceDelta ?? 0,
                  addons,
                  removeIngredients,
                  spiceLevel,
                  specialInstructions: specialInstructions.trim() || undefined
                }, event.currentTarget.getBoundingClientRect());
                onClose();
              }}
            >
              {t("Add")} {formatRupees(unitPrice * quantity)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CartDrawer({
  open,
  total,
  cart,
  onClose,
  onQuantity,
  onRemove,
  onInstructions,
  onReview,
  t
}: {
  open: boolean;
  total: number;
  cart: CartLine[];
  onClose: () => void;
  onQuantity: (lineId: string, quantity: number) => void;
  onRemove: (lineId: string) => void;
  onInstructions: (lineId: string, value: string) => void;
  onReview: () => void;
  t: (text: string) => string;
}) {
  if (!open) return null;
  return (
    <div className="kiosk-cart fixed inset-0 z-40 flex justify-end bg-black/40">
      <aside role="dialog" aria-modal="true" aria-label={t("Cart")} className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-white p-4 shadow-kiosk">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-3xl font-bold">{t("Cart")}</h2>
          <button className="rounded-md border border-amber-200 px-5 font-bold" onClick={onClose}>
            {t("Close")}
          </button>
        </div>

        <div className="cart-items min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain">
          {cart.map((line) => (
            <article key={line.lineId} className="rounded-lg border border-amber-200 p-3">
              <div className="flex gap-3">
                <ProductPhoto className="cart-photo h-24 w-24 shrink-0 rounded-md" src={line.item.imageUrl} />
                <div className="min-w-0 flex-1">
                  <h3 translate="no" className="text-xl font-bold">{line.item.name}</h3>
                  <p translate="no" className="text-sm text-steel">
                    {line.variantLabel || "Regular"} {line.addons.length ? `+ ${line.addons.map((a) => a.label).join(", ")}` : ""}
                  </p>
                  <p className="font-bold">{formatRupees(getLineUnitPrice(line) * line.quantity)}</p>
                </div>
                <button aria-label={t("Remove")} className="cart-remove rounded-md border border-red-200 px-3 text-red-700" onClick={() => onRemove(line.lineId)}>
              <Trash2 size={20} />
                </button>
              </div>

              <div className="kiosk-quantity mt-3 flex items-center gap-2">
                <button aria-label={t("Decrease quantity")} className="rounded-md border border-amber-200 px-4" onClick={() => onQuantity(line.lineId, Math.max(1, line.quantity - 1))}>
              <Minus size={20} />
                </button>
                <span className="w-10 text-center text-xl font-bold">{line.quantity}</span>
                <button aria-label={t("Increase quantity")} className="rounded-md border border-amber-200 px-4" onClick={() => onQuantity(line.lineId, line.quantity + 1)}>
              <Plus size={20} />
                </button>
              </div>

              <textarea
                className="mt-3 min-h-20 w-full rounded-md border border-amber-200 p-3 outline-none focus:border-ember"
                placeholder={t("Special instructions")}
                value={line.specialInstructions ?? ""}
                onChange={(event) => onInstructions(line.lineId, event.target.value)}
                maxLength={160}
              />
            </article>
          ))}
        </div>

        <div className="cart-total hidden justify-between pt-4 text-2xl font-bold">
          <span>{t("Total")}</span>
          <strong>{formatRupees(total)}</strong>
        </div>
        <button
          className="kiosk-action mt-3 flex w-full shrink-0 items-center justify-center gap-2 rounded-md bg-ink px-5 py-3 text-xl font-bold text-white disabled:opacity-50"
          disabled={!cart.length}
          onClick={onReview}
        >
          <Check size={24} />
          {t("Checkout")}
        </button>
      </aside>
    </div>
  );
}

export default function Kiosk() {
  // Never present a successful simulated order on an installed kiosk.
  if (!preview && import.meta.env.MODE === "demo") {
    return (
      <main role="alert" className="grid min-h-dvh place-content-center gap-4 bg-cream p-8 text-center text-ink">
        <h1 className="text-4xl font-bold">Ordering unavailable</h1>
        <p className="text-xl">This kiosk needs the production website. Please contact staff.</p>
      </main>
    );
  }
  return <KioskFlow />;
}

function KioskFlow() {
  const [qr,setQr]=useState<UpiQr|null>(()=>preview?null:savedQr());
  const [step, setStep] = useState<Step>(qr?"payment":initialScreen);
  const [language, setLanguage] = useState<Language>(() => {
    const saved = sessionStorage.getItem("food-order-language");
    return (qr || (!preview && sessionStorage.getItem("food-pending-signature"))) && (saved === "Marathi" || saved === "Hindi") ? saved : "English";
  });
  const menuText = hostedDemo && language === "Marathi" ? marathiMenu : original;
  const t = (text: string) => getTranslation(language, text);
  const [orderType, setOrderType] = useState<OrderType>("dine_in");
  const [categories, setCategories] = useState<CategoryDto[]>(hostedDemo ? fallbackCategories : []);
  const [items, setItems] = useState<MenuItemDto[]>(hostedDemo ? fallbackItems : []);
  const [activeCategory, setActiveCategory] = useState<number | "all">("all");
  const [search, setSearch] = useState("");
  const [addition, setAddition] = useState<CartAddition | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedItem, setSelectedItem] = useState<MenuItemDto | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const paymentMethod = "upi";
  const [paymentError, setPaymentError] = useState("");
  const [qrError,setQrError]=useState("");
  const [processing, setProcessing] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<Receipt | null>(null);
  const tokenLabel = createdOrder ? "#" + String(createdOrder.tokenNumber).padStart(3, "0") : "";
  const [receiptCountdown, setReceiptCountdown] = useState(RECEIPT_SECONDS);
  const [toast, setToast] = useState("");

  const [brand,setBrand]=useState<Display>();
  const [saver,showSaver]=useState(false);
  const [failedLogo,setFailedLogo]=useState("");
  const beginSaver=useCallback(()=>showSaver(true),[]);
  const [device,setDevice]=useState<{issue:string|null;restaurantId:string;kioskId?:string}>({issue:preview ? null : "Checking kiosk",restaurantId:previewClient,kioskId:previewId});
  const [menuReady,setMenuReady]=useState(hostedDemo);
  const loadedMenu = useRef(hostedDemo);
  const [recovering,setRecovering]=useState(!preview && !!sessionStorage.getItem("food-pending-signature"));
  useEffect(()=>{
    if(!recovering) return;
    let live=true;
    let timer:number|undefined;
    async function retry(){
      try {
        const result=await recoverPayment();
        if(!live) return;
        if(result){setCreatedOrder(result.order);setStep("receipt");}
        setRecovering(false);
      }catch{if(live)timer=window.setTimeout(retry,5000)}
    }
    void retry();
    return ()=>{live=false;clearTimeout(timer)};
  },[recovering]);
  useEffect(()=>{
    if(preview || step!=="welcome" || recovering || processing) return;
    const abort=new AbortController();
    // A deployed web build has a new hashed entry script. Refresh only on the idle screen.
    const checkWebsite=async()=>{
      if(!import.meta.env.PROD || !window.foodDevice)return;
      try{
        const response=await fetch(appPath("index.html"),{cache:"no-store",signal:abort.signal});
        if(!response.ok)return;
        const html=await response.text();
        if (!html.includes('name="food-kiosk-mode" content="production"')) return;
        const next=new DOMParser().parseFromString(html, "text/html").querySelector('script[type="module"][src]')?.getAttribute("src");
        if(!next?.startsWith(appPath("assets/"))||document.querySelector('script[src="'+CSS.escape(next)+'"]'))return;
        const asset=await fetch(next,{method:"HEAD",signal:abort.signal});
        if(asset.ok && asset.headers.get("content-type")?.includes("javascript") && !abort.signal.aborted)
          window.location.reload();
      }catch{/* Retry after connectivity returns. */}
    };
    const refresh = setInterval(checkWebsite, 300000);
    const timer = setInterval(async () => {
      try {
        if (await window.foodDevice?.idleUpdate?.() && !abort.signal.aborted) await checkWebsite();
      } catch { /* Retry on the next idle check. */ }
    }, 30000);
    return ()=>{abort.abort();clearInterval(timer);clearInterval(refresh)};

  },[step,recovering,processing]);
  const reset = useCallback(() => {
    if (!preview) clearQr();
    setQr(null);
    showSaver(false);
    setAddition(null);
    setToast("");
    setStep(initialScreen);
    sessionStorage.removeItem("food-order-language");
    setLanguage("English");
    setActiveCategory("all");
    setSelectedItem(null);
    setOrderType("dine_in");
    setCart([]);
    setSearch("");
    setCartOpen(false);
    setQrError("");
    setPaymentError("");
    setProcessing(false);
    setCreatedOrder(null);
    setReceiptCountdown(RECEIPT_SECONDS);
  }, []);

  const safeToReset=!processing && !recovering && !qr && step!=="payment" && step!=="receipt";
  useIdleReset(safeToReset && step!=="welcome",(brand?.sessionSeconds||60)*1000,reset);
  const hasMedia=brand?.idleMediaMode==="images" ? !!brand.idleImageUrls?.length :
    brand?.idleMediaMode==="video" && !!brand.idleVideoUrl;
  const canShowSaver=!!hasMedia && safeToReset && step==="welcome" && !device.issue && menuReady;
  useIdleReset(canShowSaver&&!saver,(brand?.idleTimeoutSeconds||60)*1000,beginSaver);
  useEffect(()=>{ if(!canShowSaver) showSaver(false) },[canShowSaver]);

  useEffect(()=>{
    let live=true;
    if (preview) return;
    let missed = 0;
    let starting = true;
    let timer: number;
    const check=async()=>{
      try {
        const status=await window.foodDevice?.status();
        missed = 0;
        starting = status?.issue === "Checking kiosk";
        if(live) setDevice(status ?? {issue:"Kiosk agent offline",restaurantId:""});
      } catch {
        if(live && ++missed >= 2) setDevice({issue:"Kiosk agent offline",restaurantId:""});
      }
      if(live) timer=window.setTimeout(check,missed ? 750 : starting ? 350 : 2000);
    };
    void check();
    return ()=>{live=false;clearTimeout(timer)};
  },[]);
  useEffect(()=>{
    let live=true;
    if (hostedDemo) return;
    setMenuReady(false);
    if(!device.restaurantId) return;
    const scope=device.kioskId?"&kioskId="+encodeURIComponent(device.kioskId):"";
    let failures = 0;
    let timer: number;
    let request: AbortController;
    const load = async () => {
      request = new AbortController();
      const timeout = window.setTimeout(() => request.abort(), 8000);
      try {
        const [c,i] = await Promise.all([
          api.categories(device.restaurantId,scope,request.signal),
          api.items("?restaurantId="+encodeURIComponent(device.restaurantId)+scope,request.signal),
        ]);
        if(!live) return;
        setBrand(c.brand);
        setCategories(c.categories);
        setActiveCategory(id=>c.categories.some(cat=>cat.id===id) ? id : "all");
        setItems(i.items.map(item=>({...item,imageUrl:photoUrl(item.imageUrl)})));
        failures = 0;
        loadedMenu.current = true;
        setMenuReady(true);
      } catch (error) {
        if(!live) return;
        request.abort();
        // One interrupted refresh should not hide a loaded menu. A revoked
        // kiosk or menu must stop taking orders immediately.
        const status = (error as {status?:number}).status;
        if (++failures >= 2 || (status && [401,403,404].includes(status))) setMenuReady(false);
      } finally {
        clearTimeout(timeout);
        if(live) timer=window.setTimeout(load,failures ? 2500 : 15000);
      }
    };
    void load();
    return ()=>{live=false;clearTimeout(timer);request?.abort()};
  },[device.restaurantId,device.kioskId]);
  // An edit takes effect while shopping. Leave a submitted payment and its receipt intact.
  useEffect(()=>{
    if (!menuReady || !safeToReset || step==="welcome") return;
    const available=new Set(items.filter(item=>item.isAvailable).map(item=>item.id));
    const next=cart.filter(line=>available.has(line.item.id));
    if (next.length!==cart.length || (selectedItem && !available.has(selectedItem.id))) {
      setCart(next);setSelectedItem(null);setCartOpen(false);setStep("menu");
      setToast("Menu updated. An unavailable product was removed.");
    }
  },[items,menuReady,cart,selectedItem,safeToReset,step]);
  const issue=device.issue || (!menuReady ? "Loading menu" : "");
  // Language and service selection do not need menu data. Keep ordering
  // blocked until both the device and its own menu have actually checked in.
  const starting = (device.issue === "Checking kiosk" && !!window.foodDevice) ||
    (!loadedMenu.current && !device.issue && !!device.restaurantId && !menuReady);
  const selecting = starting && (step === "language" || step === "orderType");
  // Older agents can send both a generic prefix and the actual reason.
  const reason = issue.replace(/^(?:Kiosk offline\s*\u00b7\s*)+/i, "").trim();
  const serviceMessage = /^(?:Internet|Kiosk) offline$/i.test(reason)
    ? "Reconnecting to kiosk service\u2026" : reason || "Kiosk offline";
  useEffect(() => {
    if (step !== "receipt" || !createdOrder) return;
    const deadline = Date.now() + RECEIPT_SECONDS * 1000;
    const timer = window.setInterval(() => {
      const remaining = Math.ceil((deadline - Date.now()) / 1000);
      if (remaining <= 0) reset();
      else setReceiptCountdown(remaining);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [createdOrder, reset, step]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const categoryMatch = activeCategory === "all" || item.categoryId === activeCategory;
      const query = search.trim().toLowerCase();
      const searchMatch =
        !query ||
        item.name.toLowerCase().includes(query) ||
        item.category?.name.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query) ||
        menuText(item.description).toLowerCase().includes(query);
      return categoryMatch && searchMatch;
    });
  }, [activeCategory, items, search, menuText]);

  const estimated = useMemo(
    () =>
      estimateTotals(
        cart.map((line) => ({ item: line.item, quantity: line.quantity, unitPrice: getLineUnitPrice(line) })),
        orderType
      ),
    [cart, orderType]
  );

  const [quote,setQuote]=useState<typeof estimated|null>(null);
  const [quoteRetry, setQuoteRetry] = useState(0);
  useEffect(()=>{
    setQuote(null);
    if(step!=="review") return;
    if (preview || issue) return;
    let active=true;
    const timer=setTimeout(()=>{
      window.foodDevice?.payment("quote",toOrderInput(cart,orderType,paymentMethod))
        .then(value=>{
          if(!active) return;
          if (value.tax || value.packagingCharge || value.discount ||
              Math.round(value.total * 100) !== Math.round(estimated.total * 100)) {
            setPaymentError("Menu prices changed. Please update your cart.");
            return;
          }
          setQuote(value);setPaymentError("");
        })
        .catch(e=>{if(active)setPaymentError(e.message)});
    },0);
    return ()=>{active=false;clearTimeout(timer)};
  },[step,cart,orderType,paymentMethod,issue,estimated.total,quoteRetry]);
  const totals=quote ?? estimated;
  const checkingTotal = !preview && !quote && !paymentError && !issue;

  useEffect(() => {
    if (!addition) return;
    if (step !== "menu" || selectedItem || cartOpen) {
      setAddition(null);
      return;
    }
    const timer = window.setTimeout(() => setAddition(null), 2200);
    return () => window.clearTimeout(timer);
  }, [addition, step, selectedItem, cartOpen]);

  function addLine(line: CartLine, from: DOMRect) {
    setCart((current) => [...current, line]);
    setAddition({ line, from });
  }

  function updateQuantity(lineId: string, quantity: number) {
    setCart((current) => current.map((line) => (line.lineId === lineId ? { ...line, quantity } : line)));
  }

  function updateInstructions(lineId: string, value: string) {
    setCart((current) =>
      current.map((line) => (line.lineId === lineId ? { ...line, specialInstructions: value } : line))
    );
  }

  async function confirmPayment(){
    if(processing || qr)return;
    setQrError("");
    setToast("");
    setProcessing(true);
    setStep("payment");
    setPaymentError("");
    try{
      const payment=preview?{
        id:"demo-"+Date.now(),amount:Math.round(totals.total*100),expiresAt:Date.now()+180000,imageUrl:""
      }:await checkout(toOrderInput(cart,orderType,paymentMethod), totals.total);
      setQr(payment);
    }catch(error){
      setQrError(error instanceof Error?error.message:"Unable to create UPI QR");
      setStep("review");
    }finally{setProcessing(false)}
  }

  function completePayment(order:Receipt){
    if (!preview) clearQr();
    setQr(null);
    setCreatedOrder(order);
    setStep("receipt");
  }

  return (
    <main lang={languages[language].code} className="kiosk min-h-dvh bg-cream font-cambria text-ink">
      {recovering && <div role="status" className="fixed inset-0 z-50 grid place-content-center bg-white p-8 text-center text-3xl">{t("Confirming your payment. Your token will appear here.")}</div>}
      {issue && !recovering && <div role="status" aria-atomic="true" data-kiosk-status="" className={"fixed z-40 bg-white text-center text-ink p-5 shadow-kiosk " + (step==="welcome" || selecting || step==="receipt" || step==="payment" || processing ? "top-2 right-2 rounded-lg" : "inset-0 grid place-content-center text-4xl")}>{t(serviceMessage)}</div>}
      {(step==="welcome" || step==="menu") && toast && <div className="pointer-events-none fixed left-1/2 top-5 z-50 -translate-x-1/2 rounded-md bg-ink px-5 py-3 text-white shadow-kiosk">{t(toast)}</div>}

      {canShowSaver && saver && brand && <IdleMedia brand={brand} close={()=>showSaver(false)} start={()=>{showSaver(false);setStep("language")}}/>}
      {step === "welcome" && (
        <section className="page-transition kiosk-welcome relative grid min-h-dvh grid-rows-[1fr_auto] items-center bg-ink text-white">
          <img className="absolute inset-0 h-full w-full object-cover opacity-55" src="https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=1800&q=80" alt="" onError={e => {e.currentTarget.hidden=true}} />
          <div className="relative mx-auto w-full max-w-4xl px-6 py-5 text-center">
            <div className="mx-auto mb-6 flex h-24 w-24 sm:mb-8 sm:h-28 sm:w-28 items-center justify-center rounded-full bg-ember text-4xl sm:text-5xl font-bold shadow-kiosk">{brand?.logoUrl && brand.logoUrl!==failedLogo
                ? <img className="h-full w-full rounded-full bg-white object-contain p-1" alt="" src={photoUrl(brand.logoUrl)} onError={()=>setFailedLogo(brand.logoUrl||"")}/>
                : <Utensils size={46}/>}</div>
            <h1 className="text-5xl font-bold sm:text-7xl md:text-8xl break-words">{brand?.kioskHeading || brand?.name || "Food Kiosk"}</h1>
            {brand?.kioskDescription && <p className="mt-5 text-2xl break-words">{brand.kioskDescription}</p>}
            <button lang="en" className="mt-8 rounded-md bg-bun px-8 py-4 text-2xl sm:mt-12 sm:px-12 sm:py-5 sm:text-3xl font-bold text-ink shadow-kiosk" disabled={recovering || (!!issue && !starting)} onClick={() => setStep("language")}>Tap to Order</button>
          </div>
          <footer className="welcome-footer">
            <div className="welcome-footer-brand">
              <img src={appPath("assets/aarya-innovtech-logo-transparent.png")} alt="" />
              <div><small>Powered by</small><strong>AARYA INNOVTECH</strong><span>PVT. LTD.</span></div>
            </div>
            <div className="welcome-footer-help">
              <Headset size={30} aria-hidden="true" />
              <div><small>Need Help? Call Us</small><strong>+91 9359604384</strong></div>
            </div>
          </footer>
        </section>
      )}
      {step === "language" && (
        <section className="page-transition kiosk-choice mx-auto flex min-h-dvh max-w-5xl flex-col justify-center px-5 py-8">
          <button type="button" className="mb-6 flex min-h-12 w-fit items-center gap-2 rounded-md border border-amber-200 bg-white px-4 py-2 font-bold sm:px-5" onClick={reset}>
            <ChevronLeft size={22} aria-hidden="true" />{t("Back")}
          </button>
          <h1 className="mb-6 text-4xl font-bold sm:mb-8 sm:text-6xl">{t("Select Language")}</h1>
          <div className="grid gap-4 sm:grid-cols-3">
            {(Object.keys(languages) as Language[]).map(option => (
              <button key={option} lang={languages[option].code}
                className="rounded-lg border border-amber-200 bg-white p-5 text-2xl sm:py-8 md:text-4xl font-bold shadow-kiosk"
                onClick={() => {
                  setLanguage(option);
                  sessionStorage.setItem("food-order-language", option);
                  setSearch("");
                  setStep("orderType");
                }}>{languages[option].label}</button>
            ))}
          </div>
        </section>
      )}
      {step === "orderType" && (
        <section className="page-transition kiosk-choice mx-auto flex min-h-dvh max-w-5xl flex-col justify-center px-5 py-8">
          <button className="mb-6 flex w-fit items-center gap-2 rounded-md border border-amber-200 bg-white px-4 py-2 font-bold sm:px-5" onClick={()=>setStep("language")}><ChevronLeft size={22}/>{t("Back")}</button>
          <p className="text-lg font-bold text-steel sm:text-xl">{languages[language].label}</p>
          <h1 className="mb-6 text-4xl font-bold sm:mb-8 sm:text-6xl">{t("Choose Order Type")}</h1>
          <div className="grid gap-4 sm:grid-cols-2">{(["dine_in","takeaway"] as const).map(type=>{
            const Icon=type==="dine_in"?Utensils:ShoppingCart;
            return <button key={type} className="rounded-lg bg-white p-6 sm:p-8 text-left shadow-kiosk" onClick={()=>{setOrderType(type);setStep("menu")}}><Icon className="mb-3 sm:mb-5 text-ember" size={40}/><span className="block text-2xl sm:text-4xl font-bold">{t(type==="dine_in"?"Dine In":"Takeaway")}</span></button>;
          })}</div>
        </section>
      )}
      {step === "menu" && (
        <section className="page-transition kiosk-menu flex h-dvh flex-col overflow-hidden">
          {previewMenu && <div className="bg-ink text-white text-center font-bold py-2">{t("Menu preview · Simulated checkout only")}</div>}
          <header className="shrink-0 border-b border-amber-200 bg-cream/95 px-4 py-4 backdrop-blur">
            <div className="mx-auto flex max-w-7xl flex-col gap-4">
              <div className="menu-toolbar flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="text-base font-bold text-steel sm:text-lg">{t(orderType==="dine_in"?"Dine In":"Takeaway")}</p>
                  <div className="flex items-center gap-2"><button className="menu-back" aria-label={t("Back")} onClick={()=>setStep("orderType")}><ChevronLeft size={22}/></button><h1 className="text-3xl font-bold sm:text-4xl">{t("Menu")}</h1></div>
                </div>
                <MenuSearch t={t} marathi={language==="Marathi"} value={search} onChange={setSearch} label={t("Search")} />
              </div>
              <div translate="no" className="menu-categories flex gap-2 overflow-x-auto pb-1 scrollbar-soft">{[{id:"all" as const,name:"All"},...categories].map(c=><button key={c.id} className={`shrink-0 rounded-md px-5 font-bold ${activeCategory===c.id?"bg-ink text-white":"bg-white text-ink"}`} onClick={()=>setActiveCategory(c.id)}>{c.id === "all" ? t("All") : c.name}</button>)}</div>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-label={t("Menu items")}>
            {menuReady && !filteredItems.length && <p className="text-center text-xl p-8">{t(items.length?"No matching products":"No products on this menu yet")}</p>}
            <div className="kiosk-products mx-auto grid gap-4 p-4">{filteredItems.map(item=>
              <article key={item.id} className={`flex flex-col overflow-hidden rounded-lg border bg-white shadow-sm ${item.isAvailable?"border-amber-200":"border-slate-200 opacity-55 grayscale"}`}>
                <ProductPhoto className="kiosk-product-photo w-full" src={item.imageUrl} />
                <div className="product-info p-3">
                  <div className="flex items-start justify-between gap-2">
                    <h2 translate="no" className="min-w-0 text-xl sm:text-2xl font-bold">{item.name}</h2>
                    <VegBadge t={t} isVeg={item.isVeg}/>
                  </div>
                  {item.description?.trim() && <p className="mt-1 text-sm sm:text-base text-steel">{menuText(item.description)}</p>}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <strong className="whitespace-nowrap text-xl sm:text-2xl">{formatRupees(item.price)}</strong>
                    <button type="button" aria-haspopup="dialog" className="flex items-center gap-1 sm:gap-2 rounded-md bg-ember px-4 py-2 sm:px-5 font-bold text-white disabled:bg-slate-400" disabled={!item.isAvailable} onClick={()=>setSelectedItem(item)}><Plus size={20}/>{item.isAvailable?t("Add"):t("Out")}</button>
                  </div>
                </div>
              </article>)}</div>
          </div>
          {cart.length > 0 && (
            <MenuCart
              cart={cart} orderType={orderType} total={estimated.total} addition={addition} t={t}
              onEdit={() => setCartOpen(true)}
              onReview={() => { setToast(""); setStep("review"); }}
            />
          )}
        </section>
      )}

      {step === "review" && (
        <section className="page-transition kiosk-review mx-auto min-h-dvh max-w-5xl px-4 sm:px-5 py-6 sm:py-8">
          <header className="mb-4 sm:mb-6 flex flex-wrap items-center gap-4">
            <button className="flex items-center gap-2 rounded-md border border-amber-200 bg-white px-4 py-2 sm:px-5 font-bold" onClick={() => setStep("menu")}>
              <ChevronLeft size={20} />
              {t("Menu")}
            </button>
            <h1 className="text-3xl sm:text-5xl font-bold">{t("Order Review")}</h1>
          </header>
          <div className="review-body grid gap-5 xl:grid-cols-[1fr_360px]">
            <div className="review-items space-y-3">
              {cart.map((line) => (
                <article key={line.lineId} className="rounded-lg border border-amber-200 bg-white p-4">
                  <div className="flex justify-between gap-4">
                    <ProductPhoto className="review-photo hidden shrink-0 rounded-md" src={line.item.imageUrl} />
                    <div className="min-w-0 flex-1">
                      <h2 translate="no" className="text-lg sm:text-2xl font-bold">{line.item.name}</h2>
                      <p translate="no" className="text-sm sm:text-base text-steel">
                        {line.quantity} x {line.variantLabel || "Regular"}
                      </p>
                      {line.addons.length > 0 && <p translate="no" className="text-sm sm:text-base text-steel">{line.addons.map((a) => a.label).join(", ")}</p>}
                      {line.removeIngredients.length > 0 && <p className="text-sm sm:text-base text-steel">{t("Remove")} {line.removeIngredients.map(t).join(", ")}</p>}
                    </div>
                    <strong className="text-lg sm:text-2xl">{formatRupees(getLineUnitPrice(line) * line.quantity)}</strong>
                  </div>
                </article>
              ))}
            </div>
            <aside className="rounded-lg border border-amber-200 bg-white p-5">
              {!issue && (paymentError || qrError) && <p className="mb-3 text-red-700" role="alert">{t(paymentError || qrError)}</p>}
              {paymentError && !quote && !issue && <button className="mb-4 rounded-md border px-5 py-3 font-bold"
                onClick={()=>{setPaymentError("");setQuoteRetry(n=>n+1)}}>{t("Retry")}</button>}
              <TotalsTable totals={totals} t={t} />
              <button
                className="kiosk-action mt-6 w-full rounded-md bg-ember px-5 py-3 text-xl font-bold text-white"
                aria-busy={checkingTotal}
                disabled={(!preview && !quote) || !!issue || processing} onClick={confirmPayment}
              >
                {t(checkingTotal ? "Checking total..." : "Continue to Payment")}
              </button>
            </aside>
          </div>
        </section>
      )}

      {step==="payment"&&<UpiPayment t={t} qr={qr} preview={preview}
        onPaid={completePayment}
        onClose={expired=>{
          if (!preview) clearQr();
          setQr(null);
          if(expired || !cart.length){reset();setToast(t(expired?"QR expired":"Payment cancelled"));return}
          setStep("review");
        }}
        onDemo={()=>{if(preview)completePayment({
          tokenNumber:1,total:estimated.total,
          items:cart.map((line,index)=>({id:index,name:line.item.name,quantity:line.quantity,unitPrice:getLineUnitPrice(line)}))
        })}}
      />}

      {step === "receipt" && createdOrder && (
        <section className="page-transition kiosk-receipt mx-auto flex min-h-dvh max-w-5xl flex-col items-center justify-center px-4 sm:px-5 py-8 text-center">
          <p className="text-xl sm:text-2xl font-bold text-steel">{preview ? t("Test token") : t("Order Token")}</p>
          <h1 className="text-[80px] sm:text-[120px] font-bold leading-none text-ember">{tokenLabel}</h1>
          <TokenPickup token={tokenLabel} preview={preview} deviceIssue={device.issue} t={t} />
          <div className="receipt-card mt-5 flex min-h-0 w-full max-w-2xl flex-col rounded-lg border border-amber-200 bg-white p-4 sm:p-5 text-left">
            <div className="receipt-items min-h-0 overflow-y-auto overscroll-contain">
              {createdOrder.items.map((item) => (
                <div key={item.id} className="flex justify-between gap-3 border-b border-amber-100 py-2 text-base sm:text-lg last:border-b-0">
                  <span translate="no">{item.quantity} x {item.name}</span>
                  <strong className="whitespace-nowrap">{formatRupees(item.unitPrice * item.quantity)}</strong>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-between text-2xl font-bold">
              <span>{t("Total")}</span>
              <span>{formatRupees(createdOrder.total)}</span>
            </div>
          </div>
          <p className="mt-6 text-3xl font-bold">{preview ? t("Test checkout complete") : t("Estimated wait time: 8-12 minutes")}</p>
          <p className="mt-2 text-2xl text-steel">{t("Thank you. Made fresh, served fast.")}</p>
          <button
            type="button"
            className="kiosk-action mt-6 flex w-full max-w-sm shrink-0 items-center justify-center gap-3 rounded-lg bg-ink px-5 py-4 text-2xl font-bold text-white"
            onClick={reset}
          >
            <Home aria-hidden="true" size={26} />
            {t("Home")}
          </button>
          <p role="timer" className="mt-3 text-xl font-bold tabular-nums text-steel">
            {t("Returning home in {seconds}s").replace("{seconds}", String(receiptCountdown))}
          </p>
        </section>
      )}

      {selectedItem && <ItemDetailModal t={t} menuText={menuText} item={selectedItem} onClose={() => setSelectedItem(null)} onAdd={addLine} />}
      <CartDrawer
        open={cartOpen}
        total={totals.total}
        cart={cart}
        onClose={() => setCartOpen(false)}
        onQuantity={updateQuantity}
        onRemove={(lineId) => {
          if (cart.length === 1) setCartOpen(false);
          setCart(current => current.filter(line => line.lineId !== lineId));
        }}
        onInstructions={updateInstructions}
        onReview={() => {
          setCartOpen(false);
          if (cart.length) { setToast("");setStep("review"); }
        }}
        t={t}
      />
    </main>
  );
}
