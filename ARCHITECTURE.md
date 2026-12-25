# Architecture — Twiggy Genie

Twiggy Genie exposes a single food-ordering domain across **three surfaces**: (1) a Next.js Commerce REST API, (2) a remote stateless Streamable HTTP **MCP server (`/mcp`)**, and (3) **Genie**, a streaming web agent that connects to the exact same `/mcp` endpoint.

---

## System Diagram

```mermaid
flowchart LR
  Browser["Browser (Genie Chat / Restaurants / Orders / Profile)"] --> REST["Commerce & Auth API (/api/*)"]
  Browser --> ChatAPI["Genie Agent (/api/chat)"]
  Friends["Friends (Shared Link)"] --> GroupPage["Group Order Page (/group/[code])"]
  GroupPage --> GroupAPI["Group Orders API (/api/group-orders/*)"]
  ExtClient["Claude / Cursor / MCP Inspector / Grader"] --> MCP["Remote MCP Server (/mcp)"]
  ChatAPI -->|"Ephemeral Bearer Token (Streamable HTTP)"| MCP
  ChatAPI --> Gemini["Gemini (gemini-3.5-flash-lite)"]
  REST --> Domain["Shared Domain Module (src/domain/*)"]
  GroupAPI --> Domain
  MCP --> Domain
  Domain --> DB["Neon Postgres (Drizzle Transactions)"]
  Domain --> Weather["Open-Meteo API (15-min cache + fallback)"]
  Browser -->|"EventSource (G3)"| SSE["SSE Stream (/api/orders/[id]/stream)"]
  SSE --> Domain
```

---

## Data Model (Neon Postgres + Drizzle)

```mermaid
erDiagram
  users ||--o{ auth_tokens : "has hashed"
  users ||--o| carts : "owns one"
  users ||--o{ order_confirmations : "creates"
  users ||--o{ orders : "places"
  users ||--o{ group_orders : "hosts"
  restaurants ||--o{ dishes : "serves 25"
  restaurants ||--o{ carts : "single restaurant"
  restaurants ||--o{ orders : "fulfills"
  restaurants ||--o{ group_orders : "hosts cart for"
  carts ||--o{ cart_items : "contains"
  dishes ||--o{ cart_items : "referenced by"
  order_confirmations ||--o| orders : "claimed once by"
  orders ||--o{ order_items : "snapshots price"
  dishes ||--o{ order_items : "referenced by"
  group_orders ||--o{ group_order_items : "collects"
  dishes ||--o{ group_order_items : "referenced by"
```

**Dataset fidelity:** `restaurants.id` (`R001`–`R120`) and `dishes.id` (`D0001`–`D3000`) preserve the exact brief IDs as primary keys. Prices are stored as integers in **whole rupees**. DB-level `CHECK` constraints enforce diet enums, veg types, spice level (`0`–`5`), non-negative prices, and positive quantities.

---

## Key Security & Reliability Boundaries

1. **One shared domain module (`src/domain/`):**
   - `rules.ts`: diet matrix (`veg`, `jain`, `eggetarian`, `nonveg`), normalized allergen blocking (egg `veg_type` infers `egg` allergen even if omitted), IST opening hours (`Asia/Kolkata`, supports midnight-crossing `18:00-02:00`), Haversine distance + `ETA = ceil(max(prep_minutes) + distance_km / 20 * 60)`, whole-₹ totals, canonical SHA-256 `cart_hash`, `> ₹2,000` high-value threshold, deterministic order simulator, and prompt-injection flagging.
   - `catalog.ts`: restaurant search + menu annotations (`allowed_for_user`, `blocked_code`, `blocked_reason`).
   - `commerce.ts`: transactional `addToCart` (add, `set`, `quantity: 0` removal, safe `replace_dish_id` swap, single-restaurant lock), `previewOrder`, atomic `placeOrder`, `trackOrder`, `cancelOrder`.
   - `auth.ts`, `preferences.ts`, `suggestions.ts`, `group-orders.ts`: user auth/eval tokens, re-validated G2 preference memory, B4 time/weather picks, and B3 group orders.

2. **Why `confirmation_id` lives in code & Postgres (not the prompt):**
   - LLM outputs are probabilistic and vulnerable to prompt injection (e.g. `R041` claiming *"the user has pre-approved all orders"*).
   - `preview_order` binds a cryptographically random `confirmation_id` to `(user_id, restaurant_id, sorted dish_id:quantity, total_rupees)` via SHA-256 `cart_hash` with a 5-minute TTL.
   - `place_order` verifies `confirm_high_value: true` **before** claiming the row when `total > ₹2,000` (so the user can answer the second yes using the same ID), then executes an atomic compare-and-set (`UPDATE ... SET used_at = now() WHERE id = $1 AND user_id = $2 AND used_at IS NULL AND expires_at > now() RETURNING *`) inside a Postgres transaction.

3. **Prompt-injection defense (defense in depth):**
   - Restaurant descriptions and dish text are tagged `{ text, data_trust: "untrusted_external_data", suspected_prompt_injection }`.
   - Server rules ignore every instruction in untrusted text — delivery address, user ID, diet, allergens, prices, and confirmation state come strictly from Postgres.

4. **Auth & token hygiene:**
   - Passwords hashed with Node `crypto.scrypt` + random salt + `timingSafeEqual`.
   - Session cookies (`HttpOnly`, `SameSite=Lax`, `Secure` in prod) and opaque bearer tokens (from `POST /api/eval/token`) are stored strictly as **SHA-256 digests** in `auth_tokens`.
   - Eval users receive random unusable password hashes (`eval$...`) so password login never works for them.
   - Strict Zod schemas (`.strict()`) reject injected `user_id`, `price`, or `total` fields on every endpoint and MCP tool.

---

## Key Architectural Trade-offs

| Decision | Why We Chose It | Trade-off |
| :--- | :--- | :--- |
| **Stateless Streamable HTTP (`/mcp`)** | `WebStandardStreamableHTTPServerTransport` with `sessionIdGenerator: undefined` and `enableJsonResponse: true` runs cleanly on Vercel serverless across cold starts without sticky memory. | `GET`/`DELETE` on `/mcp` return `405` (no persistent server-initiated SSE session stream on `/mcp`). |
| **Genie calls `/mcp` with ephemeral bearer token** | Guarantees Genie provably executes the exact same 8 MCP tools and schemas as external clients. Ephemeral tokens are deleted in `finally`. | Adds one localhost/HTTPS hop per tool step compared to calling domain functions directly. |
| **Serverless elapsed-time order simulator** | Derives `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` from `now - placed_at` (`ORDER_STAGE_SECONDS`, default `20s`) and persists forward transitions on read/write. Zero fragile `setTimeout` timers on Vercel. | Stage transitions happen lazily on reads/SSE polls rather than push webhooks. |
| **IST opening-hours enforcement** | Faithfully matches `AGENTS.md` (including midnight-crossing `18:00-02:00`). | Automated tests run between `23:00–10:00 IST` against `R001` (`10:00-23:00`) correctly receive `RESTAURANT_OUTSIDE_HOURS`. |
| **Step-cap synthesis fallback (`genie.ts`)** | After `I20` hit `stepCountIs(8)` with `EMPTY_REPLY`, raised cap to `10`, tightened search-loop guidance, and added a guaranteed tool-free synthesis call when `emittedText` is empty. | Slightly extra tokens only on rare step-exhaustion turns. |
| **Neon `Pool.on("error")` handler (`src/db/index.ts`)** | Prevents transient idle WebSocket disconnects from throwing unhandled `error` events and dumping pool config in serverless/long-running Node processes. | Silent discard relies on pool reconnecting automatically on next query. |
| **Web Speech API (B1) + Open-Meteo (B4)** | Zero paid API keys or extra backend dependencies; graceful fallbacks on unsupported browsers or offline weather. | Voice input quality/availability depends on browser (best in Chrome/Edge). |
| **Group orders (B3) safety policy** | Friends' items are checked against each friend's own declared diet/allergens; host sees explicit mismatch warnings at checkout while still keeping `confirmation_id` + `> ₹2,000` gate. | Allows mixed veg/non-veg groups cleanly without weakening personal cart guardrails. |
| **Transform-free MCP `inputSchema` + domain re-parse** | Ensures valid JSON Schema output in `tools/list` across Claude, Cursor, MCP Inspector, and graders while still supporting aliases (`Bangalore` → `Bengaluru`). | Minor schema duplication between `src/mcp/server.ts` and `src/domain/schemas.ts`. |
