"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { RestaurantSearchItem } from "@/src/domain/catalog";
import { getCuisineTheme, RatingBadge } from "@/src/components/food-badges";

interface RestaurantsBrowserProps {
  city: string;
  initialRestaurants: RestaurantSearchItem[];
}

type FilterKey = "all" | "rating4" | "under30" | "under300" | "open";

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "open", label: "Open now" },
  { key: "rating4", label: "Rating 4+" },
  { key: "under30", label: "Under 30 min" },
  { key: "under300", label: "Under ₹300" },
];

export function RestaurantsBrowser({
  city,
  initialRestaurants,
}: RestaurantsBrowserProps) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialRestaurants.filter((r) => {
      if (q) {
        const hit =
          r.name.toLowerCase().includes(q) ||
          r.cuisine.toLowerCase().includes(q) ||
          r.matching_safe_dishes.some((d) => d.name.toLowerCase().includes(q));
        if (!hit) return false;
      }
      if (filter === "open" && !r.open_now) return false;
      if (filter === "rating4" && r.rating < 4) return false;
      if (
        filter === "under30" &&
        (!r.estimated_eta_range_minutes || r.estimated_eta_range_minutes.min > 30)
      ) {
        return false;
      }
      if (
        filter === "under300" &&
        !r.matching_safe_dishes.some((d) => d.price_rupees <= 300)
      ) {
        return false;
      }
      return true;
    });
  }, [filter, initialRestaurants, query]);

  return (
    <main className="mx-auto w-full max-w-6xl min-w-0 px-4 py-6 sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight text-[#1a1715] sm:text-3xl">
          Restaurants in {city}
        </h1>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search restaurant, cuisine, or dish…"
          className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-4 py-2 text-base text-[#1a1715] outline-none placeholder:text-[#8c8178] focus:border-[#ba3f0a] sm:w-72 sm:text-sm"
        />
      </div>

      <div className="mt-5 flex flex-wrap gap-2.5">
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`rounded-full border px-4 py-1.5 text-sm font-medium transition ${
                active
                  ? "border-[#ba3f0a] bg-[#fff2eb] text-[#ba3f0a]"
                  : "border-[#dcd6cf] bg-white text-[#1a1715] hover:border-[#ba3f0a]"
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#e6dfd8] bg-white p-10 text-center text-sm text-[#6b625b]">
          No safe restaurants match that filter right now. Try clearing your filter or
          asking Genie for an alternative.
        </div>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((restaurant) => {
            const theme = getCuisineTheme(restaurant.cuisine);
            const popularDish = restaurant.matching_safe_dishes[0] ?? null;
            return (
              <article
                key={restaurant.id}
                className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[#e6dfd8] bg-white shadow-[0_2px_6px_rgba(26,23,21,0.04)] transition hover:-translate-y-0.5 hover:border-[#d4c8be] hover:shadow-[0_10px_24px_rgba(26,23,21,0.08)]"
              >
                <div>
                  <div
                    className={`flex items-center justify-between bg-gradient-to-r ${theme.gradient} px-5 py-3.5`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span aria-hidden="true" className="text-2xl leading-none">
                        {theme.emoji}
                      </span>
                      <div>
                        <p className="text-xs font-semibold text-[#1a1715]">
                          {restaurant.cuisine}
                        </p>
                        <p className="text-[11px] text-[#6b625b]">{theme.tagline}</p>
                      </div>
                    </div>
                    <RatingBadge rating={restaurant.rating} />
                  </div>

                  <div className="p-5 pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-lg font-bold leading-snug text-[#1a1715]">
                        {restaurant.name}
                      </h2>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          restaurant.open_now
                            ? "bg-emerald-50 text-[#15803d]"
                            : "bg-[#f0ece7] text-[#6b625b]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            restaurant.open_now ? "bg-[#15803d]" : "bg-[#8c8178]"
                          }`}
                        />
                        {restaurant.open_now ? "Open" : "Closed"}
                      </span>
                    </div>

                    <p className="mt-2 text-xs text-[#6b625b] tabular-nums">
                      {restaurant.estimated_eta_range_minutes
                        ? `${restaurant.estimated_eta_range_minutes.min}–${restaurant.estimated_eta_range_minutes.max} min · ${restaurant.distance_km} km`
                        : `${restaurant.distance_km} km away`}
                    </p>

                    {popularDish ? (
                      <p className="mt-3 rounded-xl bg-[#faf7f4] px-3 py-2 text-xs text-[#3d3631]">
                        <span className="font-semibold text-[#ba3f0a]">Popular:</span>{" "}
                        {popularDish.name} ·{" "}
                        <span className="font-semibold tabular-nums">
                          ₹{popularDish.price_rupees}
                        </span>
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="p-5">
                  <Link
                    href={`/restaurants/${restaurant.id}`}
                    className="block w-full rounded-xl border border-[#ba3f0a] px-4 py-2.5 text-center text-sm font-semibold text-[#ba3f0a] transition hover:bg-[#ba3f0a] hover:text-white"
                  >
                    View menu
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
