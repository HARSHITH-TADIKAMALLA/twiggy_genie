import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/api";
import type { OrderRecord, PreferenceMemory } from "../types";

const LIFECYCLE_STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

interface OrdersViewProps {
  orders: OrderRecord[];
  memory: PreferenceMemory | null;
  onOrdersChange: (orders: OrderRecord[]) => void;
  onReorderInChat: (prompt: string) => void;
}

export function OrdersView({ orders, memory, onOrdersChange, onReorderInChat }: OrdersViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCancel = async (orderId: string) => {
    setBusyId(orderId);
    setError(null);
    try {
      const res = await api.cancelOrder(orderId, "Cancelled from order tracker");
      onOrdersChange(orders.map((o) => (o.order_id === orderId ? res.order : o)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel order.");
    } finally {
      setBusyId(null);
    }
  };

  const handleAdvance = async (orderId: string) => {
    setBusyId(orderId);
    setError(null);
    try {
      const res = await api.advanceOrder(orderId);
      onOrdersChange(orders.map((o) => (o.order_id === orderId ? res.order : o)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not advance order.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-8 py-8 space-y-8">
      <div className="pb-6 border-b border-black/8">
        <h1 className="font-display text-3xl font-semibold text-[#171717]">Orders</h1>
        <p className="text-sm text-[#525252] mt-1">
          Live updates stream automatically over SSE as each order moves through preparation to delivery.
        </p>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-[#FEF2F2] text-[#B91C1C] text-xs font-medium border border-[#FECACA]">
          {error}
        </div>
      )}

      {memory && memory.total_orders > 0 && (
        <section className="bg-white border border-black/8 rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold text-[#171717]">Preference memory</h2>
          <p className="text-xs text-[#525252] mt-1">
            {memory.total_orders} completed/active {memory.total_orders === 1 ? "order" : "orders"} · Average value ₹
            <span className="tabular-nums">{memory.average_order_value}</span>
          </p>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {memory.favorite_dishes.map((dish) => (
              <button
                key={`${dish.restaurant_id}-${dish.dish_id}`}
                type="button"
                onClick={() => onReorderInChat(`Order ${dish.name} from ${dish.restaurant_name} again`)}
                className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-black/10 hover:border-[#C2410C]/40 hover:bg-[#FFF7ED]/40 text-left transition-colors cursor-pointer"
              >
                <div>
                  <p className="text-sm font-medium text-[#171717]">{dish.name}</p>
                  <p className="text-xs text-[#737373]">
                    {dish.restaurant_name} · Ordered {dish.count}×
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-[#C2410C] shrink-0" />
              </button>
            ))}
          </div>
        </section>
      )}

      {orders.length === 0 ? (
        <div className="bg-white border border-black/8 rounded-2xl py-16 px-6 text-center">
          <h2 className="font-display text-xl font-semibold text-[#171717]">No orders yet</h2>
          <p className="text-sm text-[#525252] mt-1">
            Ask Genie to place your first meal and watch live delivery stages update here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const idx = LIFECYCLE_STEPS.indexOf(order.status);
            const cancelled = order.status === "CANCELLED";
            const canCancel = order.status === "PLACED" || order.status === "ACCEPTED" || order.status === "PREPARING";
            const canAdvance = !cancelled && order.status !== "DELIVERED";

            return (
              <article key={order.order_id} className="bg-white border border-black/8 rounded-2xl p-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-black/6">
                  <div>
                    <p className="font-mono text-xs text-[#737373]">{order.order_id} · {order.city}</p>
                    <h3 className="font-display text-xl font-semibold text-[#171717] mt-0.5">{order.restaurant_name}</h3>
                    <p className="text-xs text-[#525252] mt-1">
                      Delivering to {order.delivery_address}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className={`text-xs font-semibold ${cancelled ? "text-[#B91C1C]" : "text-[#15803D]"}`}>
                      {order.status.replace(/_/g, " ")}
                    </p>
                    <p className="text-base font-semibold tabular-nums text-[#171717] mt-0.5">
                      ₹{order.total.toLocaleString("en-IN")}
                    </p>
                  </div>
                </div>

                {!cancelled && (
                  <div className="py-5 grid grid-cols-5 gap-2">
                    {LIFECYCLE_STEPS.map((step, stepIdx) => (
                      <div key={step}>
                        <div className={`h-2 rounded-full transition-colors ${stepIdx <= idx ? "bg-[#15803D]" : "bg-black/8"}`} />
                        <p className={`mt-1.5 text-[11px] truncate ${stepIdx <= idx ? "text-[#171717] font-medium" : "text-[#737373]"}`}>
                          {step.replace(/_/g, " ")}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="text-xs text-[#525252] space-y-1 pb-4 border-b border-black/6">
                  {order.items.map((item) => (
                    <div key={item.dish_id} className="flex justify-between">
                      <span>
                        {item.quantity}× {item.name}
                      </span>
                      <span className="tabular-nums">₹{item.line_total}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#737373]">
                    {order.timeline[order.timeline.length - 1]?.note}
                  </p>
                  <div className="flex items-center gap-2">
                    {canAdvance && (
                      <button
                        type="button"
                        disabled={busyId === order.order_id}
                        onClick={() => handleAdvance(order.order_id)}
                        className="px-3 py-1.5 rounded-lg border border-black/12 text-xs font-medium text-[#171717] hover:bg-black/[0.03] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Advance stage
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        disabled={busyId === order.order_id}
                        onClick={() => handleCancel(order.order_id)}
                        className="px-3 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs font-medium text-[#B91C1C] hover:bg-[#FEE2E2] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Cancel order
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
