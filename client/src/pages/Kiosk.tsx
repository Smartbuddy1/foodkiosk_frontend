import { photoUrl } from "../lib/api";
import { appPath } from "../lib/appPath";
import { fallbackCategories, fallbackItems } from "../data/fallbackMenu";
import MenuSearch from "./MenuSearch";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Headset, Minus, Plus, Search, ShoppingCart, Trash2, Utensils } from "lucide-react";
import { getTranslation } from "../utils/translations";
import type { MenuItemDto, OrderDto, OrderType } from "@food/shared";
import { api, type OrderInput } from "../lib/api";
import { estimateTotals, formatRupees } from "../lib/format";
import UpiPayment from "./UpiPayment";
import {checkout,recoverPayment,savedQr,clearQr,type UpiQr} from "../lib/checkout";
import type { CategoryDto } from "@food/shared";
import { useIdleReset } from "../hooks/useIdleReset";

const previewMenu = import.meta.env.MODE === "demo" ? new URLSearchParams(location.search).get("previewMenu") : "";
const previewClient: string = previewMenu || (import.meta.env.DEV ? (import.meta.env.VITE_PREVIEW_CLIENT_ID || "") : "");
const hostedDemo = import.meta.env.MODE === "demo" && !previewMenu;
const preview = hostedDemo || Boolean(previewClient);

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

function makeId() {
  return "line-" + Math.random().toString(16).slice(2) + Date.now();
}

function getLineUnitPrice(line: CartLine) {
  return line.item.price + line.variantDelta + line.addons.reduce((sum, addon) => sum + addon.price, 0);
}

function cartQuantity(cart: CartLine[]) {
  return cart.reduce((sum, line) => sum + line.quantity, 0);
}

function toOrderInput(
  cart: CartLine[],
  orderType: OrderType,
  paymentMethod: "upi",
  promoCode: string
): OrderInput {
  return {
    orderType,
    paymentMethod,
    promoCode: promoCode.trim() || undefined,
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

function VegBadge({ isVeg }: { isVeg: boolean }) {
  return (
    <span className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold text-white ${isVeg ? "bg-leaf" : "bg-ember"}`}>
      {isVeg ? "VEG" : "NON-VEG"}
    </span>
  );
}

function TotalsTable({
  totals,
  t
}: {
  totals: { subtotal: number; tax: number; packagingCharge: number; discount: number; total: number };
  t: (text: string) => string;
}) {
  return (
    <div className="space-y-2 text-lg">
      <div className="flex justify-between">
        <span>Subtotal</span>
        <strong>{formatRupees(totals.subtotal)}</strong>
      </div>
      <div className="flex justify-between">
        <span>Taxes</span>
        <strong>{formatRupees(totals.tax)}</strong>
      </div>
      <div className="flex justify-between">
        <span>Packaging</span>
        <strong>{formatRupees(totals.packagingCharge)}</strong>
      </div>
      <div className="flex justify-between">
        <span>Discount</span>
        <strong>-{formatRupees(totals.discount)}</strong>
      </div>
      <div className="flex justify-between border-t border-amber-200 pt-3 text-2xl">
        <span>{t("Total")}</span>
        <strong>{formatRupees(totals.total)}</strong>
      </div>
    </div>
  );
}

function ItemDetailModal({
  item,
  onClose,
  onAdd
}: {
  item: MenuItemDto;
  onClose: () => void;
  onAdd: (line: CartLine) => void;
}) {
  const defaultVariant = item.variants.find(v=>v.priceDelta===0) || item.variants[0];
  const [variantId, setVariantId] = useState(defaultVariant?.id);
  const [addonIds, setAddonIds] = useState<number[]>(item.addons.filter((addon) => addon.isDefault).map((a) => a.id));
  const [removeIngredients, setRemoveIngredients] = useState<string[]>([]);
  const [spiceLevel, setSpiceLevel] = useState<SpiceLevel>("medium");
  const [quantity, setQuantity] = useState(1);
  const [specialInstructions, setSpecialInstructions] = useState("");

  const variant = item.variants.find((candidate) => candidate.id === variantId);
  const addons = item.addons.filter((addon) => addonIds.includes(addon.id));
  const unitPrice = item.price + (variant?.priceDelta ?? 0) + addons.reduce((sum, addon) => sum + addon.price, 0);

  return (
    <div className="kiosk-detail fixed inset-0 z-40 flex items-end bg-black/40 p-3 sm:items-center sm:justify-center">
      <div className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-lg bg-white shadow-kiosk">
        <div className="grid min-h-0 gap-4 overflow-y-auto overscroll-contain p-4 sm:grid-cols-[minmax(0,30%)_minmax(0,1fr)]">
          <img className="h-60 w-full rounded-md object-cover" src={item.imageUrl} alt={item.name} />
          <div>
            <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
              <h2 className="text-3xl font-bold">{item.name}</h2>
              <VegBadge isVeg={item.isVeg} />
            </div>
            <p className="text-lg text-steel">{item.description}</p>
            <p className="mt-2 text-sm font-bold text-steel">
              Allergens: {item.allergens?.length ? item.allergens.join(", ") : "Not specified"}
            </p>

            {item.variants.length > 0 && <section className="mt-5">
              <h3 className="mb-2 text-xl font-bold">Size</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {item.variants.map((candidate) => (
                  <button
                    key={candidate.id}
                    className={`rounded-md border px-3 py-3 text-left font-bold ${
                      variantId === candidate.id ? "border-ember bg-red-50" : "border-amber-200 bg-white"
                    }`}
                    onClick={() => setVariantId(candidate.id)}
                  >
                    {candidate.label}
                    <span className="block text-sm text-steel">+{formatRupees(candidate.priceDelta)}</span>
                  </button>
                ))}
              </div>
            </section>}

            <section className="mt-5">
              <h3 className="mb-2 text-xl font-bold">Add-ons</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {item.addons.length ? (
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
                      {addon.label}
                      <span className="block text-sm text-steel">+{formatRupees(addon.price)}</span>
                    </button>
                  ))
                ) : (
                  <p className="rounded-md bg-amber-50 p-3 text-steel">No add-ons available</p>
                )}
              </div>
            </section>

            <section className="mt-5">
              <h3 className="mb-2 text-xl font-bold">Remove</h3>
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
                    {option}
                  </button>
                ))}
              </div>
            </section>

            <section className="mt-5">
              <h3 className="mb-2 text-xl font-bold">Spice</h3>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-2">
                {(["mild", "medium", "hot"] as SpiceLevel[]).map((level) => (
                  <button
                    key={level}
                    className={`rounded-md border px-3 py-3 font-bold capitalize ${
                      spiceLevel === level ? "border-ember bg-red-50" : "border-amber-200 bg-white"
                    }`}
                    onClick={() => setSpiceLevel(level)}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </section>

            <textarea
              className="mt-5 min-h-24 w-full rounded-md border border-amber-200 p-3 outline-none focus:border-ember"
              placeholder="Special instructions"
              value={specialInstructions}
              onChange={(event) => setSpecialInstructions(event.target.value)}
              maxLength={160}
            />
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-3 border-t border-amber-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <button className="rounded-md border border-amber-200 px-4" onClick={() => setQuantity(Math.max(1, quantity - 1))}>
              <Minus size={22} />
            </button>
            <span className="w-12 text-center text-2xl font-bold">{quantity}</span>
            <button className="rounded-md border border-amber-200 px-4" onClick={() => setQuantity(quantity + 1)}>
              <Plus size={22} />
            </button>
          </div>
          <div className="flex gap-2">
            <button className="rounded-md border border-amber-200 px-5 font-bold" onClick={onClose}>
              Close
            </button>
            <button
              className="rounded-md bg-ember px-5 font-bold text-white"
              onClick={() => {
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
                });
                onClose();
              }}
            >
              Add {formatRupees(unitPrice * quantity)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CartDrawer({
  open,
  cart,
  onClose,
  onQuantity,
  onRemove,
  onInstructions,
  onReview,
  t
}: {
  open: boolean;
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
    <div className="fixed inset-0 z-40 flex justify-end bg-black/40">
      <aside className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-white p-4 shadow-kiosk">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-3xl font-bold">{t("Cart")}</h2>
          <button className="rounded-md border border-amber-200 px-5 font-bold" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain">
          {cart.map((line) => (
            <article key={line.lineId} className="rounded-lg border border-amber-200 p-3">
              <div className="flex gap-3">
                <img className="h-24 w-24 rounded-md object-cover" src={line.item.imageUrl} alt={line.item.name} />
                <div className="min-w-0 flex-1">
                  <h3 className="text-xl font-bold">{line.item.name}</h3>
                  <p className="text-sm text-steel">
                    {line.variantLabel ?? "Regular"} {line.addons.length ? `+ ${line.addons.map((a) => a.label).join(", ")}` : ""}
                  </p>
                  <p className="font-bold">{formatRupees(getLineUnitPrice(line) * line.quantity)}</p>
                </div>
                <button className="rounded-md border border-red-200 px-3 text-red-700" onClick={() => onRemove(line.lineId)}>
                  <Trash2 size={20} />
                </button>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <button className="rounded-md border border-amber-200 px-4" onClick={() => onQuantity(line.lineId, Math.max(1, line.quantity - 1))}>
                  <Minus size={20} />
                </button>
                <span className="w-10 text-center text-xl font-bold">{line.quantity}</span>
                <button className="rounded-md border border-amber-200 px-4" onClick={() => onQuantity(line.lineId, line.quantity + 1)}>
                  <Plus size={20} />
                </button>
              </div>

              <textarea
                className="mt-3 min-h-20 w-full rounded-md border border-amber-200 p-3 outline-none focus:border-ember"
                placeholder="Special instructions"
                value={line.specialInstructions ?? ""}
                onChange={(event) => onInstructions(line.lineId, event.target.value)}
                maxLength={160}
              />
            </article>
          ))}
        </div>

        <button
          className="mt-3 flex w-full shrink-0 items-center justify-center gap-2 rounded-md bg-ink px-5 py-3 text-xl font-bold text-white disabled:opacity-50"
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
  const [qr,setQr]=useState<UpiQr|null>(()=>preview?null:savedQr());
  const [step, setStep] = useState<Step>(qr?"payment":previewMenu?"menu":"welcome");
  const [language, setLanguage] = useState("English");
  const t = (text: string) => getTranslation(language, text);
  const [orderType, setOrderType] = useState<OrderType>("dine_in");
  const [categories, setCategories] = useState<CategoryDto[]>(hostedDemo ? fallbackCategories : []);
  const [items, setItems] = useState<MenuItemDto[]>(hostedDemo ? fallbackItems : []);
  const [activeCategory, setActiveCategory] = useState<number | "all">("all");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedItem, setSelectedItem] = useState<MenuItemDto | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const paymentMethod = "upi";
  const [paymentError, setPaymentError] = useState("");
  const [qrError,setQrError]=useState("");
  const [processing, setProcessing] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<Receipt | null>(null);
  const [receiptCountdown, setReceiptCountdown] = useState(15);
  const [toast, setToast] = useState("");

  const [brand,setBrand]=useState<{kioskHeading:string|null;kioskDescription:string|null}>();
  const [device,setDevice]=useState({issue:preview ? null : "Checking kiosk" as string|null,restaurantId:previewClient});
  const [menuReady,setMenuReady]=useState(hostedDemo);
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
    const timer=setInterval(()=>{void window.foodDevice?.idleUpdate?.().catch(()=>{});},30000);
    // A deployed web build has a new hashed entry script. Refresh only on the idle screen.
    const refresh=setInterval(async()=>{
      if(!import.meta.env.PROD || !window.foodDevice)return;
      try{
        const response=await fetch(appPath("index.html"),{cache:"no-store",signal:abort.signal});
        if(!response.ok)return;
        const html=await response.text();
        const next=new DOMParser().parseFromString(html, "text/html").querySelector('script[type="module"][src]')?.getAttribute("src");
        if(!next?.startsWith(appPath("assets/"))||document.querySelector('script[src="'+CSS.escape(next)+'"]'))return;
        const asset=await fetch(next,{method:"HEAD",signal:abort.signal});
        if(asset.ok && asset.headers.get("content-type")?.includes("javascript") && !abort.signal.aborted)
          window.location.reload();
      }catch{/* Retry after connectivity returns. */}
    },300000);
    return ()=>{abort.abort();clearInterval(timer);clearInterval(refresh)};

  },[step,recovering,processing]);
  const reset = useCallback(() => {
    if (!preview) clearQr();
    setQr(null);
    setStep(previewMenu ? "menu" : "welcome");
    setActiveCategory("all");
    setSelectedItem(null);
    setOrderType("dine_in");
    setCart([]);
    setSearch("");
    setCartOpen(false);
    setPromoCode("");
    setQrError("");
    setPaymentError("");
    setProcessing(false);
    setCreatedOrder(null);
    setReceiptCountdown(15);
  }, []);

  useIdleReset(!processing && !recovering && step !== "payment" && step !== "welcome" && step !== "receipt", 60_000, reset);

  useEffect(()=>{
    let live=true;
    if (preview) return;
    const check=async()=>{
      try {
        const status=await window.foodDevice?.status();
        if(live) setDevice(status ?? {issue:"Kiosk agent offline",restaurantId:""});
      } catch { if(live) setDevice({issue:"Kiosk offline",restaurantId:""}); }
    };
    void check();
    const timer=setInterval(check,2000);
    return ()=>{live=false;clearInterval(timer)};
  },[]);
  useEffect(()=>{
    let live=true;
    if (hostedDemo) return;
    setMenuReady(false);
    if(!device.restaurantId || device.issue) return;
    const load=()=>Promise.all([api.categories(device.restaurantId),api.items("?restaurantId="+encodeURIComponent(device.restaurantId))]).then(([c,i])=>{
      if(live){
        setBrand(c.brand);
        setCategories(c.categories);
        setActiveCategory(id=>c.categories.some(cat=>cat.id===id) ? id : "all");
        setItems(i.items.map(item=>({...item,imageUrl:photoUrl(item.imageUrl)})));
        setMenuReady(true);
      }
    }).catch(()=>{if(live)setMenuReady(false)});
    void load();
    const timer=setInterval(load,15000);
    return ()=>{live=false;clearInterval(timer)};
  },[device.restaurantId,device.issue]);
  const issue=device.issue || (!menuReady ? "Menu unavailable" : "");
  useEffect(() => {
    if (step !== "receipt" || !createdOrder) return;
    setReceiptCountdown(15);

    const timer = window.setInterval(() => {
      setReceiptCountdown((value) => {
        if (value <= 1) {
          window.clearInterval(timer);
          reset();
          return 15;
        }
        return value - 1;
      });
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
        item.description.toLowerCase().includes(query) ||
        item.category?.name.toLowerCase().includes(query);
      return categoryMatch && searchMatch;
    });
  }, [activeCategory, items, search]);

  const estimated = useMemo(
    () =>
      estimateTotals(
        cart.map((line) => ({ item: line.item, quantity: line.quantity, unitPrice: getLineUnitPrice(line) })),
        orderType,
        promoCode
      ),
    [cart, orderType, promoCode]
  );

  const [quote,setQuote]=useState<typeof estimated|null>(null);
  useEffect(()=>{
    setQuote(null);
    if(step!=="review") return;
    if (preview) return;
    let active=true;
    const timer=setTimeout(()=>{
      window.foodDevice?.payment("quote",toOrderInput(cart,orderType,paymentMethod,promoCode))
        .then(value=>{if(active){setQuote(value);setPaymentError("")}})
        .catch(e=>{if(active)setPaymentError(e.message)});
    },250);
    return ()=>{active=false;clearTimeout(timer)};
  },[step,cart,promoCode,orderType,paymentMethod]);
  const totals=quote ?? estimated;

  function addLine(line: CartLine) {
    setCart((current) => [...current, line]);
    setToast("Added to cart");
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
      }:await checkout(toOrderInput(cart,orderType,paymentMethod,promoCode));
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
    <main className="kiosk min-h-dvh bg-cream font-cambria text-ink">
      {recovering && <div role="status" className="fixed inset-0 z-50 grid place-content-center bg-white p-8 text-center text-3xl">Confirming your payment. Your token will appear here.</div>}
      {issue && <div role="status" className={"fixed z-40 bg-white text-center text-ink p-5 shadow-kiosk " + (step==="welcome" || step==="receipt" || step==="payment" || processing ? "top-2 right-2 rounded-lg" : "inset-0 grid place-content-center text-4xl")} >{preview ? "Loading menu" : "Kiosk offline"} &middot; {issue}</div>}
      {toast && <div className="fixed left-1/2 top-5 z-50 -translate-x-1/2 rounded-md bg-ink px-5 py-3 text-white shadow-kiosk">{toast}</div>}

      {step === "welcome" && (
        <section className="page-transition kiosk-welcome relative grid min-h-dvh grid-rows-[1fr_auto] items-center bg-ink text-white">
          <img className="absolute inset-0 h-full w-full object-cover opacity-55" src="https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=1800&q=80" alt="Artisanal Burger" />
          <div className="relative mx-auto w-full max-w-4xl px-6 py-5 text-center">
            <div className="mx-auto mb-6 flex h-24 w-24 sm:mb-8 sm:h-28 sm:w-28 items-center justify-center rounded-full bg-ember text-4xl sm:text-5xl font-bold shadow-kiosk"><Utensils size={46}/></div>
            <h1 className="text-5xl font-bold sm:text-7xl md:text-8xl break-words">{brand?.kioskHeading || "Food Kiosk"}</h1>
            {brand?.kioskDescription && <p className="mt-5 text-2xl break-words">{brand.kioskDescription}</p>}
            <button className="mt-8 rounded-md bg-bun px-8 py-4 text-2xl sm:mt-12 sm:px-12 sm:py-5 sm:text-3xl font-bold text-ink shadow-kiosk" disabled={!!issue} onClick={() => setStep("language")}>{t("Tap to Start")}</button>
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
        <section className="page-transition mx-auto flex min-h-dvh max-w-5xl flex-col justify-center px-5">
          <h1 className="mb-6 text-4xl font-bold sm:mb-8 sm:text-6xl">{t("Select Language")}</h1>
          <div className="grid gap-4 sm:grid-cols-2">{["English","Hindi"].map(option=><button key={option} className="rounded-lg border border-amber-200 bg-white p-5 text-2xl sm:p-8 sm:text-4xl font-bold shadow-kiosk" onClick={()=>{setLanguage(option);setStep("orderType")}}>{option}</button>)}</div>
        </section>
      )}
      {step === "orderType" && (
        <section className="page-transition mx-auto flex min-h-dvh max-w-5xl flex-col justify-center px-5 py-8">
          <button className="mb-6 flex w-fit items-center gap-2 rounded-md border border-amber-200 bg-white px-4 py-2 font-bold sm:px-5" onClick={()=>setStep("language")}><ChevronLeft size={22}/>{t("Back")}</button>
          <p className="text-lg font-bold text-steel sm:text-xl">{language}</p>
          <h1 className="mb-6 text-4xl font-bold sm:mb-8 sm:text-6xl">{t("Choose Order Type")}</h1>
          <div className="grid gap-4 sm:grid-cols-2">{(["dine_in","takeaway"] as const).map(type=>{
            const Icon=type==="dine_in"?Utensils:ShoppingCart;
            return <button key={type} className="rounded-lg bg-white p-6 sm:p-8 text-left shadow-kiosk" onClick={()=>{setOrderType(type);setStep("menu")}}><Icon className="mb-3 sm:mb-5 text-ember" size={40}/><span className="block text-2xl sm:text-4xl font-bold">{t(type==="dine_in"?"Dine In":"Takeaway")}</span></button>;
          })}</div>
        </section>
      )}
      {step === "menu" && (
        <section className="page-transition kiosk-menu flex h-dvh flex-col overflow-hidden">
          {previewMenu && <div className="bg-ink text-white text-center font-bold py-2">Menu preview · Simulated checkout only</div>}
          <header className="shrink-0 border-b border-amber-200 bg-cream/95 px-4 py-4 backdrop-blur">
            <div className="mx-auto flex max-w-7xl flex-col gap-4">
              <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="text-base font-bold text-steel sm:text-lg">{orderType==="dine_in"?"Dine In":"Takeaway"}</p>
                  <div className="flex items-center gap-2"><button className="menu-back" aria-label={t("Back")} onClick={()=>setStep("orderType")}><ChevronLeft size={22}/></button><h1 className="text-3xl font-bold sm:text-4xl">{t("Menu")}</h1></div>
                </div>
                <MenuSearch value={search} onChange={setSearch} label={t("Search")} />
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-soft">{[{id:"all" as const,name:"All"},...categories].map(c=><button key={c.id} className={`shrink-0 rounded-md px-5 font-bold ${activeCategory===c.id?"bg-ink text-white":"bg-white text-ink"}`} onClick={()=>setActiveCategory(c.id)}>{c.name}</button>)}</div>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-label="Menu items">
            {menuReady && !filteredItems.length && <p className="text-center text-xl p-8">{items.length?"No matching products":"No products on this menu yet"}</p>}
            <div className="kiosk-products mx-auto grid gap-4 p-4">{filteredItems.map(item=>
              <article key={item.id} className={`flex flex-col overflow-hidden rounded-lg border bg-white shadow-sm ${item.isAvailable?"border-amber-200":"border-slate-200 opacity-55 grayscale"}`}>
                <img className="kiosk-product-photo w-full object-cover" src={item.imageUrl} alt={item.name}/>
                <div className="flex flex-1 flex-col p-4"><div className="mb-2 flex items-start justify-between gap-3"><h2 className="min-w-0 text-xl sm:text-2xl font-bold">{item.name}</h2><VegBadge isVeg={item.isVeg}/></div>
                  <p className="min-h-12 text-sm sm:text-base text-steel">{item.description}</p>
                  <div className="mt-auto flex items-center justify-between gap-3 pt-4"><strong className="text-xl sm:text-2xl">{formatRupees(item.price)}</strong>
                    <button className="flex items-center gap-1 sm:gap-2 rounded-md bg-ember px-4 py-2 sm:px-5 font-bold text-white disabled:bg-slate-400" disabled={!item.isAvailable} onClick={()=>setSelectedItem(item)}><Plus size={20}/>{item.isAvailable?t("Add"):t("Out")}</button>
                  </div>
                </div>
              </article>)}</div>
          </div>
          {cart.length > 0 && (
            <aside aria-label={t("Cart")} className="menu-cart">
              <div className="menu-cart-inner">
                <button className="menu-cart-summary" aria-label={t("Cart")} onClick={() => setCartOpen(true)}>
                  <span className="menu-cart-icon"><ShoppingCart size={22} aria-hidden="true" /></span>
                  <span className="menu-cart-copy">
                    <strong>{t("Cart")} ({cartQuantity(cart)})</strong>
                    <span>{cart.map(line => `${line.quantity} × ${line.item.name}`).join(" · ")}</span>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
                <div className="menu-cart-total">
                  <span>{t("Total")}</span>
                  <strong>{formatRupees(totals.total)}</strong>
                </div>
                <button className="menu-checkout" onClick={() => setStep("review")}>
                  {t("Checkout")} <ChevronRight size={18} aria-hidden="true" />
                </button>
              </div>
            </aside>
          )}
        </section>
      )}

      {step === "review" && (
        <section className="page-transition mx-auto min-h-dvh max-w-5xl px-4 sm:px-5 py-6 sm:py-8">
          <button className="mb-4 sm:mb-6 flex w-fit items-center gap-2 rounded-md border border-amber-200 bg-white px-4 py-2 sm:px-5 font-bold" onClick={() => setStep("menu")}>
            <ChevronLeft size={20} />
            {t("Menu")}
          </button>
          <h1 className="mb-4 sm:mb-6 text-3xl sm:text-5xl font-bold">{t("Order Review")}</h1>
          <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
            <div className="space-y-3">
              {cart.map((line) => (
                <article key={line.lineId} className="rounded-lg border border-amber-200 bg-white p-4">
                  <div className="flex justify-between gap-4">
                    <div>
                      <h2 className="text-lg sm:text-2xl font-bold">{line.item.name}</h2>
                      <p className="text-sm sm:text-base text-steel">
                        {line.quantity} x {line.variantLabel ?? "Regular"}
                      </p>
                      {line.addons.length > 0 && <p className="text-sm sm:text-base text-steel">{line.addons.map((a) => a.label).join(", ")}</p>}
                      {line.removeIngredients.length > 0 && <p className="text-sm sm:text-base text-steel">{t("Remove")} {line.removeIngredients.join(", ")}</p>}
                    </div>
                    <strong className="text-lg sm:text-2xl">{formatRupees(getLineUnitPrice(line) * line.quantity)}</strong>
                  </div>
                </article>
              ))}
            </div>
            <aside className="rounded-lg border border-amber-200 bg-white p-5">
              <label className="mb-2 block text-lg font-bold" htmlFor="promo">
                Coupon
              </label>
              <input
                id="promo"
                className="mb-4 h-14 w-full rounded-md border border-amber-200 px-4 outline-none focus:border-ember"
                value={promoCode}
                onChange={(event) => setPromoCode(event.target.value.toUpperCase())}
                placeholder="WELCOME10"
              />
              {(paymentError || qrError) && <p className="mb-3 text-red-700" role="alert">{paymentError || qrError}</p>}
              <TotalsTable totals={totals} t={t} />
              <button
                className="mt-6 w-full rounded-md bg-ember px-5 py-3 text-xl font-bold text-white"
                disabled={(!preview && !quote) || !!issue || processing} onClick={confirmPayment}
              >
                {t("Continue to Payment")}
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
          if(expired || !cart.length){reset();setToast(expired?"QR expired":"Payment cancelled");return}
          setStep("review");
        }}
        onDemo={()=>{if(preview)completePayment({
          tokenNumber:1,total:estimated.total,
          items:cart.map((line,index)=>({id:index,name:line.item.name,quantity:line.quantity,unitPrice:getLineUnitPrice(line)}))
        })}}
      />}

      {step === "receipt" && createdOrder && (
        <section className="page-transition mx-auto flex min-h-dvh max-w-5xl flex-col items-center justify-center px-4 sm:px-5 py-8 text-center">
          <p className="text-xl sm:text-2xl font-bold text-steel">{preview ? "Test token" : t("Order Token")}</p>
          <h1 className="text-[80px] sm:text-[120px] font-bold leading-none text-ember">#{String(createdOrder.tokenNumber).padStart(3, "0")}</h1>
          <div className="mt-5 w-full max-w-2xl rounded-lg border border-amber-200 bg-white p-4 sm:p-5 text-left">
            {createdOrder.items.map((item) => (
              <div key={item.id} className="flex justify-between border-b border-amber-100 py-2 text-base sm:text-lg last:border-b-0">
                <span>
                  {item.quantity} x {item.name}
                </span>
                <strong>{formatRupees(item.unitPrice * item.quantity)}</strong>
              </div>
            ))}
            <div className="mt-4 flex justify-between text-2xl font-bold">
              <span>{t("Total")}</span>
              <span>{formatRupees(createdOrder.total)}</span>
            </div>
          </div>
          <p className="mt-6 text-3xl font-bold">{preview ? "Test checkout complete" : t("Estimated wait time: 8-12 minutes")}</p>
          <p className="mt-2 text-2xl text-steel">Thank you. Made fresh, served fast.</p>
          <p className="mt-6 rounded-full bg-white px-5 py-3 text-xl font-bold text-steel">
            Returning home in {receiptCountdown}s
          </p>
        </section>
      )}

      {selectedItem && <ItemDetailModal item={selectedItem} onClose={() => setSelectedItem(null)} onAdd={addLine} />}
      <CartDrawer
        open={cartOpen}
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
          if (cart.length) setStep("review");
        }}
        t={t}
      />
    </main>
  );
}
