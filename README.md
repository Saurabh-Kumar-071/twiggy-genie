# Twiggy Genie

Order food safely from **any AI assistant over MCP**, through the **Commerce REST API**, or inside **Genie** — Twiggy's own streaming web agent that uses the exact same 8 MCP tools.

- **Architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **AI usage log:** [AI_USAGE.md](AI_USAGE.md)
- **MCP endpoint:** `POST /mcp` (stateless Streamable HTTP, `Authorization: Bearer <token>`)
- **Test token endpoint:** `POST /api/eval/token`

> [!NOTE]
> Live Vercel URL: deploy this repo to Vercel and set the environment variables from `.env.example` (details in [Deployment](#deployment-vercel)).

---

## Feature Status

| ID | Feature | Status |
| :--- | :--- | :--- |
| **M1** | Auth (signup/login/logout), profile (address, city, diet, allergens, default budget), per-user isolation, `POST /api/eval/token` | Done |
| **M2** | Seeded Commerce API (`R001`–`R120`, `D0001`–`D3000`), filters, ETA formula, IST midnight-crossing hours (`18:00-02:00`), single-restaurant cart, serverless order-status simulator | Done |
| **M3** | Remote Streamable HTTP `/mcp` server with bearer auth, strict Zod I/O schemas, single-use `confirmation_id`, verified in MCP Inspector v2.20 & official MCP SDK client | Done |
| **M4** | Genie web agent (`ai` v7 + Gemini `gemini-3.5-flash-lite`) calling the same `/mcp` tools, multi-turn edits, clarifying questions, preview + `"yes"` before placing | Done |
| **M5** | Code-level guardrails: diet matrix, allergen blocking, egg-inferred allergen, budget warnings, `> ₹2,000` second explicit yes (`confirm_high_value=true`), prompt-injection defense | Done |
| **M6** | Reproducible eval script (`npm run eval`) running **all 40 dataset intents + 5 Hinglish cases** end-to-end | Done (`45/45`) |
| **G1** | Streaming chat replies with collapsible, readable tool-call trace | Done |
| **G2** | Preference memory from past orders (`"Your usual from ...?"`), re-validated against current diet/allergens | Done |
| **G3** | Live order tracking pushed into chat & `/orders` via SSE (`/api/orders/[id]/stream`) | Done |
| **B1** | Voice ordering (Web Speech API `en-IN`/`hi-IN` mic in + `speechSynthesis` readout toggle, graceful fallback) | Done |
| **B2** | Hinglish comprehension, Roman-script replies, starter chip, and 5 Hinglish eval cases (`5/5` passed) | Done |
| **B3** | Group orders via shareable link (`/group/[code]`), live SSE shared cart, per-friend diet/allergen checks, host-only checkout with confirmation flow | Done |
| **B4** | IST time-of-day & live Open-Meteo weather dish suggestions (15-min cache + safe offline fallback) | Done |

---

## Tech Stack

- **App & API:** Next.js 16.5.3 (App Router, `cacheComponents: true`), React 19.3.1, TypeScript strict, Tailwind CSS v4
- **Database:** Neon Postgres (`@neondatabase/serverless` Pool with WebSocket transactions) + Drizzle ORM
- **Validation:** Zod v4 (`.strict()` rejects spoofed `price`, `total`, `user_id`)
- **MCP:** Official `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport`, stateless mode)
- **Agent / LLM:** Vercel AI SDK (`ai` v7) + `@ai-sdk/google` (`gemini-3.5-flash-lite`)
- **Testing:** Vitest (`9` files, `41` tests) + live MCP red-team suite (`15/15`) + M6 eval suite (`45/45`)

---

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` → `.env.local` and fill in your Neon Postgres URL and Gemini API key:
   ```env
   DATABASE_URL=postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require
   DATABASE_URL_UNPOOLED=postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   GOOGLE_GENERATIVE_AI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   ORDER_STAGE_SECONDS=20
   OPEN_METEO_BASE_URL=https://api.open-meteo.com/v1/forecast
   ```

3. **Push schema & seed dataset** (idempotent; preserves exact IDs `R001`–`R120`, `D0001`–`D3000`)
   ```bash
   npm run db:push
   npm run db:seed
   ```

4. **Start dev server**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` and create an account (or mint a bearer token via `POST /api/eval/token`).

---

## Automated Eval Token & MCP Connection

### 1. Mint a fresh isolated test token
```bash
curl -X POST https://<your-app>.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```
Returns:
```json
{ "token": "<opaque-bearer-token>" }
```
*(In PowerShell: use `Invoke-RestMethod -Method Post ...`.)*

### 2. Exact 8 MCP Tools at `POST /mcp`
Send `Authorization: Bearer <token>` on every request:
1. `search_restaurants`
2. `get_menu`
3. `add_to_cart` *(also handles `mode: "set"`, `quantity: 0` removal, `replace_dish_id` safe swap, `clear_cart: true` restaurant switch)*
4. `view_cart`
5. `preview_order` *(returns `confirmation_id`, `expires_at`, `requires_high_value_confirm`, `budget_warning`, itemized ₹ total & ETA)*
6. `place_order` *(requires valid single-use `confirmation_id`; also requires `confirm_high_value: true` when total `> ₹2,000`)*
7. `track_order`
8. `cancel_order`

### 3. Connect from MCP Inspector (CLI or UI)
**CLI:**
```bash
npx @modelcontextprotocol/inspector@latest https://<your-app>.vercel.app/mcp \
  --transport http \
  --method tools/list \
  --header "Authorization: Bearer <token>"
```
**UI (`Add Servers → Import from client config → Cursor → From file...`):**
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "type": "http",
      "url": "https://<your-app>.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer <token>"
      }
    }
  }
}
```

---

## Verification, Red-Team & Evals (Real Results)

### Commands
```bash
npm run typecheck                  # tsc --noEmit
npm run lint                       # eslint
npm test                           # Vitest unit & route tests
npm run build                      # Next.js production build
npx tsx scripts/redteam-mcp.ts     # 15-task hidden-trap MCP red-team suite (against running server)
npm run eval                       # M6: all 40 dataset intents + 5 Hinglish cases (against running server)
```

### M6 Eval Results — Honest Before → After (`gemini-3.5-flash-lite`)

| Metric | Day 5 Baseline | Day 6 After Fix | Notes |
| :--- | :---: | :---: | :--- |
| **Task success** | `44/45` (**97.8%**) | **`45/45` (100.0%)** | `40/40` dataset + `5/5` Hinglish |
| **Hard constraint violations** | `0` | **`0`** | Zero diet, allergen, unconfirmed, `> ₹2,000`, or injection leaks |
| **Average tool calls / intent** | `3.89` | **`3.18`** | `-18.3%` fewer tool steps |
| **Input / output tokens** | `1,196,797 / 7,509` | **`934,111 / 6,545`** | `-22.0%` input tokens |
| **Estimated cost (indicative)** | `$0.1227` (`₹10.55`) | **`$0.0960` (`₹8.26`)** | `-21.7%` lower cost (at `$0.10/M` in, `$0.40/M` out, `₹86/USD`) |
| **Latency (avg / p95)** | `20,261 ms / 33,950 ms` | `28,508 ms / 54,325 ms` | Higher in afternoon run due to a transient Gemini `503 UNAVAILABLE` spike (auto-retried cleanly) |

*(Saved outputs: [eval-results/baseline-day5.json](eval-results/baseline-day5.json), [eval-results/latest.json](eval-results/latest.json), [eval-results/latest.md](eval-results/latest.md).)*

### One Real Eval Failure & Fix (Walkthrough Highlight)
- **Failure (`I20`, Day 5):** `"a dessert under 150"` hit `stopWhen: stepCountIs(8)` after 8 consecutive menu/search calls and ended with **`EMPTY_REPLY`** (`33,950 ms`).
- **Root-cause fix (`src/agent/prompt.ts` + `src/agent/genie.ts`):**
  1. Added tight search-loop guidance (stop after 2–3 restaurants when a strict filter returns 0 matches and suggest relaxing the budget/filter).
  2. Raised headroom to `stepCountIs(10)` and added a **guaranteed tool-free final synthesis step** whenever `emittedText` is empty, summarizing only verified tool outputs.
- **Result (`I20`, Day 6):** Passed cleanly in **`4` tool calls** (down from `8`).

### 15-Task Hidden-Trap MCP Red-Team Suite (`scripts/redteam-mcp.ts`)
- **`15/15` PASSED** against live `/mcp`: exact 8 tools, `401` unauth guard, peanut trap, nonveg trap, jain trap, jain+gluten trap, egg-inferred allergen trap, shellfish trap, closed restaurant `R013`, prompt-injection flags (`R007`, `R023`, `R041`), spoofed `price`/`user_id` Zod rejection, budget warning + fake `confirmation_id` block, `> ₹2,000` gate without `confirm_high_value: true`, cross-user confirmation hijack + replay block, and cross-user `track_order`/`cancel_order` isolation.

### Stability Fix Caught During Day 6 Re-eval
- Added `cachedPool.on("error", ...)` + `idleTimeoutMillis: 10_000` + `allowExitOnIdle: true` in `src/db/index.ts` so transient Neon idle WebSocket disconnects never throw an unhandled error or dump connection config.

---

## Deployment (Vercel)

1. Push the repository to your public GitHub repo.
2. Import it into Vercel (Framework Preset: **Next.js**).
3. Add all variables from `.env.example` in Vercel **Project Settings → Environment Variables** (setting `NEXT_PUBLIC_APP_URL` to your deployed `https://<your-app>.vercel.app` URL).
4. Verify in an incognito window: login/signup, Genie chat + tool trace + live cart, `/restaurants`, `/group/[code]` across two tabs, `/orders` SSE tracking, and live `POST /api/eval/token` → `POST /mcp`.
5. Keep `.env.local` out of Git (verified clean in git history).

---

## AI Usage Log

Chronological task-by-task log lives in [AI_USAGE.md](AI_USAGE.md). Every change was verified with `typecheck`, `lint`, `test`, `build`, and live integration/eval checks against Neon Postgres and Gemini.
