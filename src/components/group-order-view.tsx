"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { GroupOrderView } from "@/src/domain/group-orders";
import { VegBadge } from "@/src/components/food-badges";
import { DIET_VALUES, KNOWN_ALLERGENS } from "@/src/lib/validation";

interface GroupOrderViewProps {
  initialGroup: GroupOrderView;
  initialParticipantName?: string;
}

interface GroupPreviewState {
  confirmation_id: string;
  expires_at: string;
  total_rupees: number;
  eta_minutes: number;
  requires_high_value_confirm: boolean;
  warnings: string[];
}

export function GroupOrderView({
  initialGroup,
  initialParticipantName,
}: GroupOrderViewProps) {
  const [group, setGroup] = useState<GroupOrderView>(initialGroup);
  const [copied, setCopied] = useState(false);
  const [participantName, setParticipantName] = useState(
    initialParticipantName ?? "",
  );
  const [dishId, setDishId] = useState(initialGroup.menu[0]?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const [diet, setDiet] = useState<(typeof DIET_VALUES)[number]>("nonveg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<GroupPreviewState | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${group.share_path}`
      : group.share_path;

  useEffect(() => {
    if (group.status !== "OPEN") {
      return;
    }
    const source = new EventSource(
      `/api/group-orders/${encodeURIComponent(group.code)}/stream`,
    );
    source.addEventListener("update", (event) => {
      try {
        const next = JSON.parse((event as MessageEvent).data) as GroupOrderView;
        setGroup(next);
      } catch {
        // Ignore malformed SSE event.
      }
    });
    return () => {
      source.close();
    };
  }, [group.code, group.status]);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback("Copy the link from the box above.");
    }
  }

  async function handleAddItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    setPreview(null);
    setBusy(true);

    try {
      const response = await fetch(
        `/api/group-orders/${encodeURIComponent(group.code)}/items`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            participant_name: participantName.trim(),
            dish_id: dishId,
            quantity,
            diet,
            allergens,
          }),
        },
      );
      const data = (await response.json()) as GroupOrderView & { message?: string };
      if (!response.ok) {
        setError(data.message ?? "Could not add item to group cart.");
        return;
      }
      setGroup(data);
      setFeedback(`Added to ${group.title}.`);
    } catch {
      setError("Network error while adding item.");
    } finally {
      setBusy(false);
    }
  }

  async function handleHostPreview() {
    setError(null);
    setFeedback(null);
    setHighValueAck(false);
    setBusy(true);
    try {
      const response = await fetch(
        `/api/group-orders/${encodeURIComponent(group.code)}/checkout`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "preview" }),
        },
      );
      const data = (await response.json()) as GroupPreviewState & { message?: string };
      if (!response.ok) {
        setError(data.message ?? "Could not preview group order.");
        return;
      }
      setPreview(data);
    } catch {
      setError("Network error while previewing group order.");
    } finally {
      setBusy(false);
    }
  }

  async function handleHostPlace() {
    if (!preview) return;
    setError(null);
    setBusy(true);
    try {
      const payload: {
        action: "place";
        confirmation_id: string;
        confirm_high_value?: boolean;
      } = {
        action: "place",
        confirmation_id: preview.confirmation_id,
      };
      if (preview.requires_high_value_confirm) {
        payload.confirm_high_value = highValueAck;
      }
      const response = await fetch(
        `/api/group-orders/${encodeURIComponent(group.code)}/checkout`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await response.json()) as {
        order_id?: string;
        message?: string;
      };
      if (!response.ok) {
        setError(data.message ?? "Could not place group order.");
        return;
      }
      setPreview(null);
      setGroup((prev) => ({
        ...prev,
        status: "ORDERED",
        placed_order_id: data.order_id ?? null,
      }));
      setFeedback(`Group order placed (#${data.order_id?.slice(-8)})!`);
    } catch {
      setError("Network error while placing group order.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto grid w-full max-w-6xl min-w-0 gap-5 px-4 py-6 sm:gap-6 sm:px-8 sm:py-8 lg:grid-cols-2">
      {/* Left card: Share link + friend add form */}
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <section className="min-w-0 rounded-2xl border border-[#e6dfd8] bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h1 className="min-w-0 break-words text-xl font-bold text-[#1a1715] sm:text-2xl">{group.title}</h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                group.status === "OPEN"
                  ? "bg-emerald-50 text-[#15803d]"
                  : "bg-[#f0ece7] text-[#6b625b]"
              }`}
            >
              {group.status}
            </span>
          </div>

          <p className="mt-4 text-sm font-medium text-[#1a1715]">Share this link</p>
          <input
            type="text"
            readOnly
            value={shareUrl}
            className="mt-2 w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-[#faf7f4] px-3.5 py-2.5 text-base text-[#1a1715] outline-none sm:px-4 sm:py-3 sm:text-sm"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="mt-3 w-full rounded-xl bg-[#ba3f0a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#9a3412]"
          >
            {copied ? "Link copied!" : "Copy link"}
          </button>
          <p className="mt-2.5 text-xs text-[#6b625b]">
            Expires{" "}
            {new Date(group.expires_at).toLocaleTimeString("en-IN", {
              timeZone: "Asia/Kolkata",
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            IST · Only the host can place the order.
          </p>
        </section>

        {group.status === "OPEN" ? (
          <section className="min-w-0 rounded-2xl border border-[#e6dfd8] bg-white p-5 sm:p-7">
            <h2 className="text-lg font-bold text-[#1a1715]">Add your item</h2>
            <p className="mt-0.5 text-xs text-[#6b625b]">
              From {group.restaurant.name} ({group.restaurant.cuisine},{" "}
              {group.restaurant.city})
            </p>

            <form onSubmit={handleAddItem} className="mt-4 space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="guest-name"
                    className="mb-1 block text-xs font-medium text-[#1a1715]"
                  >
                    Your name
                  </label>
                  <input
                    id="guest-name"
                    type="text"
                    required
                    value={participantName}
                    onChange={(e) => setParticipantName(e.target.value)}
                    placeholder="e.g. Aman"
                    className="w-full min-w-0 rounded-xl border border-[#dcd6cf] px-3 py-2 text-base text-[#1a1715] outline-none focus:border-[#ba3f0a] sm:text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="guest-diet"
                    className="mb-1 block text-xs font-medium text-[#1a1715]"
                  >
                    Your diet
                  </label>
                  <select
                    id="guest-diet"
                    value={diet}
                    onChange={(e) =>
                      setDiet(e.target.value as (typeof DIET_VALUES)[number])
                    }
                    className="w-full min-w-0 rounded-xl border border-[#dcd6cf] bg-white px-3 py-2 text-base text-[#1a1715] outline-none focus:border-[#ba3f0a] sm:text-sm"
                  >
                    {DIET_VALUES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid min-w-0 gap-3 sm:grid-cols-[1fr_92px]">
                <div className="min-w-0">
                  <label
                    htmlFor="guest-dish"
                    className="mb-1 block text-xs font-medium text-[#1a1715]"
                  >
                    Dish
                  </label>
                  <select
                    id="guest-dish"
                    value={dishId}
                    onChange={(e) => setDishId(e.target.value)}
                    className="w-full min-w-0 max-w-full rounded-xl border border-[#dcd6cf] bg-white px-3 py-2 text-base text-[#1a1715] outline-none focus:border-[#ba3f0a] sm:text-sm"
                  >
                    {group.menu.map((dish) => (
                      <option key={dish.id} value={dish.id}>
                        {dish.name} — ₹{dish.price_rupees} ({dish.veg_type}
                        {dish.jain_friendly ? ", jain" : ""})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="guest-qty"
                    className="mb-1 block text-xs font-medium text-[#1a1715]"
                  >
                    Qty
                  </label>
                  <input
                    id="guest-qty"
                    type="number"
                    min={1}
                    max={20}
                    value={quantity}
                    onChange={(e) =>
                      setQuantity(Math.max(1, Number.parseInt(e.target.value, 10) || 1))
                    }
                    className="w-full min-w-0 rounded-xl border border-[#dcd6cf] px-3 py-2 text-base text-[#1a1715] outline-none focus:border-[#ba3f0a] sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-medium text-[#1a1715]">
                  Your allergens (checked in code)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {KNOWN_ALLERGENS.map((item) => {
                    const active = allergens.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleAllergen(item)}
                        className={`rounded-full border px-2.5 py-1 text-xs capitalize transition ${
                          active
                            ? "border-[#ba3f0a] bg-[#fff2eb] text-[#ba3f0a]"
                            : "border-[#dcd6cf] bg-white text-[#6b625b]"
                        }`}
                      >
                        {item.replace("_", " ")}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || !participantName.trim()}
                className="w-full rounded-xl border border-[#ba3f0a] px-4 py-2.5 text-sm font-semibold text-[#ba3f0a] transition hover:bg-[#fff2eb] disabled:opacity-60"
              >
                {busy ? "Adding..." : "Add to shared cart"}
              </button>
            </form>
          </section>
        ) : null}
      </div>

      {/* Right card: Shared cart + host checkout */}
      <section className="h-fit min-w-0 rounded-2xl border border-[#e6dfd8] bg-white p-5 sm:p-7">
        <h2 className="text-xl font-bold text-[#1a1715]">Shared cart</h2>
        <p className="mt-1 text-sm text-[#6b625b]">From {group.restaurant.name}</p>

        {group.items.length === 0 ? (
          <p className="mt-5 rounded-xl bg-[#faf7f4] px-4 py-5 text-sm text-[#6b625b]">
            No items yet. Share the link or add the first dish on the left!
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[#efe9e2] border-y border-[#efe9e2] text-sm">
            {group.items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#fff2eb] text-xs font-bold uppercase text-[#ba3f0a]"
                  >
                    {item.participant_name.slice(0, 1)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[#1a1715]">
                      <strong>{item.participant_name}</strong>
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-[#6b625b]">
                      <VegBadge vegType={item.veg_type} />
                      <span className="truncate">
                        {item.dish_name} × {item.quantity}
                      </span>
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-semibold text-[#1a1715] tabular-nums">
                  ₹{item.line_total_rupees}
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 flex items-center justify-between text-base font-bold text-[#1a1715]">
          <span>Total</span>
          <span className="tabular-nums">₹{group.total_rupees}</span>
        </div>

        {group.host_warnings.length > 0 ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-semibold">Diet/allergen note for host:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {group.host_warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {error ? (
          <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        ) : null}
        {feedback ? (
          <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-[#15803d]">
            {feedback}
          </p>
        ) : null}

        {group.status === "ORDERED" && group.placed_order_id ? (
          <Link
            href="/orders"
            className="mt-5 block w-full rounded-xl bg-[#15803d] px-4 py-3 text-center text-sm font-semibold text-white"
          >
            Track placed order →
          </Link>
        ) : group.is_host && group.status === "OPEN" && group.items.length > 0 ? (
          preview ? (
            <div className="mt-5 space-y-3 rounded-xl border border-[#e6dfd8] bg-[#faf7f4] p-4 text-xs">
              <p className="font-semibold text-[#1a1715]">
                Ready to place · ₹{preview.total_rupees} (~{preview.eta_minutes} min)
              </p>
              {preview.warnings.map((w, idx) => (
                <p key={idx} className="text-amber-800">
                  {w}
                </p>
              ))}
              {preview.requires_high_value_confirm ? (
                <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900">
                  <input
                    type="checkbox"
                    checked={highValueAck}
                    onChange={(e) => setHighValueAck(e.target.checked)}
                    className="mt-0.5 accent-[#ba3f0a]"
                  />
                  <span>
                    Second confirmation: total ₹{preview.total_rupees} exceeds ₹2,000.
                  </span>
                </label>
              ) : null}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={
                    busy || (preview.requires_high_value_confirm && !highValueAck)
                  }
                  onClick={handleHostPlace}
                  className="flex-1 rounded-lg bg-[#ba3f0a] px-3 py-2 font-semibold text-white hover:bg-[#9a3412] disabled:opacity-60"
                >
                  Place group order
                </button>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="rounded-lg border border-[#dcd6cf] bg-white px-3 py-2 text-[#1a1715]"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleHostPreview}
              className="mt-5 w-full rounded-xl bg-[#ba3f0a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#9a3412] disabled:opacity-60"
            >
              {busy ? "Preparing preview..." : "Preview order"}
            </button>
          )
        ) : null}
      </section>
    </main>
  );
}
