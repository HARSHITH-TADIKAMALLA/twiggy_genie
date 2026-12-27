import crypto from "crypto";
import fs from "fs";
import path from "path";
import { CITY_CENTROIDS, normalizeAllergens, normalizeCity } from "./guardrails.ts";
import type {
  Cart,
  DietType,
  Dish,
  Order,
  OrderConfirmation,
  Restaurant,
  SessionRecord,
  StoredUser,
  UserProfile,
} from "./types.ts";

interface StoreData {
  users: Record<string, StoredUser>;
  sessions: Record<string, SessionRecord>;
  carts: Record<string, Cart>;
  confirmations: Record<string, OrderConfirmation>;
  orders: Record<string, Order>;
}

const DATA_DIR = path.resolve(process.cwd(), "data");
const DATASET_DIR = path.resolve(process.cwd(), "public/assets/aistudio");
const STORE_PATH = path.join(DATA_DIR, "store.json");

export const restaurants: Restaurant[] = JSON.parse(
  fs.readFileSync(path.join(DATASET_DIR, "restaurants_4b5456c2.json"), "utf8")
);
export const dishes: Dish[] = JSON.parse(
  fs.readFileSync(path.join(DATASET_DIR, "dishes_c83e1dea.json"), "utf8")
);

export const restaurantsById = new Map<string, Restaurant>(restaurants.map((r) => [r.id, r]));
export const dishesById = new Map<string, Dish>(dishes.map((d) => [d.id, d]));
export const dishesByRestaurantId = new Map<string, Dish[]>();

for (const dish of dishes) {
  const existing = dishesByRestaurantId.get(dish.restaurant_id);
  if (existing) {
    existing.push(dish);
  } else {
    dishesByRestaurantId.set(dish.restaurant_id, [dish]);
  }
}

let state: StoreData = {
  users: {},
  sessions: {},
  carts: {},
  confirmations: {},
  orders: {},
};

function loadStore(): void {
  if (!fs.existsSync(STORE_PATH)) return;
  try {
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    state = {
      users: parsed.users ?? {},
      sessions: parsed.sessions ?? {},
      carts: parsed.carts ?? {},
      confirmations: parsed.confirmations ?? {},
      orders: parsed.orders ?? {},
    };
  } catch (err) {
    console.error("Failed to read store.json, starting fresh:", err);
  }
}

let persistScheduled = false;
function persistStore(): void {
  if (persistScheduled) return;
  persistScheduled = true;
  queueMicrotask(() => {
    persistScheduled = false;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpPath = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(state), "utf8");
      fs.renameSync(tmpPath, STORE_PATH);
    } catch (err) {
      console.error("Failed to persist store.json:", err);
    }
  });
}

loadStore();

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const resolvedSalt = salt ?? crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, resolvedSalt, 64).toString("hex");
  return { hash, salt: resolvedSalt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, "hex");
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function toPublicUser(user: StoredUser): UserProfile {
  const { password_hash: _h, password_salt: _s, ...pub } = user;
  return pub;
}

export function findUserByEmail(email: string): StoredUser | undefined {
  const normalized = email.trim().toLowerCase();
  return Object.values(state.users).find((u) => u.email.toLowerCase() === normalized);
}

export function getUserById(userId: string): StoredUser | undefined {
  return state.users[userId];
}

export function createUser(input: {
  email: string;
  password?: string;
  name: string;
  address?: string;
  city?: string;
  diet?: DietType;
  allergens?: string[];
  budget?: number;
  is_eval?: boolean;
}): StoredUser {
  const id = `U_${crypto.randomBytes(6).toString("hex")}`;
  const city = normalizeCity(input.city);
  const centroid = CITY_CENTROIDS[city] ?? CITY_CENTROIDS.Bengaluru;
  const diet: DietType =
    input.diet === "veg" ||
    input.diet === "jain" ||
    input.diet === "eggetarian" ||
    input.diet === "nonveg"
      ? input.diet
      : "veg";
  const rawPass = input.password ?? crypto.randomBytes(24).toString("hex");
  const { hash, salt } = hashPassword(rawPass);

  const user: StoredUser = {
    id,
    email: input.email.trim().toLowerCase(),
    name: input.name.trim() || "Twiggy Diner",
    address: input.address?.trim() || centroid.defaultAddress,
    city,
    lat: centroid.lat,
    lng: centroid.lng,
    diet,
    allergens: normalizeAllergens(input.allergens),
    budget: Number.isFinite(input.budget) && (input.budget ?? 0) > 0 ? Math.round(input.budget!) : 500,
    is_eval: Boolean(input.is_eval),
    created_at: new Date().toISOString(),
    password_hash: hash,
    password_salt: salt,
  };

  state.users[id] = user;
  persistStore();
  return user;
}

export function updateUserProfile(
  userId: string,
  patch: Partial<Pick<UserProfile, "name" | "address" | "city" | "diet" | "allergens" | "budget">>
): StoredUser | null {
  const user = state.users[userId];
  if (!user) return null;

  if (typeof patch.name === "string" && patch.name.trim()) {
    user.name = patch.name.trim().slice(0, 80);
  }
  if (typeof patch.city === "string" && patch.city.trim()) {
    const city = normalizeCity(patch.city);
    const centroid = CITY_CENTROIDS[city] ?? CITY_CENTROIDS.Bengaluru;
    user.city = city;
    user.lat = centroid.lat;
    user.lng = centroid.lng;
    if (!patch.address) {
      user.address = centroid.defaultAddress;
    }
  }
  if (typeof patch.address === "string" && patch.address.trim()) {
    user.address = patch.address.trim().slice(0, 240);
  }
  if (
    patch.diet === "veg" ||
    patch.diet === "jain" ||
    patch.diet === "eggetarian" ||
    patch.diet === "nonveg"
  ) {
    user.diet = patch.diet;
  }
  if (Array.isArray(patch.allergens)) {
    user.allergens = normalizeAllergens(patch.allergens);
  }
  if (typeof patch.budget === "number" && Number.isFinite(patch.budget) && patch.budget >= 50) {
    user.budget = Math.min(50000, Math.round(patch.budget));
  }

  persistStore();
  return user;
}

export function createSessionToken(userId: string): string {
  const token = `twg_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = hashToken(token);
  state.sessions[tokenHash] = {
    token_hash: tokenHash,
    user_id: userId,
    created_at: new Date().toISOString(),
  };
  persistStore();
  return token;
}

export function resolveUserFromToken(token: string | undefined | null): UserProfile | null {
  if (!token) return null;
  const cleaned = token.startsWith("Bearer ") ? token.slice(7).trim() : token.trim();
  if (!cleaned) return null;
  const session = state.sessions[hashToken(cleaned)];
  if (!session) return null;
  const user = state.users[session.user_id];
  if (!user) return null;
  return toPublicUser(user);
}

export function revokeSessionToken(token: string): void {
  const cleaned = token.startsWith("Bearer ") ? token.slice(7).trim() : token.trim();
  if (!cleaned) return;
  delete state.sessions[hashToken(cleaned)];
  persistStore();
}

export function getCartRecord(userId: string): Cart {
  let cart = state.carts[userId];
  if (!cart) {
    cart = {
      user_id: userId,
      restaurant_id: null,
      restaurant_name: null,
      items: [],
      updated_at: new Date().toISOString(),
    };
    state.carts[userId] = cart;
  }
  return cart;
}

export function saveCartRecord(cart: Cart): void {
  cart.updated_at = new Date().toISOString();
  state.carts[cart.user_id] = cart;
  persistStore();
}

export function saveConfirmation(conf: OrderConfirmation): void {
  state.confirmations[conf.confirmation_id] = conf;
  persistStore();
}

export function getConfirmation(confirmationId: string): OrderConfirmation | undefined {
  return state.confirmations[confirmationId];
}

export function invalidateUserConfirmations(userId: string): void {
  for (const conf of Object.values(state.confirmations)) {
    if (conf.user_id === userId && !conf.used) {
      conf.used = true;
    }
  }
  persistStore();
}

export function saveOrder(order: Order): void {
  state.orders[order.order_id] = order;
  persistStore();
}

export function getOrder(orderId: string): Order | undefined {
  return state.orders[orderId];
}

export function listOrdersForUser(userId: string): Order[] {
  return Object.values(state.orders)
    .filter((o) => o.user_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function listActiveOrders(): Order[] {
  return Object.values(state.orders).filter(
    (o) =>
      o.status === "PLACED" ||
      o.status === "ACCEPTED" ||
      o.status === "PREPARING" ||
      o.status === "OUT_FOR_DELIVERY"
  );
}
