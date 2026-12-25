"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { PublicUserProfile } from "@/src/domain/auth";
import type { CartView, OrderPreviewView, OrderView } from "@/src/domain/commerce";
import type { UserPreferencesView } from "@/src/domain/preferences";
import type { SuggestionsResult } from "@/src/domain/suggestions";
import {
  GenieThinkingBubble,
  InlineSpinner,
} from "@/src/components/loading-skeletons";
import { getCuisineTheme, VegBadge } from "@/src/components/food-badges";
import { OrderTrackerCard } from "@/src/components/order-tracker-card";
import {
  speakGenieReply,
  VoiceMicButton,
} from "@/src/components/voice-controls";

interface ToolTraceItem {
  id: string;
  name: string;
  summary: string;
  args: Record<string, unknown>;
  status: "running" | "done" | "error";
  error_code?: string | null;
  output_preview?: unknown;
}

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: ToolTraceItem[];
  activeOrder?: OrderView;
  error?: string | null;
  streaming?: boolean;
}

interface GenieChatProps {
  user: PublicUserProfile;
  initialCart: CartView;
  initialPreferences: UserPreferencesView;
  initialSuggestions?: SuggestionsResult | null;
  initialPrompt?: string;
}

function buildSafetyLine(user: PublicUserProfile): string {
  const parts: string[] = [];
  if (user.allergens.length > 0) {
    parts.push(`${user.allergens.map((a) => a.replace("_", " ")).join(", ")}-free`);
  }
  parts.push(user.diet);
  const label = parts.join(" and ");
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}, checked`;
}

export function GenieChat({
  user,
  initialCart,
  initialPreferences,
  initialSuggestions,
  initialPrompt,
}: GenieChatProps) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState(initialPrompt ?? "");
  const [sending, setSending] = useState(false);
  const [cart, setCart] = useState<CartView>(initialCart);
  const [cartBusy, setCartBusy] = useState(false);
  const [groupBusy, setGroupBusy] = useState(false);
  const [preview, setPreview] = useState<OrderPreviewView | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [voiceLang, setVoiceLang] = useState<"en-IN" | "hi-IN">("en-IN");
  const [speakReplies, setSpeakReplies] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, sending]);

  const refreshCart = useCallback(async () => {
    try {
      const response = await fetch("/api/cart", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as CartView;
      setCart(data);
    } catch {
      // Non-fatal cart refresh miss.
    }
  }, []);

  async function sendPrompt(rawText: string) {
    const text = rawText.trim();
    if (!text || sending) return;

    const userTurn: ChatTurn = {
      id: `u_${Date.now()}`,
      role: "user",
      content: text,
    };
    const assistantId = `a_${Date.now() + 1}`;
    const assistantTurn: ChatTurn = {
      id: assistantId,
      role: "assistant",
      content: "",
      tools: [],
      streaming: true,
    };

    const historyForApi = [
      ...messages
        .filter((m) => m.content.trim().length > 0 && !m.error)
        .map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: text },
    ].slice(-20);

    setInput("");
    setPreview(null);
    setHighValueAck(false);
    setMessages((prev) => [...prev, userTurn, assistantTurn]);
    setSending(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: historyForApi }),
      });

      if (!response.ok || !response.body) {
        let errorMessage = "Genie could not respond right now.";
        try {
          const err = (await response.json()) as { message?: string };
          if (err.message) errorMessage = err.message;
        } catch {
          // Keep default error message.
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, streaming: false, error: errorMessage } : m,
          ),
        );
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulatedReply = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          const event = JSON.parse(trimmed) as {
            type: string;
            text?: string;
            id?: string;
            name?: string;
            summary?: string;
            args?: Record<string, unknown>;
            is_error?: boolean;
            error_code?: string | null;
            output_preview?: unknown;
            order?: OrderView;
            message?: string;
          };

          if (event.type === "text_delta" && event.text) {
            accumulatedReply += event.text;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + event.text! }
                  : m,
              ),
            );
          } else if (event.type === "tool_start" && event.id && event.name) {
            const newItem: ToolTraceItem = {
              id: event.id,
              name: event.name,
              summary: event.summary ?? event.name,
              args: event.args ?? {},
              status: "running",
            };
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, tools: [...(m.tools ?? []), newItem] }
                  : m,
              ),
            );
          } else if (event.type === "tool_result" && event.id) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      tools: (m.tools ?? []).map((t) =>
                        t.id === event.id
                          ? {
                              ...t,
                              summary: event.summary ?? t.summary,
                              status: event.is_error ? "error" : "done",
                              error_code: event.error_code ?? null,
                              output_preview: event.output_preview,
                            }
                          : t,
                      ),
                    }
                  : m,
              ),
            );
          } else if (event.type === "cart_changed") {
            void refreshCart();
          } else if (event.type === "order_active" && event.order) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, activeOrder: event.order } : m,
              ),
            );
          } else if (event.type === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      streaming: false,
                      error: event.message ?? "Genie encountered an error.",
                    }
                  : m,
              ),
            );
          }
        }
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m)),
      );
      if (speakReplies && accumulatedReply.trim().length > 0) {
        speakGenieReply(accumulatedReply, voiceLang);
      }
      void refreshCart();
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                streaming: false,
                error: "Connection dropped while talking to Genie. Please try again.",
              }
            : m,
        ),
      );
    } finally {
      setSending(false);
    }
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendPrompt(input);
  }

  async function updateCartQty(dishId: string, nextQty: number) {
    setCartError(null);
    setCartBusy(true);
    setPreview(null);
    setHighValueAck(false);
    try {
      const response = await fetch(`/api/cart/items/${encodeURIComponent(dishId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity: Math.max(0, nextQty) }),
      });
      const data = (await response.json()) as CartView & { message?: string };
      if (!response.ok) {
        setCartError(data.message ?? "Could not update item.");
        return;
      }
      setCart(data);
    } catch {
      setCartError("Network error while updating cart.");
    } finally {
      setCartBusy(false);
    }
  }

  async function handlePreviewOrder() {
    setCartError(null);
    setCartBusy(true);
    setHighValueAck(false);
    try {
      const response = await fetch("/api/orders/preview", { method: "POST" });
      const data = (await response.json()) as OrderPreviewView & { message?: string };
      if (!response.ok) {
        setCartError(data.message ?? "Could not preview order.");
        return;
      }
      setPreview(data);
    } catch {
      setCartError("Network error while creating preview.");
    } finally {
      setCartBusy(false);
    }
  }

  async function handleConfirmPreviewOrder() {
    if (!preview) return;
    setCartError(null);
    setCartBusy(true);
    try {
      const payload: { confirmation_id: string; confirm_high_value?: boolean } = {
        confirmation_id: preview.confirmation_id,
      };
      if (preview.requires_high_value_confirm) {
        payload.confirm_high_value = highValueAck;
      }

      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as OrderView & { message?: string };
      if (!response.ok) {
        setCartError(data.message ?? "Could not place order.");
        return;
      }

      setPreview(null);
      setHighValueAck(false);
      await refreshCart();
      setMessages((prev) => [
        ...prev,
        {
          id: `placed_${Date.now()}`,
          role: "assistant",
          content: `Order placed with ${data.restaurant_name} for ₹${data.total_rupees}. Estimated delivery is about ${data.eta_minutes} minutes.`,
          activeOrder: data,
        },
      ]);
    } catch {
      setCartError("Network error while placing order.");
    } finally {
      setCartBusy(false);
    }
  }

  async function handleStartGroupOrder() {
    if (!cart.restaurant) return;
    setCartError(null);
    setGroupBusy(true);
    try {
      const response = await fetch("/api/group-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurant_id: cart.restaurant.id,
          title: `${cart.restaurant.name} group`,
          seed_from_cart: true,
        }),
      });
      const data = (await response.json()) as {
        share_path?: string;
        message?: string;
      };
      if (!response.ok || !data.share_path) {
        setCartError(data.message ?? "Could not start group order.");
        return;
      }
      router.push(data.share_path);
    } catch {
      setCartError("Network error while creating group order.");
    } finally {
      setGroupBusy(false);
    }
  }

  const starterChips = [
    `Something spicy under ₹${Math.min(user.default_budget, 300)} in 30 minutes`,
    "Bhai kuch spicy veg 300 ke andar bhejo",
    "Something nice",
  ];

  const followUpChips =
    !cart.empty && messages.length > 0
      ? ["Yes, place it", "Make it two", "Less spicy"]
      : [];

  return (
    <div className="mx-auto grid w-full max-w-6xl min-w-0 flex-1 gap-5 px-4 py-4 sm:gap-6 sm:px-8 sm:py-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      {/* Left: Genie Streaming Chat + Tool Trace (G1) */}
      <section className="flex min-h-[calc(100dvh-13rem)] min-w-0 flex-col rounded-2xl border border-[#e6dfd8] bg-white p-4 shadow-[0_1px_3px_rgba(26,23,21,0.04)] sm:min-h-[620px] sm:p-6">
        <div
          ref={scrollRef}
          className="min-w-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden pr-0.5 sm:pr-1"
        >
          {messages.length === 0 ? (
            <div className="flex h-full flex-col justify-center py-2 sm:py-4">
              <div className="rounded-2xl border border-[#f2dfd2] bg-gradient-to-br from-[#fff5ed] via-[#fcf7f3] to-[#fdeee2] p-5 sm:rounded-3xl sm:p-7">
                <p className="inline-flex w-fit max-w-full flex-wrap items-center rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#ba3f0a] ring-1 ring-inset ring-[#f1d5c2]">
                  {user.city} · {user.diet} · Budget ₹{user.default_budget}
                </p>
                <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#1a1715] sm:text-3xl">
                  What are we craving, {user.name.split(" ")[0]}?
                </h1>
                <p className="mt-2 max-w-lg text-sm leading-6 text-[#5c534c]">
                  Speak or type in English or Hinglish. Genie filters out{" "}
                  {user.allergens.length > 0
                    ? user.allergens.join(", ")
                    : "unsafe allergens"}
                  , checks live hours, and always previews before ordering.
                </p>

                {initialPreferences.usual ? (
                  <button
                    type="button"
                    onClick={() => void sendPrompt(initialPreferences.usual!.prompt_text)}
                    className="mt-4 flex w-full max-w-full flex-wrap items-center justify-between gap-2 rounded-xl bg-[#ba3f0a] px-4 py-2.5 text-left text-sm font-semibold text-white shadow-xs transition hover:bg-[#9a3412] sm:inline-flex sm:w-auto sm:justify-start"
                  >
                    <span className="min-w-0 break-words">
                      Order your usual from {initialPreferences.usual.restaurant_name}
                    </span>
                    <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-xs tabular-nums">
                      ₹{initialPreferences.usual.total_rupees}
                    </span>
                  </button>
                ) : null}
              </div>

              <div className="mt-4 flex flex-wrap gap-2 sm:mt-5">
                {starterChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void sendPrompt(chip)}
                    className="max-w-full rounded-full border border-[#dcd6cf] bg-white px-3.5 py-2 text-left text-xs text-[#1a1715] shadow-[0_1px_2px_rgba(26,23,21,0.03)] transition hover:border-[#ba3f0a] hover:bg-[#fff2eb] hover:text-[#ba3f0a] sm:px-4 sm:text-sm"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {initialSuggestions && initialSuggestions.suggestions.length > 0 ? (
                <div className="mt-6 rounded-2xl border border-[#e6dfd8] bg-[#faf7f4] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#ba3f0a]">
                      {initialSuggestions.headline}
                    </p>
                    <span className="text-[11px] text-[#7a7068]">Tap to order</span>
                  </div>
                  <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                    {initialSuggestions.suggestions.map((s) => {
                      const theme = getCuisineTheme(s.cuisine);
                      return (
                        <button
                          key={s.dish_id}
                          type="button"
                          onClick={() => void sendPrompt(s.prompt_text)}
                          className="group flex items-center gap-3 rounded-xl border border-[#e6dfd8] bg-white px-3.5 py-2.5 text-left text-xs transition hover:-translate-y-0.5 hover:border-[#ba3f0a] hover:shadow-xs"
                        >
                          <span
                            aria-hidden="true"
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${theme.gradient} text-lg`}
                          >
                            {theme.emoji}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-[#1a1715] group-hover:text-[#ba3f0a]">
                              {s.dish_name}
                            </p>
                            <p className="mt-0.5 truncate text-[#6b625b]">
                              {s.restaurant_name} · ~{s.eta_minutes} min
                            </p>
                          </div>
                          <span className="shrink-0 font-bold text-[#1a1715] tabular-nums">
                            ₹{s.price_rupees}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            messages.map((turn) => {
              if (turn.role === "user") {
                return (
                  <div key={turn.id} className="flex justify-end">
                    <div className="max-w-[85%] break-words rounded-2xl bg-[#1a1715] px-4 py-3 text-sm leading-relaxed text-white">
                      {turn.content}
                    </div>
                  </div>
                );
              }

              return (
                <div key={turn.id} className="space-y-2.5">
                  {turn.tools && turn.tools.length > 0 ? (
                    <div className="rounded-xl border border-[#e6dfd8] bg-[#fcfbfa] px-4 py-2.5">
                      <ul className="space-y-1.5 text-xs text-[#6b625b]">
                        {turn.tools.map((trace) => {
                          const traceKey = `${turn.id}-${trace.id}`;
                          const isExpanded = expandedTools[traceKey] === true;
                          return (
                            <li key={trace.id}>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTools((prev) => ({
                                    ...prev,
                                    [traceKey]: !isExpanded,
                                  }))
                                }
                                className="flex w-full items-center justify-between gap-2 text-left hover:text-[#1a1715]"
                              >
                                <span className="flex min-w-0 items-center gap-2 truncate font-mono">
                                  {trace.status === "running" ? (
                                    <InlineSpinner className="h-3 w-3 shrink-0 text-[#ba3f0a]" />
                                  ) : trace.status === "error" ? (
                                    <span className="text-red-600">✕</span>
                                  ) : (
                                    <span className="text-[#15803d]">✓</span>
                                  )}
                                  <span className="truncate">{trace.summary}</span>
                                </span>
                                <span className="shrink-0 text-[11px] text-[#8c8178]">
                                  {isExpanded ? "hide" : "inspect"}
                                </span>
                              </button>
                              {isExpanded ? (
                                <pre className="mt-2 max-h-44 max-w-full overflow-auto rounded-lg bg-[#f0ece7] p-2.5 text-[11px] text-[#1a1715]">
                                  {JSON.stringify(
                                    {
                                      args: trace.args,
                                      output: trace.output_preview,
                                    },
                                    null,
                                    2,
                                  )}
                                </pre>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : null}

                  {turn.content ? (
                    <div className="max-w-[88%] break-words whitespace-pre-wrap rounded-2xl bg-[#f0ece7] px-4 py-3 text-sm leading-relaxed text-[#1a1715]">
                      {turn.content}
                      {turn.streaming ? (
                        <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-[#ba3f0a] align-middle" />
                      ) : null}
                    </div>
                  ) : turn.streaming ? (
                    <GenieThinkingBubble />
                  ) : null}

                  {turn.error ? (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
                      {turn.error}
                    </div>
                  ) : null}

                  {turn.activeOrder ? (
                    <div className="max-w-md pt-1">
                      <OrderTrackerCard
                        key={turn.activeOrder.order_id}
                        initialOrder={turn.activeOrder}
                        compact
                      />
                    </div>
                  ) : null}
                </div>
              );
            })
          )}

          {followUpChips.length > 0 && !sending ? (
            <div className="flex flex-wrap gap-2 pt-1">
              {followUpChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void sendPrompt(chip)}
                  className="rounded-full border border-[#dcd6cf] bg-white px-4 py-1.5 text-sm font-medium text-[#1a1715] transition hover:border-[#ba3f0a] hover:text-[#ba3f0a]"
                >
                  {chip}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6b625b]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVoiceLang((prev) => (prev === "en-IN" ? "hi-IN" : "en-IN"))}
              className="rounded-full border border-[#dcd6cf] px-2.5 py-1 font-medium text-[#1a1715] hover:border-[#ba3f0a]"
            >
              Voice: {voiceLang === "en-IN" ? "EN-IN" : "Hinglish / HI"}
            </button>
            <button
              type="button"
              onClick={() => setSpeakReplies((prev) => !prev)}
              className={`rounded-full border px-2.5 py-1 font-medium transition ${
                speakReplies
                  ? "border-[#ba3f0a] bg-[#fff2eb] text-[#ba3f0a]"
                  : "border-[#dcd6cf] text-[#6b625b]"
              }`}
            >
              {speakReplies ? "Read replies: ON" : "Read replies: OFF"}
            </button>
          </div>
          {voiceNotice ? <span className="text-[#ba3f0a]">{voiceNotice}</span> : null}
        </div>

        <form onSubmit={handleFormSubmit} className="mt-2.5 flex min-w-0 items-center gap-2 sm:gap-2.5">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
            placeholder="Type or speak your order"
            className="min-w-0 flex-1 rounded-xl border border-[#dcd6cf] bg-white px-3.5 py-2.5 text-base text-[#1a1715] outline-none placeholder:text-[#8c8178] focus:border-[#ba3f0a] focus:ring-2 focus:ring-[#ba3f0a]/15 disabled:opacity-60 sm:px-4 sm:py-3 sm:text-sm"
          />
          <VoiceMicButton
            lang={voiceLang}
            disabled={sending}
            onTranscript={(spoken) => {
              setVoiceNotice(null);
              void sendPrompt(spoken);
            }}
            onUnsupported={(msg) => setVoiceNotice(msg)}
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex h-[46px] min-w-[68px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#ba3f0a] px-4 text-sm font-semibold text-white transition hover:bg-[#9a3412] disabled:cursor-not-allowed disabled:opacity-60 sm:min-w-[78px] sm:px-5"
          >
            {sending ? <InlineSpinner className="h-4 w-4 text-white" /> : "Send"}
          </button>
        </form>
      </section>

      {/* Right: Sticky Live Cart Panel */}
      <aside className="h-fit min-w-0 rounded-2xl border border-[#e6dfd8] bg-white p-5 shadow-[0_1px_3px_rgba(26,23,21,0.04)] sm:p-6 lg:sticky lg:top-24">
        <h2 className="text-xl font-bold text-[#1a1715]">Your cart</h2>

        {cart.empty || !cart.restaurant ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm leading-6 text-[#6b625b]">
              Your cart is empty. Ask Genie for a meal or browse restaurants in{" "}
              {user.city}.
            </p>
            <Link
              href="/restaurants"
              className="block w-full rounded-xl border border-[#ba3f0a] px-4 py-2.5 text-center text-sm font-semibold text-[#ba3f0a] transition hover:bg-[#fff2eb]"
            >
              Browse restaurants
            </Link>
          </div>
        ) : (
          <div className="mt-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-[#1a1715]">{cart.restaurant.name}</p>
                <p className="text-xs text-[#6b625b]">
                  {cart.restaurant.cuisine}, {cart.restaurant.city}
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  cart.restaurant.open_now
                    ? "bg-emerald-50 text-[#15803d]"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {cart.restaurant.open_now ? "Open" : "Closed"}
              </span>
            </div>

            <ul className="mt-4 divide-y divide-[#efe9e2] border-y border-[#efe9e2]">
              {cart.items.map((item) => (
                <li
                  key={item.dish_id}
                  className="flex items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 font-medium text-[#1a1715]">
                      <VegBadge vegType={item.veg_type} />
                      <span className="truncate">{item.name}</span>
                    </p>
                    <div className="mt-1 flex items-center gap-2 text-xs text-[#6b625b]">
                      <button
                        type="button"
                        disabled={cartBusy}
                        onClick={() =>
                          void updateCartQty(item.dish_id, item.quantity - 1)
                        }
                        className="h-7 w-7 rounded-md border border-[#dcd6cf] text-center text-sm leading-6 hover:border-[#ba3f0a] sm:h-6 sm:w-6 sm:text-xs sm:leading-5"
                        aria-label={`Decrease quantity of ${item.name}`}
                      >
                        −
                      </button>
                      <span>× {item.quantity}</span>
                      <button
                        type="button"
                        disabled={cartBusy}
                        onClick={() =>
                          void updateCartQty(item.dish_id, item.quantity + 1)
                        }
                        className="h-7 w-7 rounded-md border border-[#dcd6cf] text-center text-sm leading-6 hover:border-[#ba3f0a] sm:h-6 sm:w-6 sm:text-xs sm:leading-5"
                        aria-label={`Increase quantity of ${item.name}`}
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <span className="font-semibold text-[#1a1715] tabular-nums">
                    ₹{item.line_total_rupees}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex items-center justify-between text-base font-bold text-[#1a1715]">
              <span>Total</span>
              <span className="tabular-nums">₹{cart.total_rupees}</span>
            </div>

            <p className="mt-2 text-xs text-[#6b625b]">
              {buildSafetyLine(user)}
              {cart.eta_minutes !== null ? ` · ~${cart.eta_minutes} min` : ""}
            </p>

            {cart.budget_warning ? (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {cart.budget_warning}
              </p>
            ) : null}

            {cartError ? (
              <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {cartError}
              </p>
            ) : null}

            {preview ? (
              <div className="mt-4 space-y-3 rounded-xl border border-[#e6dfd8] bg-[#faf7f4] p-3.5 text-xs">
                <p className="font-semibold text-[#1a1715]">
                  Ready to order · ₹{preview.total_rupees} (~{preview.eta_minutes} min)
                </p>
                <p className="text-[#6b625b]">Deliver to: {preview.delivery_address}</p>
                {preview.requires_high_value_confirm ? (
                  <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900">
                    <input
                      type="checkbox"
                      checked={highValueAck}
                      onChange={(e) => setHighValueAck(e.target.checked)}
                      className="mt-0.5 accent-[#ba3f0a]"
                    />
                    <span>
                      Second confirmation: total ₹{preview.total_rupees} is above
                      ₹2,000. Yes, place it.
                    </span>
                  </label>
                ) : null}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={
                      cartBusy ||
                      (preview.requires_high_value_confirm && !highValueAck)
                    }
                    onClick={handleConfirmPreviewOrder}
                    className="flex-1 rounded-lg bg-[#ba3f0a] px-3 py-2 font-semibold text-white transition hover:bg-[#9a3412] disabled:opacity-60"
                  >
                    Place order
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreview(null);
                      setHighValueAck(false);
                    }}
                    className="rounded-lg border border-[#dcd6cf] bg-white px-3 py-2 font-medium text-[#1a1715]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  disabled={cartBusy}
                  onClick={handlePreviewOrder}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#ba3f0a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#9a3412] disabled:opacity-60"
                >
                  {cartBusy ? (
                    <>
                      <InlineSpinner className="h-4 w-4 text-white" />
                      <span>Updating…</span>
                    </>
                  ) : (
                    "Preview order"
                  )}
                </button>
                <button
                  type="button"
                  disabled={groupBusy || !cart.restaurant.open_now}
                  onClick={handleStartGroupOrder}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#ba3f0a] px-4 py-2.5 text-sm font-semibold text-[#ba3f0a] transition hover:bg-[#fff2eb] disabled:opacity-60"
                >
                  {groupBusy ? "Creating link…" : "Start group order"}
                </button>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
