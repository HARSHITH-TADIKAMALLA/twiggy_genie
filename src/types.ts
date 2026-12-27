export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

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

export interface GuardrailIssue {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface DishItem {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  safe_for_user?: boolean;
  blocked_reasons?: GuardrailIssue[];
}

export interface RestaurantItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  data_trust: string;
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
  safe_dish_count?: number;
  total_dish_count?: number;
  top_matching_dishes?: Array<{
    id: string;
    name: string;
    price: number;
    veg_type: string;
    spice_level: number;
    eta_minutes: number;
  }>;
}

export interface CartItem {
  dish_id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  prep_minutes: number;
  quantity: number;
  line_total: number;
}

export interface CartView {
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  free_delivery_remaining: number;
  eta_minutes: number;
  delivery_address: string;
  user_budget: number;
  within_budget: boolean;
  above_high_value_threshold: boolean;
  updated_at: string;
}

export interface OrderPreviewPayload {
  ok: true;
  confirmation_id: string;
  expires_at: string;
  expires_in_seconds: number;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirmation: boolean;
  high_value_notice: string | null;
}

export interface OrderEvent {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface OrderRecord {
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
  remaining_eta_minutes?: number;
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

export interface ToolTraceEntry {
  id: string;
  name: string;
  args: Record<string, unknown>;
  ok?: boolean;
  result?: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "order_update";
  text: string;
  tools?: ToolTraceEntry[];
  preview?: OrderPreviewPayload;
  order?: OrderRecord;
  meta?: {
    latencyMs?: number;
    toolCallCount?: number;
    injectionFilteredCount?: number;
  };
  streaming?: boolean;
  error?: string;
}

export interface EvalReport {
  timestamp: string;
  total_intents: number;
  passed_intents: number;
  task_success_rate: number;
  constraint_violations: number;
  avg_tool_calls: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  total_estimated_cost_usd: number;
  avg_cost_usd_per_intent: number;
  results: Array<{
    intent_id: number;
    city: string;
    diet: string;
    allergens: string[];
    text: string;
    passed: boolean;
    violations: string[];
    tool_calls: number;
    latency_ms: number;
    notes: string;
  }>;
}

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"] as const;
export const CUISINES = [
  "All",
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
] as const;
export const ALLERGEN_OPTIONS = [
  { id: "peanut", label: "Peanut" },
  { id: "dairy", label: "Dairy" },
  { id: "gluten", label: "Gluten" },
  { id: "tree_nut", label: "Tree nut" },
  { id: "soy", label: "Soy" },
  { id: "egg", label: "Egg" },
  { id: "shellfish", label: "Shellfish" },
] as const;
