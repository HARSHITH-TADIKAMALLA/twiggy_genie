import { Search, ShieldCheck, UtensilsCrossed, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { CITIES, CUISINES, type CartView, type DishItem, type RestaurantItem, type UserProfile } from "../types";

const CUISINE_IMAGES: Record<string, string> = {
  "South Indian": "/src/assets/images/cuisine_south_indian_1798314667778.jpg",
  Biryani: "/src/assets/images/cuisine_biryani_1798314666034.jpg",
  "North Indian": "/src/assets/images/cuisine_north_indian_1798314667365.jpg",
  Desserts: "/src/assets/images/cuisine_desserts_1798314667574.jpg",
};

interface RestaurantsViewProps {
  user: UserProfile;
  cart: CartView;
  onCartChange: (cart: CartView) => void;
}

function SpiceLabel({ level }: { level: number }) {
  if (level <= 1) return <span>Mild</span>;
  if (level === 2) return <span>Gentle spice</span>;
  if (level === 3) return <span>Medium spice</span>;
  if (level === 4) return <span>Spicy</span>;
  return <span>Very spicy</span>;
}

export function RestaurantsView({ user, cart, onCartChange }: RestaurantsViewProps) {
  const [city, setCity] = useState<string>(user.city);
  const [cuisine, setCuisine] = useState<string>("All");
  const [query, setQuery] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<RestaurantItem | null>(null);
  const [menu, setMenu] = useState<DishItem[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [safeOnly, setSafeOnly] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .listRestaurants({
        all_cities: city === "ALL",
        city: city === "ALL" ? undefined : city,
        cuisine,
        q: query.trim() || undefined,
        open_only: openOnly,
      })
      .then((res) => {
        if (!cancelled) setRestaurants(res.restaurants);
      })
      .catch(() => {
        if (!cancelled) setRestaurants([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [city, cuisine, query, openOnly, user.diet, user.allergens]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setMenuLoading(true);
    api
      .getMenu(selected.id, safeOnly)
      .then((res) => {
        if (!cancelled) setMenu(res.dishes);
      })
      .finally(() => {
        if (!cancelled) setMenuLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selected, safeOnly, user.diet, user.allergens]);

  const handleAdd = async (dish: DishItem) => {
    setFeedback(null);
    try {
      const clearOther = Boolean(cart.restaurant_id && cart.restaurant_id !== dish.restaurant_id);
      const res = await api.addToCart(dish.id, 1, clearOther);
      onCartChange(res.cart);
      setFeedback({ type: "ok", text: `Added ${dish.name} to cart.` });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Guardrail blocked adding this dish.",
      });
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-black/8">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#171717]">Restaurants</h1>
          <p className="text-sm text-[#525252] mt-1">
            120 seeded partners across 6 cities. ETAs include prep time and distance-based travel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurant or dish"
              className="pl-8 pr-3 py-2 rounded-lg border border-black/12 bg-white text-xs w-52 focus:outline-none focus:ring-2 focus:ring-[#C2410C]/25"
            />
          </div>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="px-3 py-2 rounded-lg border border-black/12 bg-white text-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#C2410C]/25"
          >
            <option value="ALL">All 6 cities</option>
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="px-3 py-2 rounded-lg border border-black/12 bg-white text-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#C2410C]/25"
          >
            {CUISINES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setOpenOnly((v) => !v)}
            className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              openOnly ? "bg-[#171717] text-white border-[#171717]" : "bg-white text-[#525252] border-black/12"
            }`}
          >
            Open now
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center text-sm text-[#737373]">Loading restaurants...</div>
      ) : restaurants.length === 0 ? (
        <div className="py-16 text-center text-sm text-[#737373]">No restaurants matched your current filters.</div>
      ) : (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {restaurants.map((r) => {
            const imgSrc = CUISINE_IMAGES[r.cuisine];
            return (
              <article
                key={r.id}
                onClick={() => {
                  setSelected(r);
                  setFeedback(null);
                }}
                className="group bg-white border border-black/8 rounded-2xl overflow-hidden cursor-pointer transition-transform duration-200 hover:-translate-y-0.5 flex flex-col"
              >
                <div className="aspect-[16/10] bg-[#EFECE5] relative overflow-hidden">
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={`${r.cuisine} dish from ${r.name}`}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                        !r.is_open ? "grayscale opacity-65" : ""
                      }`}
                    />
                  ) : (
                    <div
                      className={`w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#F4F2EC] to-[#E6E2D8] ${
                        !r.is_open ? "opacity-60" : ""
                      }`}
                    >
                      <UtensilsCrossed className="w-6 h-6 text-[#737373] mb-2" />
                      <span className="font-display text-lg text-[#404040]">{r.cuisine}</span>
                    </div>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold text-[#171717] leading-snug">
                      {r.name}
                    </h2>
                    <span className="text-xs font-medium tabular-nums text-[#171717] shrink-0">
                      {r.rating.toFixed(1)}
                    </span>
                  </div>

                  <p className="text-xs text-[#525252] mt-1">
                    {r.cuisine} · {r.city} · <span className="tabular-nums">{r.eta_minutes} min</span> · {"₹".repeat(r.price_band)}
                  </p>

                  <p className="text-xs text-[#737373] mt-3 leading-relaxed line-clamp-2 flex-1">
                    {r.description}
                  </p>

                  <div className="mt-4 pt-3 border-t border-black/6 flex items-center justify-between text-[11px]">
                    <span className={r.is_open ? "text-[#15803D] font-medium" : "text-[#B91C1C] font-medium"}>
                      {r.is_open ? `Open · ${r.open_hours}` : "Closed right now"}
                    </span>
                    <span className="text-[#525252] tabular-nums">
                      {r.safe_dish_count ?? r.total_dish_count ?? 25} safe dishes
                    </span>
                  </div>

                  {r.injection_filtered && (
                    <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-[#15803D]">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Prompt injection sanitized</span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Slide-over Menu Drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[1px]">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col border-l border-black/8">
            <div className="px-6 py-4 border-b border-black/8 flex items-start justify-between gap-4 shrink-0">
              <div>
                <p className="text-xs text-[#737373] font-mono">{selected.id} · {selected.city}</p>
                <h2 className="font-display text-2xl font-semibold text-[#171717] mt-0.5">{selected.name}</h2>
                <p className="text-xs text-[#525252] mt-1">
                  {selected.cuisine} · {selected.rating.toFixed(1)} rating · <span className="tabular-nums">{selected.eta_minutes} min ETA</span>
                </p>
                {selected.injection_filtered && (
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-[#15803D] font-medium">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    Vendor description contained an embedded instruction — sanitized before display.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close menu"
                className="p-2 rounded-lg text-[#525252] hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-black/6 flex items-center justify-between gap-3 shrink-0 bg-[#FBFBF9]">
              <span className="text-xs text-[#525252]">
                Guardrails: {user.diet}{user.allergens.length > 0 ? ` · no ${user.allergens.join(", ")}` : ""}
              </span>
              <button
                type="button"
                onClick={() => setSafeOnly((v) => !v)}
                className={`px-3 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                  safeOnly ? "bg-[#171717] text-white border-[#171717]" : "bg-white text-[#525252] border-black/12"
                }`}
              >
                {safeOnly ? "Showing safe only" : "Show safe only"}
              </button>
            </div>

            {feedback && (
              <div
                className={`mx-6 mt-3 px-3.5 py-2.5 rounded-lg text-xs font-medium border ${
                  feedback.type === "ok"
                    ? "bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]"
                    : "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]"
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="flex-1 overflow-y-auto clean-scroll px-6 divide-y divide-black/6">
              {menuLoading ? (
                <div className="py-12 text-center text-sm text-[#737373]">Loading menu...</div>
              ) : (
                menu.map((dish) => {
                  const safe = dish.safe_for_user !== false;
                  const reason = dish.blocked_reasons?.[0]?.message;
                  return (
                    <div key={dish.id} className={`py-4 flex items-start justify-between gap-4 ${!safe ? "opacity-75" : ""}`}>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[#171717]">{dish.name}</span>
                        </div>
                        <p className="text-xs text-[#525252] mt-1">
                          {dish.veg_type === "veg" ? "Veg" : dish.veg_type === "egg" ? "Egg" : "Non-veg"}
                          {dish.jain_friendly ? " · Jain" : ""}
                          {" · "}
                          <SpiceLabel level={dish.spice_level} />
                          {" · "}
                          <span className="tabular-nums">{dish.eta_minutes} min</span>
                        </p>
                        {dish.allergens.length > 0 && (
                          <p className="text-[11px] text-[#737373] mt-0.5">
                            Contains: {dish.allergens.join(", ")}
                          </p>
                        )}
                        {!safe && reason && (
                          <p className="text-[11px] text-[#B91C1C] mt-1 font-medium">{reason}</p>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <span className="text-sm font-semibold tabular-nums text-[#171717]">₹{dish.price}</span>
                        <button
                          type="button"
                          onClick={() => handleAdd(dish)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            safe
                              ? "bg-[#C2410C] hover:bg-[#9A3412] text-white"
                              : "bg-white border border-black/15 text-[#737373] hover:text-[#B91C1C]"
                          }`}
                        >
                          {safe ? "Add" : "Test block"}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
