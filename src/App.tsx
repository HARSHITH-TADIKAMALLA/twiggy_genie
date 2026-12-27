import { useCallback, useEffect, useRef, useState } from "react";
import { AuthProfileModal } from "./components/AuthProfileModal";
import { GenieChatView } from "./components/GenieChatView";
import { McpEvalsView } from "./components/McpEvalsView";
import { OrdersView } from "./components/OrdersView";
import { RestaurantsView } from "./components/RestaurantsView";
import { api, setAuthToken, streamChatMessage, subscribeOrderStream } from "./lib/api";
import type {
  CartView,
  ChatMessage,
  OrderPreviewPayload,
  OrderRecord,
  PreferenceMemory,
  ToolTraceEntry,
  UserProfile,
} from "./types";

type TabId = "genie" | "restaurants" | "orders" | "mcp";

const EMPTY_CART: CartView = {
  restaurant_id: null,
  restaurant_name: null,
  restaurant_is_open: null,
  items: [],
  item_count: 0,
  subtotal: 0,
  delivery_fee: 0,
  taxes: 0,
  total: 0,
  free_delivery_remaining: 499,
  eta_minutes: 0,
  delivery_address: "",
  user_budget: 500,
  within_budget: true,
  above_high_value_threshold: false,
  updated_at: "",
};

export default function App() {
  const [tab, setTab] = useState<TabId>("genie");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [cart, setCart] = useState<CartView>(EMPTY_CART);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [memory, setMemory] = useState<PreferenceMemory | null>(null);
  const [timeContext, setTimeContext] = useState<{ slot: string; suggestion: string } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const unsubscribeOrdersRef = useRef<(() => void) | null>(null);

  const hydrateUserSession = useCallback(async (token: string, profile: UserProfile) => {
    setAuthToken(token);
    setUser(profile);
    setMessages([]);

    if (unsubscribeOrdersRef.current) {
      unsubscribeOrdersRef.current();
      unsubscribeOrdersRef.current = null;
    }

    try {
      const [cartData, ordersData, suggestionsData] = await Promise.all([
        api.getCart(),
        api.listOrders(),
        api.getSuggestions(),
      ]);
      setCart(cartData);
      setOrders(ordersData.orders);
      setMemory(ordersData.memory);
      setTimeContext(suggestionsData.time_context);
    } catch {
      // ignore non-fatal initial fetch error
    }

    // Live SSE order tracking pushed into both Orders tab and Genie chat (G3)
    unsubscribeOrdersRef.current = subscribeOrderStream(
      (updatedOrder) => {
        setOrders((prev) => {
          const exists = prev.some((o) => o.order_id === updatedOrder.order_id);
          return exists
            ? prev.map((o) => (o.order_id === updatedOrder.order_id ? updatedOrder : o))
            : [updatedOrder, ...prev];
        });
        setMessages((prev) => {
          const existingIdx = prev.findIndex(
            (m) => m.role === "order_update" && m.order?.order_id === updatedOrder.order_id
          );
          if (existingIdx !== -1) {
            return prev.map((m, idx) => (idx === existingIdx ? { ...m, order: updatedOrder } : m));
          }
          return [
            ...prev,
            {
              id: `ord_${updatedOrder.order_id}`,
              role: "order_update",
              text: "",
              order: updatedOrder,
            },
          ];
        });
      },
      (initialOrders) => {
        setOrders(initialOrders);
      }
    );
  }, []);

  const startGuestSession = useCallback(async () => {
    setBootError(null);
    try {
      const res = await api.createGuestSession({
        city: "Bengaluru",
        diet: "veg",
        allergens: ["peanut"],
        budget: 500,
      });
      await hydrateUserSession(res.token, res.user);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : "Could not connect to Twiggy backend.");
    }
  }, [hydrateUserSession]);

  useEffect(() => {
    void startGuestSession();
    return () => {
      unsubscribeOrdersRef.current?.();
    };
  }, [startGuestSession]);

  const handleSendMessage = useCallback(
    async (text: string) => {
      if (!user || sending) return;
      const userMsgId = `u_${Date.now()}`;
      const assistantMsgId = `a_${Date.now() + 1}`;
      const toolEntries: ToolTraceEntry[] = [];

      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: "user", text },
        { id: assistantMsgId, role: "assistant", text: "", tools: [], streaming: true },
      ]);
      setSending(true);

      try {
        await streamChatMessage(text, {
          onEvent: (eventType, data) => {
            if (eventType === "tool_call") {
              const entry: ToolTraceEntry = {
                id: String(data.id ?? `${Date.now()}-${Math.random()}`),
                name: String(data.name ?? "tool"),
                args: (data.args as Record<string, unknown>) ?? {},
              };
              toolEntries.push(entry);
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, tools: [...toolEntries] } : m))
              );
            } else if (eventType === "tool_result") {
              const idx = toolEntries.findIndex((t) => t.id === String(data.id));
              if (idx !== -1) {
                toolEntries[idx] = {
                  ...toolEntries[idx],
                  ok: Boolean(data.ok),
                  result: (data.result as Record<string, unknown>) ?? {},
                };
              }
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, tools: [...toolEntries] } : m))
              );
            } else if (eventType === "text_delta") {
              const delta = String(data.text ?? "");
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, text: m.text + delta } : m))
              );
            } else if (eventType === "cart_updated" && data.cart) {
              setCart(data.cart as CartView);
            } else if (eventType === "order_preview") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, preview: data as unknown as OrderPreviewPayload }
                    : m
                )
              );
            } else if (eventType === "order_placed" && data.order) {
              const placed = data.order as OrderRecord;
              setOrders((prev) =>
                prev.some((o) => o.order_id === placed.order_id) ? prev : [placed, ...prev]
              );
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, order: placed } : m))
              );
              void api.listOrders().then((r) => setMemory(r.memory)).catch(() => {});
            } else if (eventType === "done") {
              if (data.cart) setCart(data.cart as CartView);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        streaming: false,
                        meta: {
                          latencyMs: Number(data.latency_ms ?? 0),
                          toolCallCount: Number(data.tool_call_count ?? 0),
                          injectionFilteredCount: Number(data.injection_filtered_count ?? 0),
                        },
                      }
                    : m
                )
              );
            } else if (eventType === "error") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, streaming: false, error: String(data.message ?? "Something went wrong.") }
                    : m
                )
              );
            }
          },
        });
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  streaming: false,
                  error: err instanceof Error ? err.message : "Failed to reach Genie.",
                }
              : m
          )
        );
      } finally {
        setSending(false);
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantMsgId ? { ...m, streaming: false } : m))
        );
      }
    },
    [user, sending]
  );

  const handleResetChat = async () => {
    await api.resetChat().catch(() => {});
    setMessages([]);
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    await startGuestSession();
  };

  const handleOrderPlacedFromCard = (order: OrderRecord) => {
    setOrders((prev) => (prev.some((o) => o.order_id === order.order_id) ? prev : [order, ...prev]));
    setMessages((prev) => [
      ...prev,
      {
        id: `ord_${order.order_id}`,
        role: "order_update",
        text: "",
        order,
      },
    ]);
    void api.listOrders().then((r) => setMemory(r.memory)).catch(() => {});
  };

  const navItems: Array<{ id: TabId; label: string }> = [
    { id: "genie", label: "Genie" },
    { id: "restaurants", label: "Restaurants" },
    { id: "orders", label: "Orders" },
    { id: "mcp", label: "MCP & Evals" },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FBFBF9] text-[#171717]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 px-4 sm:px-8 bg-[#FBFBF9]/95 backdrop-blur-sm border-b border-black/8 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => setTab("genie")}
          className="font-display text-2xl font-semibold tracking-tight text-[#171717] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Twiggy
        </button>

        {/* Zone 2: Clean single-line nav links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#525252]">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === item.id ? "text-[#171717]" : "hover:text-[#171717]"
              }`}
            >
              {item.label}
              {tab === item.id && (
                <span className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#C2410C]" />
              )}
            </button>
          ))}
        </nav>

        {/* Zone 3: Single primary action */}
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          className="px-4 py-2 rounded-lg bg-[#171717] hover:bg-[#333333] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 max-w-[180px] truncate cursor-pointer"
        >
          {user ? user.name : "Sign in"}
        </button>
      </header>

      {/* Mobile Navigation Strip */}
      <nav className="md:hidden flex items-center justify-around border-b border-black/8 bg-white px-2">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`py-2.5 px-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
              tab === item.id ? "border-[#C2410C] text-[#171717]" : "border-transparent text-[#525252]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* Main Content */}
      <main className="flex-1">
        {bootError ? (
          <div className="max-w-md mx-auto my-20 p-6 bg-white border border-black/8 rounded-2xl text-center">
            <h1 className="font-display text-xl font-semibold text-[#171717]">Unable to connect</h1>
            <p className="text-sm text-[#525252] mt-2">{bootError}</p>
            <button
              type="button"
              onClick={() => void startGuestSession()}
              className="mt-4 px-4 py-2 rounded-lg bg-[#C2410C] text-white text-xs font-medium cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : !user ? (
          <div className="py-24 text-center text-sm text-[#737373]">Loading Twiggy Genie...</div>
        ) : tab === "genie" ? (
          <GenieChatView
            user={user}
            cart={cart}
            messages={messages}
            memory={memory}
            timeContext={timeContext}
            sending={sending}
            onSendMessage={(text) => void handleSendMessage(text)}
            onResetChat={() => void handleResetChat()}
            onCartChange={setCart}
            onOpenProfile={() => setProfileOpen(true)}
            onOrderPlaced={handleOrderPlacedFromCard}
            onNavigateOrders={() => setTab("orders")}
          />
        ) : tab === "restaurants" ? (
          <RestaurantsView user={user} cart={cart} onCartChange={setCart} />
        ) : tab === "orders" ? (
          <OrdersView
            orders={orders}
            memory={memory}
            onOrdersChange={setOrders}
            onReorderInChat={(prompt) => {
              setTab("genie");
              void handleSendMessage(prompt);
            }}
          />
        ) : (
          <McpEvalsView />
        )}
      </main>

      <AuthProfileModal
        open={profileOpen}
        user={user}
        onClose={() => setProfileOpen(false)}
        onAuthenticated={(token, profile) => void hydrateUserSession(token, profile)}
        onProfileUpdated={(updated) => {
          setUser(updated);
          void api.getCart().then(setCart).catch(() => {});
        }}
        onLogout={() => void handleLogout()}
      />
    </div>
  );
}
