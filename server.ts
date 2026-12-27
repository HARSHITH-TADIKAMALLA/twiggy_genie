import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import { createServer as createViteServer } from "vite";
import { getTimeOfDayGreeting, resetUserChatHistory, runAgentTurn } from "./server/agent.ts";
import {
  addToCart,
  advanceOrderStatus,
  cancelOrder,
  clearCart,
  getMenu,
  getPreferenceMemory,
  getUserOrders,
  listAllRestaurants,
  placeOrder,
  previewOrder,
  subscribeOrderUpdates,
  trackOrder,
  updateCartItemQuantity,
  viewCart,
} from "./server/commerce.ts";
import {
  createSessionToken,
  createUser,
  findUserByEmail,
  listActiveOrders,
  resolveUserFromToken,
  revokeSessionToken,
  toPublicUser,
  updateUserProfile,
  verifyPassword,
} from "./server/db.ts";
import { CITY_CENTROIDS } from "./server/guardrails.ts";
import { MCP_TOOL_CATALOG, handleMcpHttpRequest } from "./server/mcp.ts";
import type { DietType, UserProfile } from "./server/types.ts";

declare global {
  namespace Express {
    interface Request {
      user?: UserProfile;
    }
  }
}

const PORT = Number(process.env.PORT ?? 3000);
const app = express();
app.set("trust proxy", true);
app.use(express.json({ limit: "1mb" }));

// Attach authenticated user from Authorization Bearer header
function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const user = resolveUserFromToken(authHeader);
  if (!user) {
    res.status(401).json({ error: "Authentication required. Provide Authorization: Bearer <token>." });
    return;
  }
  req.user = user;
  next();
}

function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const user = resolveUserFromToken(authHeader);
  if (user) req.user = user;
  next();
}

// ============================================================
// REQUIRED EVAL CONTRACT: POST /api/eval/token
// ============================================================
app.post("/api/eval/token", (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    diet?: DietType;
    allergens?: string[];
    city?: string;
    budget?: number;
    name?: string;
    address?: string;
  };

  const validDiets: DietType[] = ["veg", "jain", "eggetarian", "nonveg"];
  const diet: DietType = validDiets.includes(body.diet as DietType) ? (body.diet as DietType) : "veg";
  const allergens = Array.isArray(body.allergens)
    ? body.allergens.filter((a): a is string => typeof a === "string")
    : [];
  const city = typeof body.city === "string" ? body.city : "Bengaluru";
  const budget = typeof body.budget === "number" && Number.isFinite(body.budget) ? body.budget : 500;

  const user = createUser({
    email: `eval-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@twiggy.eval`,
    name: typeof body.name === "string" && body.name.trim() ? body.name.trim() : "Eval Diner",
    city,
    address: typeof body.address === "string" ? body.address : undefined,
    diet,
    allergens,
    budget,
    is_eval: true,
  });

  const token = createSessionToken(user.id);
  res.status(201).json({
    token,
    user: toPublicUser(user),
    mcp_endpoint: "/mcp",
  });
});

// ============================================================
// REMOTE MCP SERVER (Streamable HTTP, per-user Bearer auth)
// ============================================================
app.all("/mcp", async (req: Request, res: Response) => {
  const user = resolveUserFromToken(req.headers.authorization);
  if (!user) {
    res.status(401).json({
      jsonrpc: "2.0",
      error: { code: -32001, message: "Unauthorized: Bearer token required. Call POST /api/eval/token to create a test token." },
      id: null,
    });
    return;
  }

  try {
    await handleMcpHttpRequest(req, res, user);
  } catch (err) {
    console.error("MCP request error:", err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal MCP server error" },
        id: null,
      });
    }
  }
});

// Public metadata for MCP & eval inspection UI
app.get("/api/mcp/info", (_req: Request, res: Response) => {
  res.json({
    endpoint: "/mcp",
    transport: "Streamable HTTP",
    auth: "Authorization: Bearer <token>",
    token_contract: {
      method: "POST",
      path: "/api/eval/token",
      example_body: { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 },
    },
    tools: MCP_TOOL_CATALOG,
    cities: Object.keys(CITY_CENTROIDS),
  });
});

app.get("/api/eval/latest", (_req: Request, res: Response) => {
  const reportPath = path.resolve(process.cwd(), "data/eval_results.json");
  if (!fs.existsSync(reportPath)) {
    res.json({ ok: false, report: null });
    return;
  }
  try {
    const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
    res.json({ ok: true, report });
  } catch {
    res.json({ ok: false, report: null });
  }
});

// ============================================================
// AUTH & PROFILE ROUTES (M1)
// ============================================================
app.post("/api/auth/signup", (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    email?: string;
    password?: string;
    name?: string;
    address?: string;
    city?: string;
    diet?: DietType;
    allergens?: string[];
    budget?: number;
  };

  if (!body.email || !body.email.includes("@")) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (!body.password || body.password.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters." });
    return;
  }
  if (findUserByEmail(body.email)) {
    res.status(409).json({ error: "An account with this email already exists." });
    return;
  }

  const user = createUser({
    email: body.email,
    password: body.password,
    name: body.name || body.email.split("@")[0],
    address: body.address,
    city: body.city,
    diet: body.diet,
    allergens: body.allergens,
    budget: body.budget,
  });
  const token = createSessionToken(user.id);
  res.status(201).json({ token, user: toPublicUser(user) });
});

app.post("/api/auth/login", (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { email?: string; password?: string };
  if (!body.email || !body.password) {
    res.status(400).json({ error: "Email and password are required." });
    return;
  }
  const user = findUserByEmail(body.email);
  if (!user || !verifyPassword(body.password, user.password_hash, user.password_salt)) {
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }
  const token = createSessionToken(user.id);
  res.json({ token, user: toPublicUser(user) });
});

app.post("/api/auth/guest", (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { city?: string; diet?: DietType; allergens?: string[]; budget?: number };
  const user = createUser({
    email: `guest-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@twiggy.local`,
    name: "Guest Diner",
    city: body.city ?? "Bengaluru",
    diet: body.diet ?? "veg",
    allergens: body.allergens ?? ["peanut"],
    budget: body.budget ?? 500,
  });
  const token = createSessionToken(user.id);
  res.status(201).json({ token, user: toPublicUser(user) });
});

app.post("/api/auth/logout", (req: Request, res: Response) => {
  if (req.headers.authorization) {
    revokeSessionToken(req.headers.authorization);
  }
  res.json({ ok: true });
});

app.get("/api/profile", requireAuth, (req: Request, res: Response) => {
  res.json({
    user: req.user!,
    memory: getPreferenceMemory(req.user!),
  });
});

app.patch("/api/profile", requireAuth, (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<Pick<UserProfile, "name" | "address" | "city" | "diet" | "allergens" | "budget">>;
  const updated = updateUserProfile(req.user!.id, body);
  if (!updated) {
    res.status(404).json({ error: "User not found." });
    return;
  }
  res.json({ user: toPublicUser(updated) });
});

app.get("/api/suggestions", requireAuth, (req: Request, res: Response) => {
  const timeCtx = getTimeOfDayGreeting();
  const memory = getPreferenceMemory(req.user!);
  res.json({
    time_context: timeCtx,
    memory,
  });
});

// ============================================================
// COMMERCE API ROUTES (M2)
// ============================================================
app.get("/api/restaurants", optionalAuth, (req: Request, res: Response) => {
  const fallbackUser: UserProfile = req.user ?? {
    id: "public",
    email: "",
    name: "Guest",
    address: CITY_CENTROIDS.Bengaluru.defaultAddress,
    city: typeof req.query.city === "string" && req.query.city !== "ALL" ? req.query.city : "Bengaluru",
    lat: CITY_CENTROIDS.Bengaluru.lat,
    lng: CITY_CENTROIDS.Bengaluru.lng,
    diet: "nonveg",
    allergens: [],
    budget: 500,
    is_eval: false,
    created_at: "",
  };

  const allCities = req.query.all_cities === "true" || req.query.city === "ALL";
  const result = listAllRestaurants(fallbackUser, {
    all_cities: allCities,
    city: allCities ? undefined : typeof req.query.city === "string" ? req.query.city : fallbackUser.city,
    cuisine: typeof req.query.cuisine === "string" && req.query.cuisine !== "All" ? req.query.cuisine : undefined,
    query: typeof req.query.q === "string" ? req.query.q : undefined,
    veg_only: req.query.veg_only === "true",
    jain_only: req.query.jain_only === "true",
    open_only: req.query.open_only === "true",
    min_rating: req.query.min_rating ? Number(req.query.min_rating) : undefined,
    max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
    max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
    limit: req.query.limit ? Number(req.query.limit) : 120,
  });

  res.json(result);
});

app.get("/api/restaurants/:id/menu", optionalAuth, (req: Request, res: Response) => {
  const fallbackUser: UserProfile = req.user ?? {
    id: "public",
    email: "",
    name: "Guest",
    address: CITY_CENTROIDS.Bengaluru.defaultAddress,
    city: "Bengaluru",
    lat: CITY_CENTROIDS.Bengaluru.lat,
    lng: CITY_CENTROIDS.Bengaluru.lng,
    diet: "nonveg",
    allergens: [],
    budget: 500,
    is_eval: false,
    created_at: "",
  };

  const result = getMenu(fallbackUser, {
    restaurant_id: String(req.params.id),
    diet_safe_only: req.query.diet_safe_only === "true",
    max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
    max_spice: req.query.max_spice ? Number(req.query.max_spice) : undefined,
    query: typeof req.query.q === "string" ? req.query.q : undefined,
  });

  if (!result.ok) {
    res.status(404).json(result);
    return;
  }
  res.json(result);
});

app.get("/api/cart", requireAuth, (req: Request, res: Response) => {
  res.json(viewCart(req.user!));
});

app.post("/api/cart/items", requireAuth, (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    dish_id?: string;
    quantity?: number;
    replace_quantity?: boolean;
    clear_if_different_restaurant?: boolean;
  };
  if (!body.dish_id) {
    res.status(400).json({ error: "dish_id is required." });
    return;
  }
  const result = addToCart(req.user!, {
    dish_id: body.dish_id,
    quantity: body.quantity ?? 1,
    replace_quantity: body.replace_quantity,
    clear_if_different_restaurant: body.clear_if_different_restaurant,
  });
  res.status(result.ok ? 200 : 400).json(result);
});

app.patch("/api/cart/items/:dishId", requireAuth, (req: Request, res: Response) => {
  const quantity = Number((req.body ?? {}).quantity ?? 1);
  const result = updateCartItemQuantity(req.user!, String(req.params.dishId), quantity);
  res.status(result.ok ? 200 : 404).json(result);
});

app.delete("/api/cart/items/:dishId", requireAuth, (req: Request, res: Response) => {
  const result = updateCartItemQuantity(req.user!, String(req.params.dishId), 0);
  res.json(result);
});

app.delete("/api/cart", requireAuth, (req: Request, res: Response) => {
  res.json(clearCart(req.user!));
});

app.post("/api/orders/preview", requireAuth, (req: Request, res: Response) => {
  const result = previewOrder(req.user!);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post("/api/orders", requireAuth, (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { confirmation_id?: string; high_value_confirmed?: boolean };
  const result = placeOrder(req.user!, {
    confirmation_id: body.confirmation_id ?? "",
    high_value_confirmed: body.high_value_confirmed === true,
  });
  res.status(result.ok ? 201 : 400).json(result);
});

// Live SSE stream for order status updates (G3)
app.get("/api/orders/stream", requireAuth, (req: Request, res: Response) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  send("connected", { orders: getUserOrders(req.user!) });

  const unsubscribe = subscribeOrderUpdates(req.user!.id, (order) => {
    send("order_update", order);
  });

  const heartbeat = setInterval(() => {
    res.write(": ping\n\n");
  }, 20000);

  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

app.get("/api/orders", requireAuth, (req: Request, res: Response) => {
  res.json({
    orders: getUserOrders(req.user!),
    memory: getPreferenceMemory(req.user!),
  });
});

app.get("/api/orders/:orderId", requireAuth, (req: Request, res: Response) => {
  const result = trackOrder(req.user!, String(req.params.orderId));
  res.status(result.ok ? 200 : 404).json(result);
});

app.post("/api/orders/:orderId/cancel", requireAuth, (req: Request, res: Response) => {
  const reason = (req.body ?? {}).reason;
  const result = cancelOrder(req.user!, String(req.params.orderId), typeof reason === "string" ? reason : undefined);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post("/api/orders/:orderId/advance", requireAuth, (req: Request, res: Response) => {
  const updated = advanceOrderStatus(String(req.params.orderId), req.user!.id);
  if (!updated) {
    res.status(404).json({ error: "Order not found." });
    return;
  }
  res.json({ ok: true, order: updated });
});

// ============================================================
// GENIE STREAMING CHAT (M4, G1)
// ============================================================
app.post("/api/chat/reset", requireAuth, (req: Request, res: Response) => {
  resetUserChatHistory(req.user!.id);
  res.json({ ok: true });
});

app.post("/api/chat/stream", requireAuth, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { message?: string };
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    res.status(400).json({ error: "Message is required." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const sendEvent = (type: string, data: Record<string, unknown>) => {
    res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    await runAgentTurn(req.user!, message, {
      onEvent: (event) => {
        sendEvent(event.type, event.data);
      },
    });
  } catch (err) {
    sendEvent("error", {
      message: err instanceof Error ? err.message : "Failed to process chat turn.",
    });
  } finally {
    res.end();
  }
});

// Order-status background simulator: progresses active orders every 7s
setInterval(() => {
  const active = listActiveOrders();
  const now = Date.now();
  for (const order of active) {
    const lastMs = new Date(order.updated_at).getTime();
    if (now - lastMs >= 7000) {
      advanceOrderStatus(order.order_id);
    }
  }
}, 2500);

async function start(): Promise<void> {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Twiggy Genie server listening on http://localhost:${PORT}`);
    console.log(`MCP Streamable HTTP endpoint: http://localhost:${PORT}/mcp`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
