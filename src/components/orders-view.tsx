"use client";

import Link from "next/link";
import { useState } from "react";
import type { OrderView } from "@/src/domain/commerce";
import type { UserPreferencesView } from "@/src/domain/preferences";
import { OrderTrackerCard } from "@/src/components/order-tracker-card";

interface OrdersViewProps {
  initialOrders: OrderView[];
  preferences: UserPreferencesView;
}

export function OrdersView({ initialOrders, preferences }: OrdersViewProps) {
  const [orders, setOrders] = useState<OrderView[]>(initialOrders);

  const activeOrder =
    orders.find((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED") ??
    orders[0] ??
    null;
  const pastOrders = activeOrder
    ? orders.filter((o) => o.order_id !== activeOrder.order_id)
    : [];

  function handleUpdate(updated: OrderView) {
    setOrders((prev) =>
      prev.map((o) => (o.order_id === updated.order_id ? updated : o)),
    );
  }

  if (!activeOrder) {
    return (
      <main className="mx-auto w-full max-w-4xl px-5 py-12 sm:px-8">
        <div className="rounded-2xl border border-[#e6dfd8] bg-white p-10 text-center">
          <h1 className="text-2xl font-bold text-[#1a1715]">No orders yet</h1>
          <p className="mt-2 text-sm text-[#6b625b]">
            Ask Genie to find something tasty or browse menus in your city.
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-xl bg-[#ba3f0a] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#9a3412]"
          >
            Start ordering with Genie
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto grid w-full max-w-6xl gap-6 px-5 py-8 sm:px-8 lg:grid-cols-2">
      <section>
        <OrderTrackerCard
          key={activeOrder.order_id}
          initialOrder={activeOrder}
          onOrderUpdate={handleUpdate}
        />
      </section>

      <section className="h-fit rounded-2xl border border-[#e6dfd8] bg-white p-6">
        <h2 className="text-xl font-bold text-[#1a1715]">Order summary</h2>
        <ul className="mt-4 space-y-2.5 text-sm">
          {activeOrder.items.map((item) => (
            <li
              key={item.dish_id}
              className="flex items-center justify-between gap-3"
            >
              <span className="text-[#1a1715]">
                {item.name} × {item.quantity}
              </span>
              <span className="font-semibold text-[#1a1715]">
                ₹{item.line_total_rupees}
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex items-center justify-between border-t border-[#efe9e2] pt-3 text-sm">
          <span className="text-[#6b625b]">Deliver to</span>
          <span className="font-semibold text-[#1a1715]">
            {activeOrder.delivery_address}
          </span>
        </div>

        <h3 className="mt-8 text-lg font-bold text-[#1a1715]">Past orders</h3>
        {pastOrders.length === 0 ? (
          <p className="mt-2 text-sm text-[#6b625b]">
            Your previous orders will appear here.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[#efe9e2] text-sm">
            {pastOrders.map((order) => (
              <li
                key={order.order_id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div>
                  <p className="font-medium text-[#1a1715]">
                    {order.restaurant_name}
                  </p>
                  <p className="text-xs text-[#6b625b]">
                    {order.status} ·{" "}
                    {new Date(order.placed_at).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                    })}
                  </p>
                </div>
                <span className="font-semibold text-[#1a1715]">
                  ₹{order.total_rupees}
                </span>
              </li>
            ))}
          </ul>
        )}

        {preferences.usual ? (
          <Link
            href={`/?prompt=${encodeURIComponent(preferences.usual.prompt_text)}`}
            className="mt-5 block w-full rounded-xl border border-[#ba3f0a] px-4 py-2.5 text-center text-sm font-semibold text-[#ba3f0a] transition hover:bg-[#fff2eb]"
          >
            Order your usual
          </Link>
        ) : null}
      </section>
    </main>
  );
}
