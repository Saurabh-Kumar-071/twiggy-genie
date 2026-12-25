"use client";

import { useEffect, useState } from "react";
import type { OrderView } from "@/src/domain/commerce";
import { formatStatusLabel } from "@/src/components/food-badges";

interface OrderTrackerCardProps {
  initialOrder: OrderView;
  compact?: boolean;
  onOrderUpdate?: (order: OrderView) => void;
}

export function OrderTrackerCard({
  initialOrder,
  compact = false,
  onOrderUpdate,
}: OrderTrackerCardProps) {
  const [order, setOrder] = useState<OrderView>(initialOrder);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);

  const isTerminal =
    order.status === "DELIVERED" || order.status === "CANCELLED";

  useEffect(() => {
    if (isTerminal) {
      return;
    }

    const source = new EventSource(
      `/api/orders/${encodeURIComponent(order.order_id)}/stream`,
    );
    source.onopen = () => setLiveConnected(true);
    source.addEventListener("status", (event) => {
      try {
        const next = JSON.parse((event as MessageEvent).data) as OrderView;
        setOrder(next);
        onOrderUpdate?.(next);
      } catch {
        // Ignore malformed SSE frame.
      }
    });
    source.addEventListener("done", () => {
      setLiveConnected(false);
      source.close();
    });
    source.onerror = () => {
      setLiveConnected(false);
    };

    return () => {
      source.close();
    };
  }, [order.order_id, isTerminal, onOrderUpdate]);

  async function handleCancel() {
    setError(null);
    setCancelling(true);
    try {
      const response = await fetch(
        `/api/orders/${encodeURIComponent(order.order_id)}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: "Cancelled by user" }),
        },
      );
      const data = (await response.json()) as OrderView & { message?: string };
      if (!response.ok) {
        setError(data.message ?? "Could not cancel order.");
        return;
      }
      setOrder(data);
      onOrderUpdate?.(data);
    } catch {
      setError("Network error while cancelling order.");
    } finally {
      setCancelling(false);
    }
  }

  const heading =
    order.status === "DELIVERED"
      ? "Order delivered"
      : order.status === "CANCELLED"
        ? "Order cancelled"
        : `Arriving in ${order.eta_minutes} min`;

  return (
    <div
      className={`rounded-2xl border border-[#e6dfd8] bg-white shadow-[0_1px_3px_rgba(26,23,21,0.04)] ${
        compact ? "p-4" : "p-6 sm:p-7"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className={compact ? "text-base font-bold" : "text-2xl font-bold tracking-tight"}>
            {heading}
          </h3>
          <p className="mt-0.5 text-xs text-[#6b625b] tabular-nums">
            {order.restaurant_name} · #{order.order_id.slice(-8)} · ₹{order.total_rupees}
          </p>
        </div>
        {!isTerminal ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-[#15803d] ring-1 ring-inset ring-emerald-200/70">
            <span
              className={`h-2 w-2 rounded-full ${
                liveConnected ? "animate-pulse bg-[#15803d]" : "bg-[#15803d]/50"
              }`}
            />
            Live
          </span>
        ) : (
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-medium ${
              order.status === "DELIVERED"
                ? "bg-emerald-50 text-[#15803d]"
                : "bg-red-50 text-red-700"
            }`}
          >
            {formatStatusLabel(order.status)}
          </span>
        )}
      </div>

      <ol className={`mt-5 ${compact ? "text-sm" : "text-[15px]"}`}>
        {order.timeline.map((step, idx) => {
          const isLast = idx === order.timeline.length - 1;
          const nextCompleted =
            !isLast && (order.timeline[idx + 1]?.completed ?? false);
          return (
            <li key={`${step.status}-${idx}`} className="relative flex gap-3.5 pb-4 last:pb-0">
              <div className="relative flex flex-col items-center">
                <span
                  className={`z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                    step.status === "CANCELLED"
                      ? "bg-red-600"
                      : step.completed
                        ? "bg-[#15803d]"
                        : "bg-[#dcd6cf]"
                  } ${step.current && !isTerminal ? "ring-4 ring-emerald-100" : ""}`}
                >
                  {step.completed ? (
                    <span className="h-2 w-2 rounded-full bg-white" />
                  ) : null}
                </span>
                {!isLast ? (
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 h-full w-0.5 flex-1 ${
                      nextCompleted ? "bg-[#15803d]" : "bg-[#e6dfd8]"
                    }`}
                  />
                ) : null}
              </div>
              <div className="-mt-0.5 flex flex-col">
                <span
                  className={
                    step.completed
                      ? "font-semibold text-[#1a1715]"
                      : "text-[#7a7068]"
                  }
                >
                  {formatStatusLabel(step.status)}
                </span>
                {step.current && !isTerminal ? (
                  <span className="text-xs text-[#6b625b]">In progress…</span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>

      {error ? (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      ) : null}

      {order.can_cancel ? (
        <div className="mt-5">
          <button
            type="button"
            disabled={cancelling}
            onClick={handleCancel}
            className="w-full rounded-xl border border-[#ba3f0a] px-4 py-2.5 text-sm font-semibold text-[#ba3f0a] transition hover:bg-[#fff2eb] disabled:opacity-60"
          >
            {cancelling ? "Cancelling..." : "Cancel order"}
          </button>
          <p className="mt-2 text-xs text-[#6b625b]">
            Cancel is available until out for delivery starts.
          </p>
        </div>
      ) : null}
    </div>
  );
}
