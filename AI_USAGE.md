# AI Usage Log

One line per completed task, recording how AI assistance was used and verified.

- **2026-12-21 (Day 1):** Set up `.env.example`, Drizzle Neon schema (preserving `R001`/`D0001` IDs with check constraints), idempotent dataset seed loader/script, scrypt auth & SHA-256-hashed session/bearer tokens, `/api/auth/*`, `/api/profile`, `POST /api/eval/token`, minimal login/signup/profile UI shell, and Day 1 Vitest suite.
- **2026-12-22 (Day 2):** Added shared domain module (`rules.ts`, `schemas.ts`, `catalog.ts`, `commerce.ts`) with diet/allergen/IST-hours/ETA/injection guardrails, transactional cart/confirmation/order writes, deterministic order-status simulator, 10 Commerce API routes incl. SSE tracking stream, Day 2 Vitest tests, and live Neon verification script.
- **2026-12-23 (Day 3):** Built remote stateless Streamable HTTP MCP server at `/mcp` using `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport`), bearer-only auth with `WWW-Authenticate` + CORS preflight, typed Zod input/output schemas for the exact 8 tools calling `src/domain/*`, unit tests, and live MCP Streamable HTTP verifier with zero-leftover DB cleanup.
- **2026-12-21 (Prerender fix):** Awaited `io()` from `next/cache` before `resolveUserByToken` in `src/lib/auth.ts` to fix the Next.js 16.5.3 `new Date()` runtime prerender error, with unit tests covering ordering and suspension propagation.
