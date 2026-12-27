export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

export type VegType = "veg" | "egg" | "nonveg";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface SanitizedRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  data_trust: "untrusted_vendor_text";
  injection_filtered: boolean;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  avg_prep_minutes: number;
  eta_minutes: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface GuardrailIssue {
  code:
    | "DIET_CONFLICT"
    | "ALLERGEN_CONFLICT"
    | "RESTAURANT_CLOSED"
    | "HIGH_VALUE_CONFIRMATION_REQUIRED"
    | "CONFIRMATION_REQUIRED"
    | "CONFIRMATION_INVALID"
    | "CONFIRMATION_EXPIRED"
    | "CART_CHANGED_AFTER_PREVIEW"
    | "CART_EMPTY"
    | "DIFFERENT_RESTAURANT"
    | "CANNOT_CANCEL";
  message: string;
  details?: Record<string, unknown>;
}

export interface AnnotatedDish extends Dish {
  eta_minutes: number;
  safe_for_user: boolean;
  blocked_reasons: GuardrailIssue[];
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  budget: number;
  is_eval: boolean;
  created_at: string;
}

export interface StoredUser extends UserProfile {
  password_hash: string;
  password_salt: string;
}

export interface SessionRecord {
  token_hash: string;
  user_id: string;
  created_at: string;
}

export interface CartItem {
  dish_id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  prep_minutes: number;
  quantity: number;
  line_total: number;
}

export interface Cart {
  user_id: string;
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: CartItem[];
  updated_at: string;
}

export interface OrderConfirmation {
  confirmation_id: string;
  user_id: string;
  cart_hash: string;
  restaurant_id: string;
  restaurant_name: string;
  total: number;
  requires_high_value_confirmation: boolean;
  created_at: string;
  expires_at: string;
  used: boolean;
}

export interface OrderEvent {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface Order {
  order_id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  status: OrderStatus;
  timeline: OrderEvent[];
  created_at: string;
  updated_at: string;
  cancellation_reason?: string;
}

export interface PreferenceMemory {
  total_orders: number;
  favorite_restaurants: Array<{ restaurant_id: string; name: string; count: number }>;
  favorite_dishes: Array<{ dish_id: string; name: string; restaurant_id: string; restaurant_name: string; count: number }>;
  average_order_value: number;
  usual_summary: string | null;
}
