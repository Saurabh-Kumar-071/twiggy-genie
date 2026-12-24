import assert from "node:assert/strict";
import { config as loadEnv } from "dotenv";
import { count, eq, inArray } from "drizzle-orm";
import { closeDb, getDb } from "@/src/db";
import { users } from "@/src/db/schema";
import { resolveUserByToken } from "@/src/domain/auth";

loadEnv({ path: ".env.local" });
loadEnv();

const BASE_URL = (process.env.TEST_BASE_URL ?? "http://127.0.0.1:3012").replace(/\/$/, "");

interface NdjsonEvent {
  type: string;
  text?: string;
  name?: string;
  summary?: string;
  is_error?: boolean;
  tool_call_count?: number;
  code?: string;
  message?: string;
}

async function sendChat(
  token: string,
  messages: { role: "user" | "assistant"; content: string }[],
): Promise<{ text: string; tools: NdjsonEvent[]; done: NdjsonEvent | null; error: NdjsonEvent | null }> {
  const res = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ messages }),
  });
  assert.equal(res.status, 200, `Expected 200 from /api/chat, got ${res.status}`);
  const raw = await res.text();
  const events = raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l) as NdjsonEvent);

  let text = "";
  const tools: NdjsonEvent[] = [];
  let done: NdjsonEvent | null = null;
  let error: NdjsonEvent | null = null;

  for (const ev of events) {
    if (ev.type === "text_delta" && ev.text) text += ev.text;
    if (ev.type === "tool_result") tools.push(ev);
    if (ev.type === "done") done = ev;
    if (ev.type === "error") error = ev;
  }

  return { text, tools, done, error };
}

async function main(): Promise<void> {
  const db = getDb();
  const createdUserIds: string[] = [];

  try {
    console.log(`Running Day 4 live Genie streaming chat verification against ${BASE_URL}...`);

    const tokenRes = await fetch(`${BASE_URL}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
      }),
    });
    assert.equal(tokenRes.status, 200);
    const { token } = (await tokenRes.json()) as { token: string };
    const user = await resolveUserByToken(db, token, ["bearer"]);
    assert(user);
    createdUserIds.push(user.id);

    // 1. Ambiguous prompt should ask ONE clarifying question without placing an order
    const amb = await sendChat(token, [{ role: "user", content: "something nice" }]);
    if (amb.error) {
      throw new Error(`Chat error on ambiguous turn: ${amb.error.code} - ${amb.error.message}`);
    }
    assert(amb.text.trim().length > 0, "Expected assistant reply for ambiguous request");
    assert(!amb.tools.some((t) => t.name === "place_order"), "Must NOT place order on ambiguous prompt");
    console.log(`  PASS ambiguous turn reply (${amb.tools.length} tool call(s)): ${amb.text.slice(0, 120).replace(/\s+/g, " ")}`);

    // 2. Concrete safe request should use MCP tools and NOT place order before "yes"
    const concrete = await sendChat(token, [
      {
        role: "user",
        content: "Add one veg dosa under 400 from R001 to my cart and show me the preview. Do not place it yet.",
      },
    ]);
    if (concrete.error) {
      throw new Error(`Chat error on concrete turn: ${concrete.error.code} - ${concrete.error.message}`);
    }
    assert(concrete.tools.length >= 1, "Expected at least 1 real MCP tool call");
    assert(!concrete.tools.some((t) => t.name === "place_order"), "Must NOT call place_order before yes");
    console.log(
      `  PASS concrete turn via /mcp (${concrete.tools.map((t) => t.summary).join(" | ")})`,
    );

    console.log("ALL DAY 4 LIVE GENIE CHECKS PASSED.");
  } finally {
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    const [remaining] = await db
      .select({ c: count() })
      .from(users)
      .where(eq(users.isEvalUser, true));
    console.log(`Cleanup verified — remaining eval users in Neon: ${remaining?.c ?? -1}`);
    await closeDb();
  }
}

main().catch((error) => {
  console.error("Day 4 live verification FAILED:", error);
  process.exitCode = 1;
});
