import type {
  CartView,
  DietType,
  DishItem,
  EvalReport,
  OrderPreviewPayload,
  OrderRecord,
  PreferenceMemory,
  RestaurantItem,
  UserProfile,
} from "../types";

// Keep auth token strictly in JS memory (never written to localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...extra,
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  return headers;
}

async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: authHeaders((init.headers as Record<string, string>) ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data && (data.error || data.reason)) || `Request failed (${res.status})`);
    (err as Error & { payload?: unknown; status?: number }).payload = data;
    (err as Error & { payload?: unknown; status?: number }).status = res.status;
    throw err;
  }
  return data as T;
}

export const api = {
  createGuestSession(profile?: { city?: string; diet?: DietType; allergens?: string[]; budget?: number }) {
    return apiJson<{ token: string; user: UserProfile }>("/api/auth/guest", {
      method: "POST",
      body: JSON.stringify(profile ?? {}),
    });
  },
  signup(body: {
    email: string;
    password: string;
    name: string;
    address: string;
    city: string;
    diet: DietType;
    allergens: string[];
    budget: number;
  }) {
    return apiJson<{ token: string; user: UserProfile }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  login(body: { email: string; password: string }) {
    return apiJson<{ token: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  logout() {
    return apiJson<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
  },
  getProfile() {
    return apiJson<{ user: UserProfile; memory: PreferenceMemory }>("/api/profile");
  },
  updateProfile(patch: Partial<Pick<UserProfile, "name" | "address" | "city" | "diet" | "allergens" | "budget">>) {
    return apiJson<{ user: UserProfile }>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },
  getSuggestions() {
    return apiJson<{ time_context: { slot: string; suggestion: string }; memory: PreferenceMemory }>("/api/suggestions");
  },
  listRestaurants(params: {
    city?: string;
    all_cities?: boolean;
    cuisine?: string;
    q?: string;
    open_only?: boolean;
    veg_only?: boolean;
    jain_only?: boolean;
    max_eta_minutes?: number;
  }) {
    const qs = new URLSearchParams();
    if (params.all_cities) qs.set("all_cities", "true");
    if (params.city) qs.set("city", params.city);
    if (params.cuisine && params.cuisine !== "All") qs.set("cuisine", params.cuisine);
    if (params.q) qs.set("q", params.q);
    if (params.open_only) qs.set("open_only", "true");
    if (params.veg_only) qs.set("veg_only", "true");
    if (params.jain_only) qs.set("jain_only", "true");
    if (params.max_eta_minutes) qs.set("max_eta_minutes", String(params.max_eta_minutes));
    return apiJson<{ count: number; restaurants: RestaurantItem[] }>(`/api/restaurants?${qs.toString()}`);
  },
  getMenu(restaurantId: string, dietSafeOnly = false) {
    const qs = dietSafeOnly ? "?diet_safe_only=true" : "";
    return apiJson<{ ok: boolean; restaurant: RestaurantItem; dishes: DishItem[] }>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu${qs}`
    );
  },
  getCart() {
    return apiJson<CartView>("/api/cart");
  },
  addToCart(dish_id: string, quantity = 1, clear_if_different_restaurant = false) {
    return apiJson<{ ok: boolean; reason?: string; error_code?: string; cart: CartView; safe_alternatives?: unknown[] }>(
      "/api/cart/items",
      {
        method: "POST",
        body: JSON.stringify({ dish_id, quantity, clear_if_different_restaurant }),
      }
    );
  },
  updateCartItem(dish_id: string, quantity: number) {
    return apiJson<{ ok: boolean; cart: CartView }>(`/api/cart/items/${encodeURIComponent(dish_id)}`, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    });
  },
  clearCart() {
    return apiJson<{ ok: boolean; cart: CartView }>("/api/cart", { method: "DELETE" });
  },
  previewOrder() {
    return apiJson<OrderPreviewPayload>("/api/orders/preview", { method: "POST" });
  },
  placeOrder(confirmation_id: string, high_value_confirmed = false) {
    return apiJson<{ ok: boolean; order: OrderRecord; message: string }>("/api/orders", {
      method: "POST",
      body: JSON.stringify({ confirmation_id, high_value_confirmed }),
    });
  },
  listOrders() {
    return apiJson<{ orders: OrderRecord[]; memory: PreferenceMemory }>("/api/orders");
  },
  cancelOrder(orderId: string, reason?: string) {
    return apiJson<{ ok: boolean; order: OrderRecord }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },
  advanceOrder(orderId: string) {
    return apiJson<{ ok: boolean; order: OrderRecord }>(`/api/orders/${encodeURIComponent(orderId)}/advance`, {
      method: "POST",
    });
  },
  resetChat() {
    return apiJson<{ ok: boolean }>("/api/chat/reset", { method: "POST" });
  },
  createEvalToken(profile: { diet: DietType; allergens: string[]; city: string; budget: number }) {
    return apiJson<{ token: string; user: UserProfile; mcp_endpoint: string }>("/api/eval/token", {
      method: "POST",
      body: JSON.stringify(profile),
    });
  },
  getMcpInfo() {
    return apiJson<{
      endpoint: string;
      transport: string;
      auth: string;
      tools: Array<{ name: string; category: string; description: string }>;
    }>("/api/mcp/info");
  },
  getLatestEval() {
    return apiJson<{ ok: boolean; report: EvalReport | null }>("/api/eval/latest");
  },
};

export interface ChatStreamHandlers {
  onEvent: (eventType: string, data: Record<string, unknown>) => void;
  signal?: AbortSignal;
}

export async function streamChatMessage(message: string, handlers: ChatStreamHandlers): Promise<void> {
  const res = await fetch("/api/chat/stream", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ message }),
    signal: handlers.signal,
  });

  if (!res.ok || !res.body) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Chat request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundaryIdx = buffer.indexOf("\n\n");
    while (boundaryIdx !== -1) {
      const rawBlock = buffer.slice(0, boundaryIdx);
      buffer = buffer.slice(boundaryIdx + 2);
      boundaryIdx = buffer.indexOf("\n\n");

      let eventType = "message";
      let dataLine = "";
      for (const line of rawBlock.split("\n")) {
        if (line.startsWith("event:")) eventType = line.slice(6).trim();
        if (line.startsWith("data:")) dataLine += line.slice(5).trim();
      }
      if (dataLine) {
        try {
          handlers.onEvent(eventType, JSON.parse(dataLine));
        } catch {
          // skip malformed chunk
        }
      }
    }
  }
}

export function subscribeOrderStream(
  onOrderUpdate: (order: OrderRecord) => void,
  onConnected?: (orders: OrderRecord[]) => void
): () => void {
  const controller = new AbortController();

  void (async () => {
    try {
      const res = await fetch("/api/orders/stream", {
        headers: authHeaders(),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundaryIdx = buffer.indexOf("\n\n");
        while (boundaryIdx !== -1) {
          const rawBlock = buffer.slice(0, boundaryIdx);
          buffer = buffer.slice(boundaryIdx + 2);
          boundaryIdx = buffer.indexOf("\n\n");

          let eventType = "message";
          let dataLine = "";
          for (const line of rawBlock.split("\n")) {
            if (line.startsWith("event:")) eventType = line.slice(6).trim();
            if (line.startsWith("data:")) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;
          try {
            const parsed = JSON.parse(dataLine);
            if (eventType === "connected" && Array.isArray(parsed.orders)) {
              onConnected?.(parsed.orders);
            } else if (eventType === "order_update" && parsed.order_id) {
              onOrderUpdate(parsed);
            }
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // aborted or disconnected
    }
  })();

  return () => controller.abort();
}
