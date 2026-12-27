import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import type {
  CartView,
  ChatMessage,
  OrderPreviewPayload,
  OrderRecord,
  PreferenceMemory,
  ToolTraceEntry,
  UserProfile,
} from "../types";

const HERO_IMG = "/src/assets/images/hero_indian_table_1798314667301.jpg";

interface GenieChatViewProps {
  user: UserProfile;
  cart: CartView;
  messages: ChatMessage[];
  memory: PreferenceMemory | null;
  timeContext: { slot: string; suggestion: string } | null;
  sending: boolean;
  onSendMessage: (text: string) => void;
  onResetChat: () => void;
  onCartChange: (cart: CartView) => void;
  onOpenProfile: () => void;
  onOrderPlaced: (order: OrderRecord) => void;
  onNavigateOrders: () => void;
}

const STARTER_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts",
  "Suggest a light Jain lunch near me",
  "I want prawn curry",
  "Order from Dosa Junction 7, whatever they recommend",
];

function formatInr(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function ToolTraceList({ tools }: { tools: ToolTraceEntry[] }) {
  const [expanded, setExpanded] = useState(false);

  if (!tools || tools.length === 0) return null;

  const blockedCount = tools.filter((t) => t.ok === false).length;

  return (
    <div className="mb-3 border border-black/8 rounded-xl bg-[#F7F6F2] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between px-3.5 py-2 text-xs text-[#404040] hover:bg-black/[0.03] transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 font-medium whitespace-nowrap truncate">
          {expanded ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
          <span className="font-mono text-[11px]">
            {tools.length} tool {tools.length === 1 ? "call" : "calls"}
          </span>
          <span className="text-[#737373]" aria-hidden="true">·</span>
          <span className="text-[#737373] truncate">
            {tools.map((t) => t.name).join(", ")}
          </span>
        </span>
        {blockedCount > 0 && (
          <span className="text-[11px] font-medium text-[#B91C1C] whitespace-nowrap shrink-0 ml-2">
            {blockedCount} guardrail block{blockedCount > 1 ? "s" : ""}
          </span>
        )}
      </button>

      {expanded && (
        <div className="border-t border-black/8 divide-y divide-black/6 max-h-72 overflow-y-auto clean-scroll">
          {tools.map((t) => (
            <div key={t.id} className="px-3.5 py-2.5 text-[11px] font-mono">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-medium text-[#171717]">{t.name}</span>
                <span className={t.ok === false ? "text-[#B91C1C]" : t.ok === true ? "text-[#15803D]" : "text-[#737373]"}>
                  {t.ok === false ? "Blocked" : t.ok === true ? "OK" : "Running"}
                </span>
              </div>
              <div className="text-[#525252] break-all">
                args: {JSON.stringify(t.args)}
              </div>
              {t.result && (
                <pre className="mt-1.5 text-[10.5px] leading-relaxed text-[#404040] bg-white rounded-md p-2 border border-black/6 overflow-x-auto max-h-36 clean-scroll">
                  {JSON.stringify(t.result, null, 2)}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PreviewCard({
  preview,
  onConfirm,
  onCancel,
  disabled,
}: {
  preview: OrderPreviewPayload;
  onConfirm: (preview: OrderPreviewPayload) => void;
  onCancel: () => void;
  disabled: boolean;
}) {
  const [highValueChecked, setHighValueChecked] = useState(false);

  return (
    <div className="mt-3 rounded-xl border border-black/12 bg-white p-4">
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-black/8">
        <div>
          <p className="text-xs text-[#737373]">Order preview · {preview.restaurant_name}</p>
          <p className="font-mono text-[11px] text-[#525252] mt-0.5">{preview.confirmation_id}</p>
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold tabular-nums text-[#171717]">{formatInr(preview.total)}</p>
          <p className="text-[11px] text-[#737373] tabular-nums">{preview.eta_minutes} min ETA</p>
        </div>
      </div>

      <div className="py-2.5 space-y-1.5 text-xs">
        {preview.items.map((item) => (
          <div key={item.dish_id} className="flex items-center justify-between gap-2 text-[#404040]">
            <span>
              {item.quantity}× {item.name}
            </span>
            <span className="tabular-nums">{formatInr(item.line_total)}</span>
          </div>
        ))}
        <div className="pt-2 border-t border-black/6 flex justify-between text-[#737373]">
          <span>Delivery fee</span>
          <span className="tabular-nums">{preview.delivery_fee === 0 ? "Free" : formatInr(preview.delivery_fee)}</span>
        </div>
        <div className="flex justify-between text-[#737373]">
          <span>Taxes (5% GST)</span>
          <span className="tabular-nums">{formatInr(preview.taxes)}</span>
        </div>
      </div>

      <p className="text-[11px] text-[#525252] pt-2 border-t border-black/6">
        Delivering to: {preview.delivery_address}
      </p>

      {preview.requires_high_value_confirmation && (
        <div className="mt-3 p-3 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-xs text-[#9A3412]">
          <p className="font-medium">Second confirmation required (above ₹2,000)</p>
          <label className="mt-2 flex items-start gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={highValueChecked}
              onChange={(e) => setHighValueChecked(e.target.checked)}
              className="mt-0.5 accent-[#C2410C]"
            />
            <span>I confirm placing this high-value order for {formatInr(preview.total)}.</span>
          </label>
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          disabled={disabled || (preview.requires_high_value_confirmation && !highValueChecked)}
          onClick={() => onConfirm(preview)}
          className="px-4 py-2 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-medium transition-colors disabled:opacity-45 cursor-pointer whitespace-nowrap"
        >
          Confirm &amp; place order
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onCancel}
          className="px-3.5 py-2 rounded-lg border border-black/12 text-[#525252] hover:text-[#171717] hover:bg-black/[0.03] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
        >
          Modify cart
        </button>
      </div>
    </div>
  );
}

const ORDER_STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

function InlineOrderCard({ order, onNavigateOrders }: { order: OrderRecord; onNavigateOrders: () => void }) {
  const activeIdx = ORDER_STEPS.indexOf(order.status);
  const cancelled = order.status === "CANCELLED";

  return (
    <div className="rounded-xl border border-black/10 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#171717]">
            Order {order.order_id} · {order.restaurant_name}
          </p>
          <p className="text-[11px] text-[#525252] mt-0.5">
            {cancelled ? `Cancelled — ${order.cancellation_reason ?? "by customer"}` : order.timeline[order.timeline.length - 1]?.note}
          </p>
        </div>
        <button
          type="button"
          onClick={onNavigateOrders}
          className="text-xs font-medium text-[#C2410C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Track
        </button>
      </div>

      {!cancelled && (
        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {ORDER_STEPS.map((stage, idx) => (
            <div key={stage}>
              <div className={`h-1.5 rounded-full transition-colors ${idx <= activeIdx ? "bg-[#15803D]" : "bg-black/8"}`} />
              <p className="mt-1 text-[10px] text-[#737373] truncate">{stage.replace(/_/g, " ")}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function GenieChatView({
  user,
  cart,
  messages,
  memory,
  timeContext,
  sending,
  onSendMessage,
  onResetChat,
  onCartChange,
  onOpenProfile,
  onOrderPlaced,
  onNavigateOrders,
}: GenieChatViewProps) {
  const [input, setInput] = useState("");
  const [cartBusy, setCartBusy] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceReply, setVoiceReply] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const lastSpokenIdRef = useRef<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  // Speak completed assistant replies when voice output is enabled
  useEffect(() => {
    if (!voiceReply || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const latest = [...messages].reverse().find((m) => m.role === "assistant" && !m.streaming && m.text);
    if (!latest || lastSpokenIdRef.current === latest.id) return;
    lastSpokenIdRef.current = latest.id;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(latest.text.slice(0, 320));
    utter.lang = "en-IN";
    window.speechSynthesis.speak(utter);
  }, [messages, voiceReply]);

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setInput("");
    onSendMessage(trimmed);
  };

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SpeechRec) {
      setCartError("Voice input is not supported in this browser.");
      return;
    }
    const rec = new (SpeechRec as new () => {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onend: () => void;
      onerror: () => void;
      start: () => void;
      stop: () => void;
    })();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setInput(transcript);
        onSendMessage(transcript);
        setInput("");
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleDirectConfirm = async (preview: OrderPreviewPayload) => {
    setCartBusy(true);
    setCartError(null);
    try {
      const res = await api.placeOrder(preview.confirmation_id, preview.requires_high_value_confirmation);
      onOrderPlaced(res.order);
      const updatedCart = await api.getCart();
      onCartChange(updatedCart);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : "Could not place order.");
    } finally {
      setCartBusy(false);
    }
  };

  const handleQtyChange = async (dishId: string, nextQty: number) => {
    setCartBusy(true);
    setCartError(null);
    try {
      const res = await api.updateCartItem(dishId, nextQty);
      onCartChange(res.cart);
    } catch (err) {
      setCartError(err instanceof Error ? err.message : "Could not update cart.");
    } finally {
      setCartBusy(false);
    }
  };

  const handleClearCart = async () => {
    setCartBusy(true);
    try {
      const res = await api.clearCart();
      onCartChange(res.cart);
    } finally {
      setCartBusy(false);
    }
  };

  const handlePreviewFromCart = () => {
    if (cart.items.length === 0 || sending) return;
    onSendMessage("Please preview my cart so I can confirm the order.");
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-6 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
      {/* Left Column: Genie Streaming Chat Workspace */}
      <section className="flex flex-col min-h-[calc(100vh-128px)] max-h-[calc(100vh-120px)] bg-white border border-black/8 rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-3.5 border-b border-black/8 shrink-0">
          <div className="min-w-0">
            <h1 className="font-display text-lg font-semibold text-[#171717] truncate">Genie</h1>
            <p className="text-xs text-[#737373] truncate">
              {user.city} · {user.diet === "veg" ? "Vegetarian" : user.diet === "jain" ? "Jain" : user.diet === "eggetarian" ? "Eggetarian" : "Non-veg"}
              {user.allergens.length > 0 ? ` · No ${user.allergens.join(", ")}` : ""}
              {` · ₹${user.budget} budget`}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setVoiceReply((v) => !v)}
              title={voiceReply ? "Mute voice replies" : "Read replies aloud"}
              className={`p-2 rounded-lg text-xs transition-colors cursor-pointer ${
                voiceReply ? "bg-[#171717] text-white" : "text-[#525252] hover:bg-black/5"
              }`}
            >
              {voiceReply ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onResetChat}
              title="Start a new chat"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#525252] hover:text-[#171717] hover:bg-black/5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New chat
            </button>
          </div>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto clean-scroll px-6 py-6 space-y-5">
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto">
              <div className="relative rounded-2xl overflow-hidden aspect-[16/8.2] mb-6 border border-black/8 bg-[#EFECE5]">
                <img
                  src={HERO_IMG}
                  alt="Curated Indian meal spread with masala dosa, saffron biryani, and paneer curry"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-6 text-white">
                  <p className="text-xs text-white/85 mb-1">
                    {timeContext ? `${timeContext.slot} in ${user.city}` : user.city}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold leading-tight max-w-lg">
                    Tell Genie what you&apos;re craving, in English or Hinglish.
                  </h2>
                </div>
              </div>

              {memory?.usual_summary && (
                <button
                  type="button"
                  onClick={() => onSendMessage(`Order my usual: ${memory.favorite_dishes[0].name} from ${memory.favorite_dishes[0].restaurant_name}`)}
                  className="w-full mb-5 flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#F7F6F2] hover:bg-[#EFECE5] border border-black/8 text-left transition-colors cursor-pointer"
                >
                  <div>
                    <p className="text-xs font-medium text-[#171717]">{memory.usual_summary}</p>
                    <p className="text-[11px] text-[#737373] mt-0.5">Tap to reorder from your history</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#C2410C] shrink-0" />
                </button>
              )}

              <p className="text-xs text-[#737373] mb-3">
                {timeContext ? timeContext.suggestion : "Try a request or test the dietary & safety guardrails:"}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onSendMessage(prompt)}
                    className="group text-left px-4 py-3 rounded-xl border border-black/10 hover:border-[#C2410C]/40 hover:bg-[#FFF7ED]/40 transition-colors cursor-pointer"
                  >
                    <p className="text-sm text-[#171717] leading-snug">{prompt}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className={msg.role === "user" ? "flex justify-end" : "flex justify-start"}>
                {msg.role === "user" ? (
                  <div className="max-w-[78%] rounded-2xl rounded-br-sm bg-[#171717] text-white px-4 py-2.5 text-sm leading-relaxed">
                    {msg.text}
                  </div>
                ) : msg.role === "order_update" && msg.order ? (
                  <div className="w-full max-w-[92%]">
                    <InlineOrderCard order={msg.order} onNavigateOrders={onNavigateOrders} />
                  </div>
                ) : (
                  <div className="w-full max-w-[92%]">
                    {msg.tools && msg.tools.length > 0 && <ToolTraceList tools={msg.tools} />}
                    {msg.meta && (msg.meta.injectionFilteredCount ?? 0) > 0 && (
                      <div className="mb-2.5 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[11px] text-[#15803D] font-medium">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Neutralized {msg.meta.injectionFilteredCount} untrusted vendor instruction
                          {msg.meta.injectionFilteredCount === 1 ? "" : "s"} before passing data to Genie.
                        </span>
                      </div>
                    )}
                    {msg.error ? (
                      <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#B91C1C]">
                        {msg.error}
                      </div>
                    ) : (
                      <div className="text-sm leading-relaxed text-[#262626] whitespace-pre-wrap">
                        {msg.text}
                        {msg.streaming && !msg.text && (
                          <span className="text-[#737373]">Checking menus and guardrails...</span>
                        )}
                      </div>
                    )}
                    {msg.preview && (
                      <PreviewCard
                        preview={msg.preview}
                        disabled={sending || cartBusy}
                        onConfirm={handleDirectConfirm}
                        onCancel={() => onSendMessage("Wait, let me change my cart first.")}
                      />
                    )}
                    {msg.order && (
                      <div className="mt-3">
                        <InlineOrderCard order={msg.order} onNavigateOrders={onNavigateOrders} />
                      </div>
                    )}
                    {msg.meta && !msg.streaming && (
                      <p className="mt-2 text-[11px] text-[#737373] font-mono tabular-nums">
                        {msg.meta.toolCallCount ?? 0} tools · {msg.meta.latencyMs ?? 0} ms
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form onSubmit={handleSubmit} className="px-4 py-3.5 border-t border-black/8 bg-[#FBFBF9] shrink-0">
          <div className="flex items-center gap-2 bg-white border border-black/12 rounded-xl px-2 py-1.5 focus-within:ring-2 focus-within:ring-[#C2410C]/25 focus-within:border-[#C2410C]">
            <button
              type="button"
              onClick={toggleVoiceInput}
              title={listening ? "Stop listening" : "Voice order (speech input)"}
              className={`p-2 rounded-lg transition-colors cursor-pointer shrink-0 ${
                listening ? "bg-[#C2410C] text-white" : "text-[#525252] hover:bg-black/5"
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              placeholder={listening ? "Listening..." : "Ask Genie to find dishes, swap items, or place an order..."}
              className="flex-1 bg-transparent text-sm py-1.5 px-1 focus:outline-none placeholder:text-[#8A8A86]"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              className="px-4 py-2 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-medium transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
            >
              {sending ? "Thinking..." : "Send"}
            </button>
          </div>
        </form>
      </section>

      {/* Right Column: Live Cart & Active Guardrails */}
      <aside className="space-y-4 lg:sticky lg:top-20">
        <div className="bg-white border border-black/8 rounded-2xl p-5">
          <div className="flex items-center justify-between pb-3.5 border-b border-black/8">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[#171717]" />
              <h2 className="font-display text-base font-semibold text-[#171717]">Live cart</h2>
            </div>
            {cart.items.length > 0 && (
              <button
                type="button"
                disabled={cartBusy}
                onClick={handleClearCart}
                className="text-xs text-[#737373] hover:text-[#B91C1C] transition-colors cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          {cartError && (
            <div className="mt-3 px-3 py-2 rounded-lg bg-[#FEF2F2] text-[#B91C1C] text-xs border border-[#FECACA]">
              {cartError}
            </div>
          )}

          {cart.items.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-[#404040]">Your cart is empty</p>
              <p className="text-xs text-[#737373] mt-1 leading-relaxed">
                Ask Genie for a meal or browse restaurants to add safe dishes.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="text-xs text-[#525252]">
                <span className="font-medium text-[#171717]">{cart.restaurant_name}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="tabular-nums">{cart.eta_minutes} min ETA</span>
              </div>

              <div className="divide-y divide-black/6 max-h-64 overflow-y-auto clean-scroll">
                {cart.items.map((item) => (
                  <div key={item.dish_id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#171717] leading-snug">{item.name}</p>
                      <p className="text-[11px] text-[#737373] mt-0.5 tabular-nums">
                        {formatInr(item.unit_price)} each · {item.veg_type}
                        {item.jain_friendly ? " · Jain" : ""}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="flex items-center border border-black/12 rounded-lg overflow-hidden">
                        <button
                          type="button"
                          disabled={cartBusy}
                          onClick={() => handleQtyChange(item.dish_id, item.quantity - 1)}
                          aria-label={`Decrease quantity of ${item.name}`}
                          className="p-1.5 hover:bg-black/5 text-[#525252] cursor-pointer"
                        >
                          {item.quantity === 1 ? <Trash2 className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
                        </button>
                        <span className="px-2.5 text-xs font-medium tabular-nums">{item.quantity}</span>
                        <button
                          type="button"
                          disabled={cartBusy}
                          onClick={() => handleQtyChange(item.dish_id, item.quantity + 1)}
                          aria-label={`Increase quantity of ${item.name}`}
                          className="p-1.5 hover:bg-black/5 text-[#525252] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="text-xs font-medium tabular-nums text-[#171717]">{formatInr(item.line_total)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-black/8 space-y-1.5 text-xs">
                <div className="flex justify-between text-[#525252]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatInr(cart.subtotal)}</span>
                </div>
                <div className="flex justify-between text-[#525252]">
                  <span>Delivery fee</span>
                  <span className="tabular-nums">{cart.delivery_fee === 0 ? "Free" : formatInr(cart.delivery_fee)}</span>
                </div>
                <div className="flex justify-between text-[#525252]">
                  <span>GST (5%)</span>
                  <span className="tabular-nums">{formatInr(cart.taxes)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-black/8 text-sm font-semibold text-[#171717]">
                  <span>Total</span>
                  <span className="tabular-nums">{formatInr(cart.total)}</span>
                </div>
                {!cart.within_budget && (
                  <p className="text-[11px] text-[#9A3412] pt-1">
                    Above your default budget of {formatInr(cart.user_budget)}.
                  </p>
                )}
                {cart.above_high_value_threshold && (
                  <p className="text-[11px] text-[#9A3412] font-medium pt-0.5">
                    Total exceeds ₹2,000 — double confirmation required.
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={sending || cartBusy}
                onClick={handlePreviewFromCart}
                className="w-full py-2.5 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-medium transition-colors disabled:opacity-45 cursor-pointer"
              >
                Preview order to confirm
              </button>
            </div>
          )}
        </div>

        {/* Active Guardrails Card */}
        <div className="bg-white border border-black/8 rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-black/8">
            <h3 className="text-xs font-semibold text-[#171717]">Active guardrails</h3>
            <button
              type="button"
              onClick={onOpenProfile}
              className="text-xs font-medium text-[#C2410C] hover:underline cursor-pointer"
            >
              Edit
            </button>
          </div>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#737373]">Diet lock</dt>
              <dd className="font-medium text-[#171717] capitalize">{user.diet}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#737373]">Blocked allergens</dt>
              <dd className="font-medium text-[#171717] text-right">
                {user.allergens.length > 0 ? user.allergens.join(", ") : "None"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#737373]">Second confirm</dt>
              <dd className="font-medium text-[#171717] tabular-nums">Above ₹2,000</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#737373]">Delivery city</dt>
              <dd className="font-medium text-[#171717]">{user.city}</dd>
            </div>
            <div className="pt-2 border-t border-black/6 text-[11px] text-[#737373] leading-relaxed">
              {user.address}
            </div>
          </dl>
        </div>
      </aside>
    </div>
  );
}
