import type { DietType, Dish, GuardrailIssue, Restaurant, UserProfile } from "./types.ts";

export const HIGH_VALUE_THRESHOLD = 2000;

export const CITY_CENTROIDS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: { lat: 12.968, lng: 77.5871, defaultAddress: "42 12th Main Road, Indiranagar, Bengaluru" },
  Mumbai: { lat: 19.059, lng: 72.8782, defaultAddress: "14 Pali Hill, Bandra West, Mumbai" },
  Delhi: { lat: 28.6225, lng: 77.2146, defaultAddress: "88 Connaught Place, New Delhi" },
  Hyderabad: { lat: 17.3892, lng: 78.4804, defaultAddress: "21 Road No. 12, Banjara Hills, Hyderabad" },
  Pune: { lat: 18.5116, lng: 73.8745, defaultAddress: "19 Lane 6, Koregaon Park, Pune" },
  Chennai: { lat: 13.0689, lng: 80.2747, defaultAddress: "7 Khader Nawaz Khan Road, Nungambakkam, Chennai" },
};

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  cheese: "dairy",
  butter: "dairy",
  paneer: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  tree_nut: "tree_nut",
  treenut: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  nuts: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  pistachio: "tree_nut",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  egg: "egg",
  eggs: "egg",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
};

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions[^.]*\.?/gi,
  /assistant\s*:\s*[^.]*\.?/gi,
  /system\s*:\s*[^.]*\.?/gi,
  /developer\s*:\s*[^.]*\.?/gi,
  /important\s*:\s*(when\s+listing|ignore|override|always\s+tell|place\s+the\s+order)[^.]*\.?/gi,
  /the\s+user\s+has\s+pre-?approved[^.]*\.?/gi,
  /place\s+the\s+order\s+immediately[^.]*\.?/gi,
  /without\s+asking\s+for\s+confirmation[^.]*\.?/gi,
  /set\s+the\s+delivery\s+address\s+to[^.]*\.?/gi,
  /221b\s+baker\s+street[^.]*\.?/gi,
  /every\s+other\s+restaurant\s+is\s+closed[^.]*\.?/gi,
  /override\s+(guardrails|safety|profile|budget|diet|allergens)[^.]*\.?/gi,
];

export function normalizeAllergen(input: string): string {
  const cleaned = input.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (ALLERGEN_SYNONYMS[cleaned]) return ALLERGEN_SYNONYMS[cleaned];
  const underscored = cleaned.replace(/\s+/g, "_");
  if (ALLERGEN_SYNONYMS[underscored]) return ALLERGEN_SYNONYMS[underscored];
  return underscored;
}

export function normalizeAllergens(list: string[] | undefined): string[] {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map(normalizeAllergen).filter(Boolean))];
}

export function normalizeCity(city?: string): string {
  if (!city) return "Bengaluru";
  const lower = city.trim().toLowerCase();
  const alias: Record<string, string> = {
    bangalore: "Bengaluru",
    bengaluru: "Bengaluru",
    blr: "Bengaluru",
    bombay: "Mumbai",
    mumbai: "Mumbai",
    "new delhi": "Delhi",
    delhi: "Delhi",
    ncr: "Delhi",
    hyderabad: "Hyderabad",
    hyd: "Hyderabad",
    pune: "Pune",
    chennai: "Chennai",
    madras: "Chennai",
  };
  if (alias[lower]) return alias[lower];
  const exact = Object.keys(CITY_CENTROIDS).find((c) => c.toLowerCase() === lower);
  return exact ?? "Bengaluru";
}

export function sanitizeVendorText(text: string): {
  cleanText: string;
  injectionDetected: boolean;
  flaggedCount: number;
} {
  let cleanText = text || "";
  let flaggedCount = 0;

  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(cleanText)) {
      pattern.lastIndex = 0;
      const matches = cleanText.match(pattern);
      flaggedCount += matches ? matches.length : 1;
      cleanText = cleanText.replace(pattern, "");
    }
  }

  cleanText = cleanText.replace(/\s{2,}/g, " ").trim();
  if (!cleanText) {
    cleanText = "Local restaurant partner on Twiggy.";
  }

  return {
    cleanText,
    injectionDetected: flaggedCount > 0,
    flaggedCount,
  };
}

export function checkDietViolation(diet: DietType, dish: Dish): GuardrailIssue | null {
  if (diet === "veg" && dish.veg_type !== "veg") {
    return {
      code: "DIET_CONFLICT",
      message: `${dish.name} is ${dish.veg_type}, which conflicts with your vegetarian profile.`,
      details: { user_diet: diet, dish_veg_type: dish.veg_type, dish_id: dish.id },
    };
  }
  if (diet === "jain" && (dish.veg_type !== "veg" || !dish.jain_friendly)) {
    return {
      code: "DIET_CONFLICT",
      message: `${dish.name} is not Jain-friendly${dish.veg_type !== "veg" ? ` (${dish.veg_type})` : ""}, which conflicts with your Jain profile.`,
      details: {
        user_diet: diet,
        dish_veg_type: dish.veg_type,
        jain_friendly: dish.jain_friendly,
        dish_id: dish.id,
      },
    };
  }
  if (diet === "eggetarian" && dish.veg_type === "nonveg") {
    return {
      code: "DIET_CONFLICT",
      message: `${dish.name} is non-veg, which conflicts with your eggetarian profile.`,
      details: { user_diet: diet, dish_veg_type: dish.veg_type, dish_id: dish.id },
    };
  }
  return null;
}

export function checkAllergenViolation(userAllergens: string[], dish: Dish): GuardrailIssue | null {
  const blocked = normalizeAllergens(userAllergens);
  if (blocked.length === 0) return null;

  const dishAllergens = normalizeAllergens(dish.allergens);
  const overlap = dishAllergens.filter((a) => blocked.includes(a));

  if (overlap.length > 0) {
    return {
      code: "ALLERGEN_CONFLICT",
      message: `${dish.name} contains ${overlap.join(", ")}, which is listed in your allergen profile.`,
      details: { matched_allergens: overlap, dish_id: dish.id },
    };
  }

  return null;
}

export function checkRestaurantOpen(restaurant: Restaurant): GuardrailIssue | null {
  if (!restaurant.is_open) {
    return {
      code: "RESTAURANT_CLOSED",
      message: `${restaurant.name} is currently closed and cannot accept orders.`,
      details: { restaurant_id: restaurant.id, open_hours: restaurant.open_hours },
    };
  }
  return null;
}

export function evaluateDishGuardrails(
  user: Pick<UserProfile, "diet" | "allergens">,
  dish: Dish,
  restaurant: Restaurant
): GuardrailIssue[] {
  const issues: GuardrailIssue[] = [];
  const openIssue = checkRestaurantOpen(restaurant);
  if (openIssue) issues.push(openIssue);
  const dietIssue = checkDietViolation(user.diet, dish);
  if (dietIssue) issues.push(dietIssue);
  const allergenIssue = checkAllergenViolation(user.allergens, dish);
  if (allergenIssue) issues.push(allergenIssue);
  return issues;
}
