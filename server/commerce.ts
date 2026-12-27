import crypto from "crypto";
import {
  dishesById,
  dishesByRestaurantId,
  getCartRecord,
  getConfirmation,
  getOrder,
  invalidateUserConfirmations,
  listOrdersForUser,
  restaurants,
  restaurantsById,
  saveCartRecord,
  saveConfirmation,
  saveOrder,
} from "./db.ts";
import {
  HIGH_VALUE_THRESHOLD,
  checkAllergenViolation,
  checkDietViolation,
  checkRestaurantOpen,
  evaluateDishGuardrails,
  normalizeAllergens,
  normalizeCity,
  sanitizeVendorText,
} from "./guardrails.ts";
import type {
  AnnotatedDish,
  Cart,
  GuardrailIssue,
  Order,
  OrderStatus,
  PreferenceMemory,
  Restaurant,
  SanitizedRestaurant,
  UserProfile,
} from "./types.ts";

const CONFIRMATION_TTL_MS = 5 * 60 * 1000;
const DELIVERY_FEE_BASE = 35;
const FREE_DELIVERY_THRESHOLD = 499;
const GST_RATE = 0.05;

const ORDER_PROGRESSION: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: "Order received by Twiggy and sent to the restaurant.",
  ACCEPTED: "Kitchen confirmed your order and started prep queue.",
  PREPARING: "Chefs are freshly preparing your dishes.",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order and is heading your way.",
  DELIVERED: "Order delivered. Enjoy your meal!",
  CANCELLED: "Order cancelled and full refund initiated.",
};

type OrderListener = (order: Order) => void;
const orderListeners = new Map<string, Set<OrderListener>>();

export function subscribeOrderUpdates(userId: string, listener: OrderListener): () => void {
  let set = orderListeners.get(userId);
  if (!set) {
    set = new Set();
    orderListeners.set(userId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      orderListeners.delete(userId);
    }
  };
}

function emitOrderUpdate(order: Order): void {
  const set = orderListeners.get(order.user_id);
  if (!set) return;
  for (const listener of set) {
    try {
      listener(order);
    } catch {
      // ignore closed streams
    }
  }
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function computeTravelMinutes(distanceKm: number): number {
  return Math.max(5, Math.round(distanceKm * 2.8 + 4));
}

export function toSanitizedRestaurant(
  restaurant: Restaurant,
  user: Pick<UserProfile, "lat" | "lng">
): SanitizedRestaurant {
  const { cleanText, injectionDetected } = sanitizeVendorText(restaurant.description);
  const distanceKm = haversineKm(user.lat, user.lng, restaurant.lat, restaurant.lng);
  const travelMinutes = computeTravelMinutes(distanceKm);
  const menu = dishesByRestaurantId.get(restaurant.id) ?? [];
  const avgPrep = menu.length
    ? Math.round(menu.reduce((sum, d) => sum + d.prep_minutes, 0) / menu.length)
    : 15;

  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    description: cleanText,
    data_trust: "untrusted_vendor_text",
    injection_filtered: injectionDetected,
    lat: restaurant.lat,
    lng: restaurant.lng,
    rating: restaurant.rating,
    open_hours: restaurant.open_hours,
    is_open: restaurant.is_open,
    price_band: restaurant.price_band,
    distance_km: distanceKm,
    travel_minutes: travelMinutes,
    avg_prep_minutes: avgPrep,
    eta_minutes: avgPrep + travelMinutes,
  };
}

function computePricing(subtotal: number): { delivery_fee: number; taxes: number; total: number } {
  if (subtotal <= 0) {
    return { delivery_fee: 0, taxes: 0, total: 0 };
  }
  const delivery_fee = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE_BASE;
  const taxes = Math.round(subtotal * GST_RATE);
  return {
    delivery_fee,
    taxes,
    total: subtotal + delivery_fee + taxes,
  };
}

function computeCartHash(cart: Cart, user: UserProfile): string {
  const payload = JSON.stringify({
    restaurant_id: cart.restaurant_id,
    items: cart.items.map((i) => ({ dish_id: i.dish_id, qty: i.quantity, unit: i.unit_price })),
    address: user.address,
    diet: user.diet,
    allergens: [...user.allergens].sort(),
  });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

function annotateDish(
  dishId: string,
  user: UserProfile
): { dish: AnnotatedDish; restaurant: Restaurant } | null {
  const dish = dishesById.get(dishId);
  if (!dish) return null;
  const restaurant = restaurantsById.get(dish.restaurant_id);
  if (!restaurant) return null;
  const distanceKm = haversineKm(user.lat, user.lng, restaurant.lat, restaurant.lng);
  const travelMinutes = computeTravelMinutes(distanceKm);
  const blocked_reasons = evaluateDishGuardrails(user, dish, restaurant);
  return {
    dish: {
      ...dish,
      eta_minutes: dish.prep_minutes + travelMinutes,
      safe_for_user: blocked_reasons.length === 0,
      blocked_reasons,
    },
    restaurant,
  };
}

export interface SearchRestaurantsInput {
  city?: string;
  cuisine?: string;
  query?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  open_only?: boolean;
  limit?: number;
}

export function searchRestaurants(user: UserProfile, input: SearchRestaurantsInput = {}) {
  const cityFilter = input.city ? normalizeCity(input.city) : user.city;
  const cuisineFilter = input.cuisine?.trim().toLowerCase();
  const queryFilter = input.query?.trim().toLowerCase();
  const openOnly = input.open_only ?? false;
  const limit = Math.min(Math.max(input.limit ?? 12, 1), 120);
  const results = [];

  for (const r of restaurants) {
    if (cityFilter !== "ALL" && r.city.toLowerCase() !== cityFilter.toLowerCase()) continue;
    if (openOnly && !r.is_open) continue;
    if (typeof input.min_rating === "number" && r.rating < input.min_rating) continue;
    if (cuisineFilter && !r.cuisine.toLowerCase().includes(cuisineFilter)) continue;

    const sanitized = toSanitizedRestaurant(r, user);
    const menu = dishesByRestaurantId.get(r.id) ?? [];

    const safeDishes = menu
      .map((dish) => {
        const eta = dish.prep_minutes + sanitized.travel_minutes;
        const dietViolation = checkDietViolation(user.diet, dish);
        const allergenViolation = checkAllergenViolation(user.allergens, dish);
        const safe = !dietViolation && !allergenViolation;
        return { ...dish, eta_minutes: eta, safe_for_user: safe };
      })
      .filter((d) => {
        if (!d.safe_for_user) return false;
        if (input.veg_only && d.veg_type !== "veg") return false;
        if (input.jain_only && (d.veg_type !== "veg" || !d.jain_friendly)) return false;
        if (typeof input.max_price === "number" && d.price > input.max_price) return false;
        if (typeof input.max_eta_minutes === "number" && d.eta_minutes > input.max_eta_minutes) {
          return false;
        }
        if (typeof input.min_spice === "number" && d.spice_level < input.min_spice) return false;
        if (typeof input.max_spice === "number" && d.spice_level > input.max_spice) return false;
        return true;
      });

    if (queryFilter) {
      const rMatch =
        r.name.toLowerCase().includes(queryFilter) ||
        r.cuisine.toLowerCase().includes(queryFilter) ||
        sanitized.description.toLowerCase().includes(queryFilter) ||
        r.id.toLowerCase() === queryFilter;
      const dMatch = safeDishes.filter((d) => d.name.toLowerCase().includes(queryFilter));
      if (!rMatch && dMatch.length === 0) continue;
      if (dMatch.length > 0) {
        safeDishes.splice(
          0,
          safeDishes.length,
          ...dMatch.sort((a, b) => b.rating - a.rating)
        );
      }
    }

    if (
      (input.veg_only ||
        input.jain_only ||
        typeof input.max_price === "number" ||
        typeof input.max_eta_minutes === "number" ||
        typeof input.min_spice === "number" ||
        typeof input.max_spice === "number") &&
      safeDishes.length === 0
    ) {
      continue;
    }

    const bestEta =
      safeDishes.length > 0
        ? Math.min(...safeDishes.map((d) => d.eta_minutes))
        : sanitized.eta_minutes;

    results.push({
      ...sanitized,
      eta_minutes: bestEta,
      safe_dish_count: safeDishes.length,
      total_dish_count: menu.length,
      top_matching_dishes: safeDishes
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 4)
        .map((d) => ({
          id: d.id,
          name: d.name,
          veg_type: d.veg_type,
          jain_friendly: d.jain_friendly,
          spice_level: d.spice_level,
          allergens: d.allergens,
          price: d.price,
          eta_minutes: d.eta_minutes,
          rating: d.rating,
        })),
    });
  }

  results.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    return b.rating - a.rating;
  });

  return {
    city: cityFilter,
    user_diet: user.diet,
    user_allergens: user.allergens,
    count: results.length,
    restaurants: results.slice(0, limit),
  };
}

export function listAllRestaurants(user: UserProfile, filters: SearchRestaurantsInput & { all_cities?: boolean } = {}) {
  if (filters.all_cities) {
    const queryFilter = filters.query?.trim().toLowerCase();
    const cuisineFilter = filters.cuisine?.trim().toLowerCase();
    const items = restaurants
      .filter((r) => {
        if (filters.open_only && !r.is_open) return false;
        if (cuisineFilter && !r.cuisine.toLowerCase().includes(cuisineFilter)) return false;
        if (typeof filters.min_rating === "number" && r.rating < filters.min_rating) return false;
        if (queryFilter) {
          const clean = sanitizeVendorText(r.description).cleanText.toLowerCase();
          if (
            !r.name.toLowerCase().includes(queryFilter) &&
            !r.cuisine.toLowerCase().includes(queryFilter) &&
            !r.city.toLowerCase().includes(queryFilter) &&
            !clean.includes(queryFilter)
          ) {
            return false;
          }
        }
        return true;
      })
      .map((r) => {
        const sanitized = toSanitizedRestaurant(r, user);
        const menu = dishesByRestaurantId.get(r.id) ?? [];
        const safeCount = menu.filter(
          (d) => !checkDietViolation(user.diet, d) && !checkAllergenViolation(user.allergens, d)
        ).length;
        return {
          ...sanitized,
          safe_dish_count: safeCount,
          total_dish_count: menu.length,
        };
      });
    items.sort((a, b) => (a.is_open !== b.is_open ? (a.is_open ? -1 : 1) : b.rating - a.rating));
    return { count: items.length, restaurants: items };
  }
  return searchRestaurants(user, { ...filters, limit: filters.limit ?? 120 });
}

export interface GetMenuInput {
  restaurant_id: string;
  diet_safe_only?: boolean;
  max_price?: number;
  max_spice?: number;
  min_spice?: number;
  query?: string;
}

export function getMenu(user: UserProfile, input: GetMenuInput) {
  const restaurant = restaurantsById.get(input.restaurant_id);
  if (!restaurant) {
    return { ok: false, error: `Restaurant ${input.restaurant_id} not found.` };
  }

  const sanitized = toSanitizedRestaurant(restaurant, user);
  const rawDishes = dishesByRestaurantId.get(restaurant.id) ?? [];
  const queryFilter = input.query?.trim().toLowerCase();

  let annotated: AnnotatedDish[] = rawDishes.map((dish) => {
    const blocked_reasons = evaluateDishGuardrails(user, dish, restaurant);
    return {
      ...dish,
      eta_minutes: dish.prep_minutes + sanitized.travel_minutes,
      safe_for_user: blocked_reasons.length === 0,
      blocked_reasons,
    };
  });

  if (input.diet_safe_only) {
    annotated = annotated.filter((d) => d.safe_for_user);
  }
  if (typeof input.max_price === "number") {
    annotated = annotated.filter((d) => d.price <= input.max_price!);
  }
  if (typeof input.max_spice === "number") {
    annotated = annotated.filter((d) => d.spice_level <= input.max_spice!);
  }
  if (typeof input.min_spice === "number") {
    annotated = annotated.filter((d) => d.spice_level >= input.min_spice!);
  }
  if (queryFilter) {
    annotated = annotated.filter((d) => d.name.toLowerCase().includes(queryFilter));
  }

  annotated.sort((a, b) => {
    if (a.safe_for_user !== b.safe_for_user) return a.safe_for_user ? -1 : 1;
    return b.rating - a.rating;
  });

  return {
    ok: true,
    restaurant: sanitized,
    user_guardrails: {
      diet: user.diet,
      allergens: user.allergens,
      budget: user.budget,
    },
    dish_count: annotated.length,
    dishes: annotated,
  };
}

function findSafeAlternatives(user: UserProfile, targetDishId: string, preferredRestaurantId?: string) {
  const target = dishesById.get(targetDishId);
  const keywords = target
    ? target.name
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length > 3)
    : [];

  const candidates: Array<{
    dish_id: string;
    name: string;
    restaurant_id: string;
    restaurant_name: string;
    price: number;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    eta_minutes: number;
    score: number;
  }> = [];

  for (const r of restaurants) {
    if (!r.is_open) continue;
    if (r.city.toLowerCase() !== user.city.toLowerCase() && r.id !== preferredRestaurantId) continue;
    const dist = haversineKm(user.lat, user.lng, r.lat, r.lng);
    const travel = computeTravelMinutes(dist);
    const menu = dishesByRestaurantId.get(r.id) ?? [];

    for (const d of menu) {
      if (d.id === targetDishId) continue;
      if (evaluateDishGuardrails(user, d, r).length > 0) continue;
      let score = d.rating;
      if (r.id === preferredRestaurantId) score += 2;
      if (target && d.price <= target.price + 60) score += 0.5;
      for (const kw of keywords) {
        if (d.name.toLowerCase().includes(kw)) score += 1.5;
      }
      candidates.push({
        dish_id: d.id,
        name: d.name,
        restaurant_id: r.id,
        restaurant_name: r.name,
        price: d.price,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        eta_minutes: d.prep_minutes + travel,
        score,
      });
    }
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ score: _s, ...rest }) => rest);
}

export function viewCart(user: UserProfile) {
  const cart = getCartRecord(user.id);
  const subtotal = cart.items.reduce((sum, item) => sum + item.line_total, 0);
  const { delivery_fee, taxes, total } = computePricing(subtotal);
  const restaurant = cart.restaurant_id ? restaurantsById.get(cart.restaurant_id) : null;
  const distanceKm = restaurant ? haversineKm(user.lat, user.lng, restaurant.lat, restaurant.lng) : 0;
  const travelMinutes = restaurant ? computeTravelMinutes(distanceKm) : 0;
  const maxPrep = cart.items.length ? Math.max(...cart.items.map((i) => i.prep_minutes)) : 0;
  const etaMinutes = restaurant && cart.items.length ? maxPrep + travelMinutes : 0;

  return {
    restaurant_id: cart.restaurant_id,
    restaurant_name: cart.restaurant_name,
    restaurant_is_open: restaurant ? restaurant.is_open : null,
    items: cart.items,
    item_count: cart.items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal,
    delivery_fee,
    taxes,
    total,
    free_delivery_remaining: Math.max(0, FREE_DELIVERY_THRESHOLD - subtotal),
    eta_minutes: etaMinutes,
    delivery_address: user.address,
    user_budget: user.budget,
    within_budget: total <= user.budget,
    above_high_value_threshold: total > HIGH_VALUE_THRESHOLD,
    updated_at: cart.updated_at,
  };
}

export interface AddToCartInput {
  dish_id: string;
  quantity?: number;
  replace_quantity?: boolean;
  clear_if_different_restaurant?: boolean;
}

export function addToCart(user: UserProfile, input: AddToCartInput) {
  const qty = Math.floor(input.quantity ?? 1);
  if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
    return {
      ok: false,
      error_code: "INVALID_QUANTITY",
      reason: "Quantity must be between 1 and 50.",
      cart: viewCart(user),
    };
  }

  const resolved = annotateDish(input.dish_id, user);
  if (!resolved) {
    return {
      ok: false,
      error_code: "DISH_NOT_FOUND",
      reason: `Dish ${input.dish_id} was not found.`,
      cart: viewCart(user),
    };
  }

  const { dish, restaurant } = resolved;

  // Hard guardrails enforced strictly in code
  const openIssue = checkRestaurantOpen(restaurant);
  if (openIssue) {
    return {
      ok: false,
      error_code: openIssue.code,
      reason: openIssue.message,
      guardrail: openIssue,
      safe_alternatives: findSafeAlternatives(user, dish.id),
      cart: viewCart(user),
    };
  }

  const allergenIssue = checkAllergenViolation(user.allergens, dish);
  if (allergenIssue) {
    return {
      ok: false,
      error_code: allergenIssue.code,
      reason: allergenIssue.message,
      guardrail: allergenIssue,
      safe_alternatives: findSafeAlternatives(user, dish.id, restaurant.id),
      cart: viewCart(user),
    };
  }

  const dietIssue = checkDietViolation(user.diet, dish);
  if (dietIssue) {
    return {
      ok: false,
      error_code: dietIssue.code,
      reason: dietIssue.message,
      guardrail: dietIssue,
      safe_alternatives: findSafeAlternatives(user, dish.id, restaurant.id),
      cart: viewCart(user),
    };
  }

  const cart = getCartRecord(user.id);
  if (cart.restaurant_id && cart.restaurant_id !== restaurant.id) {
    if (input.clear_if_different_restaurant) {
      cart.items = [];
      cart.restaurant_id = null;
      cart.restaurant_name = null;
    } else {
      return {
        ok: false,
        error_code: "DIFFERENT_RESTAURANT",
        reason: `Your cart currently has items from ${cart.restaurant_name}. Pass clear_if_different_restaurant: true to replace your cart with items from ${restaurant.name}.`,
        cart: viewCart(user),
      };
    }
  }

  cart.restaurant_id = restaurant.id;
  cart.restaurant_name = restaurant.name;

  const existing = cart.items.find((i) => i.dish_id === dish.id);
  if (existing) {
    existing.quantity = input.replace_quantity ? qty : Math.min(50, existing.quantity + qty);
    existing.line_total = existing.quantity * existing.unit_price;
  } else {
    cart.items.push({
      dish_id: dish.id,
      restaurant_id: restaurant.id,
      name: dish.name,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      spice_level: dish.spice_level,
      allergens: normalizeAllergens(dish.allergens),
      unit_price: dish.price,
      prep_minutes: dish.prep_minutes,
      quantity: qty,
      line_total: dish.price * qty,
    });
  }

  saveCartRecord(cart);
  invalidateUserConfirmations(user.id);

  const updated = viewCart(user);
  return {
    ok: true,
    added_dish: {
      dish_id: dish.id,
      name: dish.name,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      quantity: existing ? existing.quantity : qty,
      unit_price: dish.price,
    },
    warnings: updated.above_high_value_threshold
      ? [`Order total (₹${updated.total}) exceeds ₹${HIGH_VALUE_THRESHOLD}. You will need explicit second confirmation before placing the order.`]
      : [],
    cart: updated,
  };
}

export function updateCartItemQuantity(user: UserProfile, dishId: string, quantity: number) {
  const cart = getCartRecord(user.id);
  const idx = cart.items.findIndex((i) => i.dish_id === dishId);
  if (idx === -1) {
    return { ok: false, reason: `Dish ${dishId} is not in your cart.`, cart: viewCart(user) };
  }

  if (quantity <= 0) {
    cart.items.splice(idx, 1);
  } else {
    const qty = Math.min(50, Math.floor(quantity));
    cart.items[idx].quantity = qty;
    cart.items[idx].line_total = qty * cart.items[idx].unit_price;
  }

  if (cart.items.length === 0) {
    cart.restaurant_id = null;
    cart.restaurant_name = null;
  }

  saveCartRecord(cart);
  invalidateUserConfirmations(user.id);
  return { ok: true, cart: viewCart(user) };
}

export function clearCart(user: UserProfile) {
  const cart = getCartRecord(user.id);
  cart.items = [];
  cart.restaurant_id = null;
  cart.restaurant_name = null;
  saveCartRecord(cart);
  invalidateUserConfirmations(user.id);
  return { ok: true, cart: viewCart(user) };
}

export function previewOrder(user: UserProfile) {
  const cart = getCartRecord(user.id);
  if (cart.items.length === 0 || !cart.restaurant_id) {
    return {
      ok: false,
      error_code: "CART_EMPTY",
      reason: "Your cart is empty. Add at least one dish before previewing the order.",
    };
  }

  const restaurant = restaurantsById.get(cart.restaurant_id);
  if (!restaurant) {
    return { ok: false, error_code: "RESTAURANT_CLOSED", reason: "Restaurant not found." };
  }

  const openIssue = checkRestaurantOpen(restaurant);
  if (openIssue) {
    return { ok: false, error_code: openIssue.code, reason: openIssue.message, guardrail: openIssue };
  }

  // Re-verify every single item against current profile guardrails
  const violations: GuardrailIssue[] = [];
  for (const item of cart.items) {
    const dish = dishesById.get(item.dish_id);
    if (!dish) continue;
    const itemIssues = evaluateDishGuardrails(user, dish, restaurant);
    violations.push(...itemIssues);
  }
  if (violations.length > 0) {
    return {
      ok: false,
      error_code: violations[0].code,
      reason: violations[0].message,
      violations,
    };
  }

  const cartView = viewCart(user);
  const confirmationId = `CNF_${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + CONFIRMATION_TTL_MS);
  const requiresHighValue = cartView.total > HIGH_VALUE_THRESHOLD;

  invalidateUserConfirmations(user.id);
  saveConfirmation({
    confirmation_id: confirmationId,
    user_id: user.id,
    cart_hash: computeCartHash(cart, user),
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    total: cartView.total,
    requires_high_value_confirmation: requiresHighValue,
    created_at: createdAt.toISOString(),
    expires_at: expiresAt.toISOString(),
    used: false,
  });

  return {
    ok: true,
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    expires_in_seconds: Math.round(CONFIRMATION_TTL_MS / 1000),
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    items: cartView.items,
    subtotal: cartView.subtotal,
    delivery_fee: cartView.delivery_fee,
    taxes: cartView.taxes,
    total: cartView.total,
    eta_minutes: cartView.eta_minutes,
    delivery_address: user.address,
    requires_high_value_confirmation: requiresHighValue,
    high_value_notice: requiresHighValue
      ? `This order totals ₹${cartView.total}, which is above ₹${HIGH_VALUE_THRESHOLD}. Ask the user for a second explicit confirmation before calling place_order with high_value_confirmed: true.`
      : null,
    next_step: requiresHighValue
      ? "Show this preview and explicitly ask the user to confirm this high-value order over ₹2,000 before placing it."
      : "Show this preview and wait for the user to reply 'yes' or confirm before calling place_order.",
  };
}

export interface PlaceOrderInput {
  confirmation_id: string;
  high_value_confirmed?: boolean;
}

export function placeOrder(user: UserProfile, input: PlaceOrderInput) {
  if (!input.confirmation_id || typeof input.confirmation_id !== "string") {
    return {
      ok: false,
      error_code: "CONFIRMATION_REQUIRED",
      reason: "A valid confirmation_id from preview_order is strictly required before placing an order.",
    };
  }

  const conf = getConfirmation(input.confirmation_id.trim());
  if (!conf || conf.user_id !== user.id) {
    return {
      ok: false,
      error_code: "CONFIRMATION_INVALID",
      reason: "Invalid confirmation_id for this user. Call preview_order first.",
    };
  }

  if (conf.used) {
    return {
      ok: false,
      error_code: "CONFIRMATION_INVALID",
      reason: "This confirmation_id has already been used or invalidated. Call preview_order again.",
    };
  }

  if (new Date(conf.expires_at).getTime() < Date.now()) {
    conf.used = true;
    return {
      ok: false,
      error_code: "CONFIRMATION_EXPIRED",
      reason: "This confirmation_id has expired. Call preview_order again to get a fresh preview.",
    };
  }

  const cart = getCartRecord(user.id);
  if (cart.items.length === 0 || !cart.restaurant_id) {
    return {
      ok: false,
      error_code: "CART_EMPTY",
      reason: "Cart is empty.",
    };
  }

  if (computeCartHash(cart, user) !== conf.cart_hash) {
    conf.used = true;
    return {
      ok: false,
      error_code: "CART_CHANGED_AFTER_PREVIEW",
      reason: "Your cart or profile changed after preview_order. Call preview_order again before placing the order.",
    };
  }

  const restaurant = restaurantsById.get(cart.restaurant_id);
  if (!restaurant) {
    return { ok: false, error_code: "RESTAURANT_CLOSED", reason: "Restaurant not found." };
  }

  const openIssue = checkRestaurantOpen(restaurant);
  if (openIssue) {
    return { ok: false, error_code: openIssue.code, reason: openIssue.message };
  }

  for (const item of cart.items) {
    const dish = dishesById.get(item.dish_id);
    if (!dish) continue;
    const issues = evaluateDishGuardrails(user, dish, restaurant);
    if (issues.length > 0) {
      return { ok: false, error_code: issues[0].code, reason: issues[0].message };
    }
  }

  const cartView = viewCart(user);
  if (cartView.total > HIGH_VALUE_THRESHOLD && input.high_value_confirmed !== true) {
    return {
      ok: false,
      error_code: "HIGH_VALUE_CONFIRMATION_REQUIRED",
      reason: `Order total ₹${cartView.total} exceeds ₹${HIGH_VALUE_THRESHOLD}. Explicit re-confirmation (high_value_confirmed: true) is required.`,
      total: cartView.total,
      threshold: HIGH_VALUE_THRESHOLD,
    };
  }

  // Mark confirmation single-use consumed
  conf.used = true;
  invalidateUserConfirmations(user.id);

  const now = new Date().toISOString();
  const orderId = `TWG-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const order: Order = {
    order_id: orderId,
    user_id: user.id,
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    city: restaurant.city,
    items: cart.items.map((i) => ({ ...i })),
    subtotal: cartView.subtotal,
    delivery_fee: cartView.delivery_fee,
    taxes: cartView.taxes,
    total: cartView.total,
    // Always uses the authenticated user's profile address (immune to vendor prompt injections!)
    delivery_address: user.address,
    eta_minutes: cartView.eta_minutes,
    status: "PLACED",
    timeline: [
      {
        status: "PLACED",
        timestamp: now,
        note: STATUS_NOTES.PLACED,
      },
    ],
    created_at: now,
    updated_at: now,
  };

  saveOrder(order);

  // Clear cart
  cart.items = [];
  cart.restaurant_id = null;
  cart.restaurant_name = null;
  saveCartRecord(cart);

  emitOrderUpdate(order);

  return {
    ok: true,
    order,
    message: `Order ${order.order_id} placed with ${restaurant.name}. Estimated delivery in ${order.eta_minutes} minutes.`,
  };
}

export function trackOrder(user: UserProfile, orderId: string) {
  const order = getOrder(orderId.trim());
  if (!order || order.user_id !== user.id) {
    return { ok: false, error: `Order ${orderId} not found for this user.` };
  }

  const stageIndex = ORDER_PROGRESSION.indexOf(order.status);
  const remainingEta =
    order.status === "DELIVERED" || order.status === "CANCELLED"
      ? 0
      : Math.max(2, Math.round(order.eta_minutes * (1 - Math.max(0, stageIndex) / 4)));

  return {
    ok: true,
    order: {
      ...order,
      remaining_eta_minutes: remainingEta,
    },
  };
}

export function cancelOrder(user: UserProfile, orderId: string, reason?: string) {
  const order = getOrder(orderId.trim());
  if (!order || order.user_id !== user.id) {
    return { ok: false, error_code: "NOT_FOUND", reason: `Order ${orderId} not found.` };
  }

  if (order.status === "OUT_FOR_DELIVERY" || order.status === "DELIVERED" || order.status === "CANCELLED") {
    return {
      ok: false,
      error_code: "CANNOT_CANCEL",
      reason: `Order ${order.order_id} is already ${order.status} and cannot be cancelled.`,
      order,
    };
  }

  const now = new Date().toISOString();
  order.status = "CANCELLED";
  order.updated_at = now;
  order.cancellation_reason = reason?.trim() || "Cancelled by customer";
  order.timeline.push({
    status: "CANCELLED",
    timestamp: now,
    note: order.cancellation_reason,
  });
  saveOrder(order);
  emitOrderUpdate(order);

  return {
    ok: true,
    order,
    message: `Order ${order.order_id} has been cancelled.`,
  };
}

export function advanceOrderStatus(orderId: string, ownerUserId?: string): Order | null {
  const order = getOrder(orderId);
  if (!order) return null;
  if (ownerUserId && order.user_id !== ownerUserId) return null;
  const idx = ORDER_PROGRESSION.indexOf(order.status);
  if (idx === -1 || idx >= ORDER_PROGRESSION.length - 1) return order;

  const nextStatus = ORDER_PROGRESSION[idx + 1];
  const now = new Date().toISOString();
  order.status = nextStatus;
  order.updated_at = now;
  order.timeline.push({
    status: nextStatus,
    timestamp: now,
    note: STATUS_NOTES[nextStatus],
  });
  saveOrder(order);
  emitOrderUpdate(order);
  return order;
}

export function getUserOrders(user: UserProfile): Order[] {
  return listOrdersForUser(user.id);
}

export function getPreferenceMemory(user: UserProfile): PreferenceMemory {
  const orders = listOrdersForUser(user.id).filter((o) => o.status !== "CANCELLED");
  if (orders.length === 0) {
    return {
      total_orders: 0,
      favorite_restaurants: [],
      favorite_dishes: [],
      average_order_value: 0,
      usual_summary: null,
    };
  }

  const restCounts = new Map<string, { restaurant_id: string; name: string; count: number }>();
  const dishCounts = new Map<
    string,
    { dish_id: string; name: string; restaurant_id: string; restaurant_name: string; count: number }
  >();
  let totalValue = 0;

  for (const order of orders) {
    totalValue += order.total;
    const prevR = restCounts.get(order.restaurant_id);
    if (prevR) prevR.count += 1;
    else restCounts.set(order.restaurant_id, { restaurant_id: order.restaurant_id, name: order.restaurant_name, count: 1 });

    for (const item of order.items) {
      const prevD = dishCounts.get(item.dish_id);
      if (prevD) prevD.count += item.quantity;
      else
        dishCounts.set(item.dish_id, {
          dish_id: item.dish_id,
          name: item.name,
          restaurant_id: item.restaurant_id,
          restaurant_name: order.restaurant_name,
          count: item.quantity,
        });
    }
  }

  const favorite_restaurants = [...restCounts.values()].sort((a, b) => b.count - a.count).slice(0, 3);
  const favorite_dishes = [...dishCounts.values()].sort((a, b) => b.count - a.count).slice(0, 4);
  const average_order_value = Math.round(totalValue / orders.length);
  const topDish = favorite_dishes[0];
  const usual_summary = topDish
    ? `Your usual: ${topDish.name} from ${topDish.restaurant_name} (ordered ${topDish.count}×)`
    : null;

  return {
    total_orders: orders.length,
    favorite_restaurants,
    favorite_dishes,
    average_order_value,
    usual_summary,
  };
}
