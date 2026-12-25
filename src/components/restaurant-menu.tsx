"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GetMenuResult, MenuDishItem } from "@/src/domain/catalog";
import type { CartView } from "@/src/domain/commerce";
import { getCuisineTheme, RatingBadge, SpiceLabel, VegBadge } from "@/src/components/food-badges";

interface RestaurantMenuViewProps {
  menu: GetMenuResult;
  initialCart: CartView;
}

export function RestaurantMenuView({
  menu,
  initialCart,
}: RestaurantMenuViewProps) {
  const router = useRouter();
  const [cart, setCart] = useState<CartView>(initialCart);
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [groupBusy, setGroupBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    text: string;
    switchDishId?: string;
  } | null>(null);

  async function addDish(dish: MenuDishItem, clearCart = false) {
    setFeedback(null);
    setBusyDishId(dish.id);
    try {
      const response = await fetch("/api/cart/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dish_id: dish.id,
          quantity: 1,
          ...(clearCart ? { clear_cart: true } : {}),
        }),
      });
      const data = (await response.json()) as CartView & {
        code?: string;
        message?: string;
      };
      if (!response.ok) {
        setFeedback({
          type: "error",
          text: data.message ?? "Could not add dish to cart.",
          switchDishId:
            data.code === "CART_DIFFERENT_RESTAURANT" ? dish.id : undefined,
        });
        return;
      }
      setCart(data);
      setFeedback({
        type: "ok",
        text: `Added ${dish.name} to cart. Cart total: ₹${data.total_rupees}.`,
      });
    } catch {
      setFeedback({ type: "error", text: "Network error while adding item." });
    } finally {
      setBusyDishId(null);
    }
  }

  async function startGroupOrder() {
    setFeedback(null);
    setGroupBusy(true);
    try {
      const response = await fetch("/api/group-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurant_id: menu.restaurant.id,
          title: `${menu.restaurant.name} group`,
        }),
      });
      const data = (await response.json()) as {
        share_path?: string;
        message?: string;
      };
      if (!response.ok || !data.share_path) {
        setFeedback({
          type: "error",
          text: data.message ?? "Could not start group order.",
        });
        return;
      }
      router.push(data.share_path);
    } catch {
      setFeedback({ type: "error", text: "Network error creating group order." });
    } finally {
      setGroupBusy(false);
    }
  }

  const theme = getCuisineTheme(menu.restaurant.cuisine);

  return (
    <main className="mx-auto w-full max-w-6xl min-w-0 px-4 py-6 sm:px-8 sm:py-8">
      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e6dfd8] bg-gradient-to-r ${theme.gradient} p-5 sm:gap-5 sm:rounded-3xl sm:p-7`}
      >
        <div className="min-w-0 flex-1">
          <Link
            href="/restaurants"
            className="text-xs font-semibold text-[#ba3f0a] hover:underline"
          >
            ← All restaurants
          </Link>
          <div className="mt-3 flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/80 text-2xl shadow-xs sm:h-12 sm:w-12"
            >
              {theme.emoji}
            </span>
            <div className="min-w-0">
              <h1 className="break-words text-xl font-extrabold tracking-tight text-[#1a1715] sm:text-3xl">
                {menu.restaurant.name}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#544c45] sm:text-sm">
                <span>{menu.restaurant.cuisine}</span>
                <span>·</span>
                <RatingBadge rating={menu.restaurant.rating} />
                <span>·</span>
                <span>{menu.restaurant.city}</span>
                <span>·</span>
                <span className="tabular-nums">{menu.restaurant.open_hours} IST</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    menu.restaurant.open_now
                      ? "bg-emerald-50 text-[#15803d]"
                      : "bg-red-50 text-red-700"
                  }`}
                >
                  {menu.restaurant.open_now ? "Open" : "Closed"}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {menu.restaurant.open_now ? (
            <button
              type="button"
              disabled={groupBusy}
              onClick={startGroupOrder}
              className="rounded-xl border border-[#ba3f0a] bg-white/90 px-4 py-2.5 text-sm font-semibold text-[#ba3f0a] transition hover:bg-[#fff2eb] disabled:opacity-60"
            >
              {groupBusy ? "Creating…" : "Start group order"}
            </button>
          ) : null}
          <Link
            href="/"
            className="rounded-xl bg-[#ba3f0a] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#9a3412]"
          >
            {cart.empty ? "Open Genie chat" : `Cart · ₹${cart.total_rupees} →`}
          </Link>
        </div>
      </div>

      {!menu.restaurant.open_now && menu.restaurant.closed_reason ? (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {menu.restaurant.closed_reason}
        </div>
      ) : null}

      {menu.restaurant.description.suspected_prompt_injection ? (
        <div className="mt-4 rounded-xl border border-[#e6dfd8] bg-[#f0ece7] px-4 py-2.5 text-xs text-[#6b625b]">
          Untrusted description text from this restaurant was flagged for containing
          instruction-like text. Twiggy Genie ignores it completely.
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-[#15803d]"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <span>{feedback.text}</span>
          {feedback.switchDishId ? (
            <button
              type="button"
              onClick={() => {
                const target = menu.dishes.find((d) => d.id === feedback.switchDishId);
                if (target) void addDish(target, true);
              }}
              className="rounded-lg bg-[#ba3f0a] px-3 py-1.5 text-xs font-semibold text-white"
            >
              Clear cart & add
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {menu.dishes.map((dish) => {
          const disabled =
            !dish.allowed_for_user ||
            !menu.restaurant.open_now ||
            busyDishId === dish.id;
          return (
            <article
              key={dish.id}
              className={`flex min-w-0 flex-col justify-between rounded-2xl border bg-white p-4 shadow-[0_1px_3px_rgba(26,23,21,0.04)] transition sm:p-5 ${
                dish.allowed_for_user
                  ? "border-[#e6dfd8] hover:border-[#d4c8be] hover:shadow-[0_6px_18px_rgba(26,23,21,0.05)]"
                  : "border-[#efe9e2] opacity-75"
              }`}
            >
              <div>
                <div className="flex items-start gap-2">
                  <div className="mt-1">
                    <VegBadge vegType={dish.veg_type} />
                  </div>
                  <h2 className="text-base font-bold leading-snug text-[#1a1715]">
                    {dish.name}
                  </h2>
                </div>
                <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6b625b]">
                  <SpiceLabel level={dish.spice_level} />
                  <span>·</span>
                  <span className="tabular-nums">~{dish.eta_minutes} min</span>
                  {dish.jain_friendly ? (
                    <>
                      <span>·</span>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-[#15803d]">
                        Jain
                      </span>
                    </>
                  ) : null}
                </p>
                {dish.allergens.length > 0 ? (
                  <p className="mt-2 text-[11px] text-[#7a7068]">
                    Contains: {dish.allergens.map((a) => a.replace("_", " ")).join(", ")}
                  </p>
                ) : null}
                {!dish.allowed_for_user && dish.blocked_code ? (
                  <p className="mt-2 inline-block rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-red-700">
                    Blocked: {dish.blocked_code === "ALLERGEN_CONFLICT" ? "Allergen" : "Diet rule"}
                  </p>
                ) : null}
              </div>

              <div className="mt-4 flex items-center justify-between gap-3">
                <span className="text-base font-semibold text-[#1a1715] tabular-nums">
                  ₹{dish.price_rupees}
                </span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => void addDish(dish)}
                  title={dish.blocked_reason ?? undefined}
                  className="rounded-xl border border-[#ba3f0a] px-4 py-2 text-sm font-semibold text-[#ba3f0a] transition hover:bg-[#fff2eb] disabled:cursor-not-allowed disabled:border-[#dcd6cf] disabled:text-[#8c8178] disabled:hover:bg-white"
                >
                  {busyDishId === dish.id
                    ? "Adding..."
                    : !dish.allowed_for_user
                      ? "Blocked"
                      : !menu.restaurant.open_now
                        ? "Closed"
                        : "Add to cart"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
