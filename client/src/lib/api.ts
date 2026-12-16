import { ROLES } from "@food/shared";
import type {
  AnalyticsSummaryDto,
  CategoryDto,
  MenuItemDto,
  OrderDto,
  OrderStatus,
  OrderType,
  PaymentMethod,
  Role
} from "@food/shared";

import { appPath } from "./appPath";

const configuredOrigin = window.FOOD_API_ORIGIN?.trim().replace(/\/+$/, "");
const useSiteProxy = import.meta.env.PROD && !configuredOrigin && !import.meta.env.VITE_API_URL;
export const API_URL = configuredOrigin
  ? configuredOrigin + "/api"
  : import.meta.env.VITE_API_URL || (useSiteProxy ? appPath("api") : "http://localhost:4000/api");
export const SOCKET_URL = configuredOrigin || import.meta.env.VITE_SOCKET_URL || new URL(API_URL, window.location.origin).origin;
export const SOCKET_PATH = useSiteProxy && !import.meta.env.VITE_SOCKET_URL ? appPath("socket.io") : "/socket.io";

export function photoUrl(src: string) {
  return src.startsWith("/menu/photos/") ? API_URL + src : src;
}

async function verifyFoodService() {
  const response = await fetch(API_URL + "/health", { cache: "no-store", redirect: "error" });
  const health = await response.json().catch(() => null);
  if (!response.ok || !health?.ok || health.service !== "food-kiosk-api") {
    throw new Error("Food API unavailable. Check the Food Kiosk backend connection.");
  }
}

export type AuthUser = {
  id: number;
  email: string;
  name: string;
  role: Role;
};

function isFoodUser(user: unknown): user is AuthUser {
  if (!user || typeof user !== "object") return false;
  const account = user as Partial<AuthUser>;
  return Number.isSafeInteger(account.id) && typeof account.email === "string" &&
    typeof account.name === "string" && ROLES.some(role => role === account.role);
}

function validSession(token: unknown, user: unknown) {
  if (typeof token !== "string" || !token.trim() || !isFoodUser(user)) {
    throw new Error("Food API returned an incomplete sign-in response. Check the backend connection.");
  }
  return { token, user };
}

export type OrderInput = {
  orderType: OrderType;
  paymentMethod: "upi";
  notes?: string;
  promoCode?: string;
  items: Array<{
    menuItemId: number;
    quantity: number;
    variantId?: number;
    addonIds: number[];
    removeIngredients: string[];
    spiceLevel: "mild" | "medium" | "hot";
    specialInstructions?: string;
  }>;
};

type RequestOptions = RequestInit & { token?: string };

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) headers.set("Content-Type", "application/json");
  if (options.token) headers.set("Authorization", `Bearer ${options.token}`);

  const client = new URLSearchParams(location.search).get("client");
  if(options.token && client) headers.set("x-client-id",client);
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers
  });

  if (response.status === 401 && options.token && options.token === getStoredToken()) {
    clearAuth();
    window.location.replace(appPath("admin"));
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (body.issues?.length) {
      const issue = body.issues[0];
      throw new Error([issue.path?.join(" · "), issue.message].filter(Boolean).join(" — "));
    }
    throw new Error(body.message ?? `Request failed with ${response.status}`);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const api = {
  health: () => request<{ ok: boolean }>("/health"),
  categories: (id:string) => request<{ categories: CategoryDto[]; brand?:{kioskHeading:string|null;kioskDescription:string|null} }>("/menu/categories?restaurantId="+encodeURIComponent(id)),
  items: (params = "") => request<{ items: MenuItemDto[] }>(`/menu/items${params}`),
  readyTokens: () =>
    request<{ tokens: Array<{ id: number; tokenNumber: number; status: OrderStatus; updatedAt: string }> }>(
      "/kds/ready"+location.search
    ),
  async login(email: string, password: string) {
    await verifyFoodService();
    const result = await request<{ token?: unknown; user?: unknown }>("/auth/login", {
      method: "POST",
      redirect: "error",
      body: JSON.stringify({ email, password })
    });
    return validSession(result?.token, result?.user);
  },
  async me(token: string) {
    await verifyFoodService();
    const result = await request<{ user?: unknown }>("/auth/me", { token, redirect: "error" });
    return validSession(token, result?.user);
  },
  adminSummary: (token: string,params="") =>
    request<{ summary: AnalyticsSummaryDto }>("/admin/analytics/summary"+params, { token }),
  adminOrders: (token: string, params = "") =>
    request<{ orders: OrderDto[] }>(`/admin/orders${params}`, { token }),
  updateOrderStatus: (token: string, orderId: number, status: OrderStatus, override = false) =>
    request<{ order: OrderDto }>(`/admin/orders/${orderId}/status`, {
      method: "PUT",
      token,
      body: JSON.stringify({ status, override })
    }),
  adminMenuItems: (token: string) => request<{ items: MenuItemDto[] }>("/admin/menu/items", { token }),
  adminCategories: (token: string) => request<{ categories: CategoryDto[]; restaurantId: string }>("/admin/menu/categories", { token }),
  createMenuItem: (token: string, body: Record<string, unknown>) =>
    request<{ item: MenuItemDto }>("/admin/menu/items", {
      method: "POST",
      token,
      body: JSON.stringify(body)
    }),
  updateMenuItem: (token: string, itemId: number, body: Partial<MenuItemDto>) =>
    request<{ item: MenuItemDto }>(`/admin/menu/items/${itemId}`, {
      method: "PUT",
      token,
      body: JSON.stringify(body)
    }),
  promos: (token: string) =>
    request<{ promos: Array<Record<string, unknown>> }>("/admin/promos", { token }),
  createPromo: (token: string, body: Record<string, unknown>) =>
    request<{ promo: Record<string, unknown> }>("/admin/promos", {
      method: "POST",
      token,
      body: JSON.stringify(body)
    }),
  staff: (token: string) => request<{ staff: AuthUser[] }>("/admin/staff", { token }),
  createStaff: (token: string, body: Record<string, unknown>) =>
    request<{ staff: AuthUser }>("/admin/staff", {
      method: "POST",
      token,
      body: JSON.stringify(body)
    }),
  settings: (token: string) => request<{ settings: Record<string, unknown> }>("/admin/settings", { token }),
  activity: (token: string) =>
    request<{ activity: Array<Record<string, unknown>> }>("/admin/activity", { token })
};

export function getStoredToken() {
  const token = window.localStorage.getItem("food-kiosk-token");
  // Older builds could store a token from another app alongside an undefined user.
  if (token && (token === "undefined" || token === "null" || !getStoredUser())) {
    clearAuth();
    return null;
  }
  return token;
}

export function storeAuth(token: string, user: AuthUser) {
  window.localStorage.setItem("food-kiosk-token", token);
  window.localStorage.setItem("food-kiosk-user", JSON.stringify(user));
}

export function clearAuth() {
  window.localStorage.removeItem("food-kiosk-token");
  window.localStorage.removeItem("food-kiosk-user");
}

export function getStoredUser(): AuthUser | null {
  const raw = window.localStorage.getItem("food-kiosk-user");
  if (!raw) return null;
  try {
    const user: unknown = JSON.parse(raw);
    return isFoodUser(user) ? user : null;
  } catch {
    return null;
  }
}
