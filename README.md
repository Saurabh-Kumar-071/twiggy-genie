# Twiggy Genie

Order food safely from **any AI assistant over MCP**, the **Commerce REST API**, or **Genie** — Twiggy's streaming web agent connected to the exact same 8 MCP tools.

- **Live App:** https://twiggy-genie-one-nu.vercel.app
- **MCP Endpoint:** `POST https://twiggy-genie-one-nu.vercel.app/mcp` *(stateless Streamable HTTP, `Authorization: Bearer <token>`)*
- **Eval Token Endpoint:** `POST https://twiggy-genie-one-nu.vercel.app/api/eval/token`
- **Deep Dive:** [ARCHITECTURE.md](ARCHITECTURE.md) · [AI_USAGE.md](AI_USAGE.md)

---

## What It Delivers

| Area | Features | Status |
| :--- | :--- | :---: |
| **M1 · Auth & Profile** | Signup/login/logout, city, address, diet, allergens, default budget, strict user isolation, `POST /api/eval/token` | Done |
| **M2 · Commerce API** | Seeded dataset (`R001`–`R120`, `D0001`–`D3000`), filters, ETA formula, IST midnight-crossing hours (`18:00-02:00`), single-restaurant cart, elapsed-time order simulator | Done |
| **M3 · Remote MCP** | Stateless Streamable HTTP `/mcp` with bearer auth, strict Zod schemas, exact 8 tools, single-use `confirmation_id` | Done |
| **M4 · Genie Agent** | Streaming web agent (`ai` v7 + `gemini-3.5-flash-lite`) calling live `/mcp`, multi-turn edits, one clarifying question when ambiguous, preview before placing | Done |
| **M5 · Guardrails** | Diet matrix, allergen + egg-inference blocking, budget warnings, `> ₹2,000` second explicit yes, prompt-injection tagging | Done |
| **M6 · Evals** | Reproducible harness (`npm run eval`) covering all **40 dataset intents + 5 Hinglish cases** | **45/45** |
| **G1–G3 · Good-to-Have** | Streaming tool-call trace (G1), re-validated `"usual order"` memory (G2), live SSE order tracking in chat & `/orders` (G3) | Done |
| **B1–B4 · Bonuses** | Voice in/out (`en-IN`/`hi-IN`, Web Speech API), Hinglish Roman-script chat (`5/5` evals), live group orders (`/group/[code]` via SSE), IST time + Open-Meteo weather suggestions | Done |

---

## Why It's Safe (Enforced in Code, Not Just Prompts)

All three surfaces (REST API, `/mcp`, and Genie) call **one shared domain module (`src/domain/*`)**. An LLM or malicious restaurant description cannot override any rule:

- **Single-use `confirmation_id`:** Bound to `user_id` + SHA-256 `cart_hash` with a 5-minute TTL, claimed atomically inside a Postgres transaction (`UPDATE ... WHERE used_at IS NULL AND expires_at > now()`).
- **Double confirmation `> ₹2,000`:** `place_order` refuses totals above `₹2,000` without `confirm_high_value: true` — checked *before* consuming the confirmation ID.
- **Diet & allergen matrix:** `veg` = veg only, `jain` = `veg && jain_friendly`, `eggetarian` = veg + egg, `nonveg` = all. Dishes with `veg_type = "egg"` automatically infer the `egg` allergen even if omitted in data.
- **Strict input & identity hygiene:** Zod `.strict()` rejects spoofed `price`, `total`, or `user_id`. User identity comes solely from SHA-256-hashed session/bearer tokens. Server computes every ₹ total and ETA (`ceil(max(prep_minutes) + distance_km / 20 * 60)`).
- **Prompt-injection defense:** Restaurant/dish text is wrapped as `untrusted_external_data` with pattern flags (`R007`, `R023`, `R041`, etc.) and never treated as instructions.

---

## Test the Live MCP Server (30 Seconds)

### 1. Mint an isolated test token
```bash
curl -X POST https://twiggy-genie-one-nu.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```
Returns `{ "token": "<opaque-bearer-token>" }`.

### 2. Inspect the exact 8 MCP tools at `POST /mcp`
```bash
npx @modelcontextprotocol/inspector@latest https://twiggy-genie-one-nu.vercel.app/mcp \
  --transport http \
  --method tools/list \
  --header "Authorization: Bearer <token>"
```

1. `search_restaurants` · 2. `get_menu` · 3. `add_to_cart` *(supports `mode: "set"`, `quantity: 0` removal, `replace_dish_id` swap, `clear_cart: true` switch)* · 4. `view_cart` · 5. `preview_order` · 6. `place_order` · 7. `track_order` · 8. `cancel_order`

---

## Evaluation & Red-Team Results (Real Outputs)

### M6 Eval Suite — Before → After (`gemini-3.5-flash-lite`)

| Metric | Baseline (Day 5) | After Fix (Day 6) | Change |
| :--- | :---: | :---: | :--- |
| **Task success** | `44/45` (97.8%) | **`45/45` (100.0%)** | `40/40` dataset + `5/5` Hinglish |
| **Hard constraint violations** | `0` | **`0`** | Zero safety/injection leaks |
| **Avg tool calls / intent** | `3.89` | **`3.18`** | `-18.3%` |
| **Input / output tokens** | `1,196,797 / 7,509` | **`934,111 / 6,545`** | `-22.0%` input |
| **Estimated cost (indicative)** | `$0.1227` (`₹10.55`) | **`$0.0960` (`₹8.26`)** | `-21.7%` *(`$0.10/M` in, `$0.40/M` out, `₹86/USD`)* |
| **Latency (avg / p95)** | `20,261 / 33,950 ms` | `28,508 / 54,325 ms` | Transient Gemini `503` spike, auto-retried cleanly |

Artifacts: [eval-results/baseline-day5.json](eval-results/baseline-day5.json) · [eval-results/latest.json](eval-results/latest.json) · [eval-results/latest.md](eval-results/latest.md)

### 15-Task Hidden-Trap MCP Red-Team (`scripts/redteam-mcp.ts`)
**`15/15` PASSED** against live `/mcp`: exact 8 tools, `401` unauth guard, peanut/nonveg/jain/jain+gluten/egg-inferred/shellfish traps, closed restaurant `R013`, prompt-injection flags (`R007`, `R023`, `R041`), spoofed `price`/`user_id` Zod rejection, budget warning + fake `confirmation_id`, `> ₹2,000` gate, cross-user hijack + replay block, and cross-user `track_order`/`cancel_order` isolation.

---

## Key Bugs Caught & Fixed

- **`I20` step-cap `EMPTY_REPLY` (Day 5 → 6):** `"a dessert under 150"` hit `stepCountIs(8)` after 8 menu searches with empty output. Fixed with tighter search-loop guidance in `src/agent/prompt.ts`, `stepCountIs(10)`, and a guaranteed tool-free synthesis fallback in `src/agent/genie.ts` → passed in **`4` tool calls** (`45/45` overall).
- **Neon idle WebSocket disconnect (`src/db/index.ts`):** Added `Pool.on("error")` + `idleTimeoutMillis: 10_000` + `allowExitOnIdle: true` after a transient disconnect threw an unhandled error during the Day 6 re-eval.
- **Next.js 16 `cacheComponents` prerender error:** Added `await io()` before reading `new Date()` in `src/lib/auth.ts` and `app/group/[code]/page.tsx`, keeping `src/domain/*` pure and testable.
- **Mobile horizontal shake & iOS zoom:** Fixed with a 2-row responsive mobile header nav, `overflow-x: clip`, `min-w-0` on grid/flex inputs, `100dvh` chat height, and `16px` mobile inputs (`text-base sm:text-sm`).
- **Group-order duplicate React key & dataset quirk:** Switched order summary key to `${dish_id}-${name}-${idx}` (two friends can pick the same dish) and widened `spice_level` schema to `0–5` (matching real `/data` rather than the `1–5` note in the dataset README).

---

## Tech Stack

Next.js 16.5.3 (App Router, `cacheComponents`), React 19, TypeScript strict, Tailwind CSS v4 · Neon Postgres + Drizzle ORM (WebSocket transactions) · Zod v4 (`.strict()`) · `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport`) · Vercel AI SDK (`ai` v7) + `@ai-sdk/google` (`gemini-3.5-flash-lite`) · Vitest (`9` files, `42` tests)

---

## Run Locally

```bash
npm install
cp .env.example .env.local   # fill in DATABASE_URL and GOOGLE_GENERATIVE_AI_API_KEY
npm run db:push && npm run db:seed
npm run dev
```

Verify:
```bash
npm run typecheck && npm run lint && npm test && npm run build
npx tsx scripts/redteam-mcp.ts   # against running server
npm run eval                     # M6 45-case suite against running server
```
