"use client";

import { useEffect, useState } from "react";
import type { OrderView } from "@/src/domain/commerce";

const STATUS_LABELS: Record<string, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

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
      ? "Delivered"
      : order.status === "CANCELLED"
        ? "Order cancelled"
        : `Arriving in ${order.eta_minutes} minutes`;

  return (
    <div
      className={`rounded-2xl border border-[#e6dfd8] bg-white ${
        compact ? "p-4" : "p-6"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className={compact ? "text-base font-bold" : "text-2xl font-bold"}>
            {heading}
          </h3>
          <p className="mt-0.5 text-xs text-[#6b625b]">
            {order.restaurant_name} · #{order.order_id.slice(-8)} · ₹{order.total_rupees}
          </p>
        </div>
        {order.status !== "DELIVERED" && order.status !== "CANCELLED" ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-[#15803d]">
            <span
              className={`h-2 w-2 rounded-full ${
                liveConnected ? "animate-pulse bg-[#15803d]" : "bg-[#15803d]/50"
              }`}
            />
            Live
          </span>
        ) : null}
      </div>

      <ol className={`mt-5 space-y-3 ${compact ? "text-sm" : "text-[15px]"}`}>
        {order.timeline.map((step) => (
          <li key={step.status} className="flex items-center gap-3.5">
            <span
              className={`h-5 w-5 shrink-0 rounded-full ${
                step.status === "CANCELLED"
                  ? "bg-red-600"
                  : step.completed
                    ? "bg-[#15803d]"
                    : "bg-[#dcd6cf]"
              }`}
            />
            <span
              className={
                step.completed ? "font-semibold text-[#1a1715]" : "text-[#6b625b]"
              }
            >
              {STATUS_LABELS[step.status] ?? step.status}
            </span>
          </li>
        ))}
      </ol>

      {error ? (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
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
