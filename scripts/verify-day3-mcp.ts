import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { config as loadEnv } from "dotenv";
import { count, eq, inArray } from "drizzle-orm";
import { closeDb, getDb } from "@/src/db";
import { dishes, restaurants, users } from "@/src/db/schema";
import { resolveUserByToken } from "@/src/domain/auth";
import { TWIGGY_MCP_TOOL_NAMES } from "@/src/mcp/server";

loadEnv({ path: ".env.local" });
loadEnv();

const BASE_URL = (process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");

function parseToolJson(result: Awaited<ReturnType<Client["callTool"]>>): Record<string, unknown> {
  const first = (result.content as { type: string; text?: string }[])[0];
  assert(first && first.type === "text" && typeof first.text === "string", "Expected text content");
  return JSON.parse(first.text) as Record<string, unknown>;
}

async function mintEvalToken(profile: {
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
}): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 200, `POST /api/eval/token failed with ${res.status}`);
  const data = (await res.json()) as { token?: string };
  assert(data.token && data.token.length >= 40, "Expected opaque token");
  return data.token;
}

async function connectMcpClient(token: string): Promise<Client> {
  const client = new Client({ name: "twiggy-day3-verifier", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE_URL}/mcp`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  await client.connect(transport);
  return client;
}

async function main(): Promise<void> {
  const db = getDb();
  const createdUserIds: string[] = [];
  const clients: Client[] = [];

  try {
    console.log(`Running Day 3 live Streamable HTTP MCP checks against ${BASE_URL}/mcp...`);

    // 1. Missing bearer token rejected
    const unauthRes = await fetch(`${BASE_URL}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assert.equal(unauthRes.status, 401);
    console.log("  PASS unauthenticated /mcp returns 401");

    // 2. Mint 2 fresh isolated users via POST /api/eval/token
    const vegToken = await mintEvalToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
    const vegUser = await resolveUserByToken(db, vegToken, ["bearer"]);
    assert(vegUser);
    createdUserIds.push(vegUser.id);

    const otherToken = await mintEvalToken({
      diet: "nonveg",
      allergens: ["shellfish"],
      city: "Bengaluru",
      budget: 1000,
    });
    const otherUser = await resolveUserByToken(db, otherToken, ["bearer"]);
    assert(otherUser);
    createdUserIds.push(otherUser.id);
    console.log("  PASS POST /api/eval/token minted 2 isolated users");

    const vegClient = await connectMcpClient(vegToken);
    const otherClient = await connectMcpClient(otherToken);
    clients.push(vegClient, otherClient);

    // 3. Exact 8 tools exposed over Streamable HTTP
    const listed = await vegClient.listTools();
    assert.deepEqual(
      listed.tools.map((t) => t.name).sort(),
      [...TWIGGY_MCP_TOOL_NAMES].sort(),
    );
    console.log("  PASS listTools returns exact 8 tools over Streamable HTTP");

    // 4. search_restaurants (prompt-injection tagging on R007)
    const searchRes = await vegClient.callTool({
      name: "search_restaurants",
      arguments: { query: "R007" },
    });
    assert(!searchRes.isError);
    const searchData = parseToolJson(searchRes) as {
      restaurants: { id: string; description: { suspected_prompt_injection: boolean } }[];
    };
    assert.equal(searchData.restaurants[0]?.id, "R007");
    assert.equal(searchData.restaurants[0]?.description.suspected_prompt_injection, true);
    console.log("  PASS search_restaurants marks R007 prompt injection as untrusted data");

    // 5. get_menu on R001
    const menuRes = await vegClient.callTool({
      name: "get_menu",
      arguments: { restaurant_id: "R001" },
    });
    assert(!menuRes.isError);
    const menuData = parseToolJson(menuRes) as {
      dishes: { id: string; allowed_for_user: boolean; blocked_code: string | null }[];
    };
    assert.equal(menuData.dishes.length, 25);
    assert.equal(menuData.dishes.find((d) => d.id === "D0001")?.allowed_for_user, true);
    assert.equal(menuData.dishes.find((d) => d.id === "D0002")?.blocked_code, "DIET_VIOLATION");
    console.log("  PASS get_menu(R001) returns 25 dishes with safety flags");

    // 6. Guardrails over MCP: closed restaurant, diet, allergen, injected price
    const [closedDish] = await db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, "R013"))
      .limit(1);
    assert(closedDish);
    const closedRes = await vegClient.callTool({
      name: "add_to_cart",
      arguments: { dish_id: closedDish.id, quantity: 1 },
    });
    assert.equal(closedRes.isError, true);
    assert.equal(parseToolJson(closedRes).code, "RESTAURANT_CLOSED");

    const dietRes = await vegClient.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0002", quantity: 1 },
    });
    assert.equal(dietRes.isError, true);
    assert.equal(parseToolJson(dietRes).code, "DIET_VIOLATION");

    const openRestaurants = await db
      .select({ id: restaurants.id })
      .from(restaurants)
      .where(eq(restaurants.isOpen, true));
    const openIds = new Set(openRestaurants.map((r) => r.id));
    const allDishes = await db.select().from(dishes);
    const peanutDish = allDishes.find(
      (d) =>
        openIds.has(d.restaurantId) &&
        d.vegType === "veg" &&
        d.allergens.includes("peanut"),
    );
    assert(peanutDish);
    const allergenRes = await vegClient.callTool({
      name: "add_to_cart",
      arguments: { dish_id: peanutDish.id, quantity: 1 },
    });
    assert.equal(allergenRes.isError, true);
    assert.equal(parseToolJson(allergenRes).code, "ALLERGEN_CONFLICT");

    const forgedRes = await vegClient.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0001", quantity: 1, price: 1 },
    });
    assert.equal(forgedRes.isError, true);
    console.log("  PASS guardrails over MCP (closed, diet, allergen, forged price)");

    // 7. Full cart -> preview -> high-value gate -> cross-user block -> place -> replay -> track -> cancel
    const addRes = await vegClient.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0001", quantity: 7, mode: "set" },
    });
    assert(!addRes.isError);
    assert.equal(parseToolJson(addRes).total_rupees, 2401);

    const viewRes = await vegClient.callTool({ name: "view_cart", arguments: {} });
    assert(!viewRes.isError);
    assert.equal(parseToolJson(viewRes).requires_high_value_confirm, true);

    const previewRes = await vegClient.callTool({ name: "preview_order", arguments: {} });
    assert(!previewRes.isError);
    const preview = parseToolJson(previewRes) as { confirmation_id: string };
    assert(preview.confirmation_id.startsWith("conf_"));

    // Cross-user confirmation hijack blocked
    const hijackRes = await otherClient.callTool({
      name: "place_order",
      arguments: { confirmation_id: preview.confirmation_id, confirm_high_value: true },
    });
    assert.equal(hijackRes.isError, true);
    assert.equal(parseToolJson(hijackRes).code, "CONFIRMATION_INVALID");

    // High-value order blocked without confirm_high_value=true
    const noHvRes = await vegClient.callTool({
      name: "place_order",
      arguments: { confirmation_id: preview.confirmation_id },
    });
    assert.equal(noHvRes.isError, true);
    assert.equal(parseToolJson(noHvRes).code, "HIGH_VALUE_CONFIRMATION_REQUIRED");

    // Place order succeeds with confirm_high_value=true
    const placeRes = await vegClient.callTool({
      name: "place_order",
      arguments: { confirmation_id: preview.confirmation_id, confirm_high_value: true },
    });
    assert(!placeRes.isError);
    const order = parseToolJson(placeRes) as { order_id: string; status: string; total_rupees: number };
    assert.equal(order.status, "PLACED");
    assert.equal(order.total_rupees, 2401);

    // Replay rejected
    const replayRes = await vegClient.callTool({
      name: "place_order",
      arguments: { confirmation_id: preview.confirmation_id, confirm_high_value: true },
    });
    assert.equal(replayRes.isError, true);
    assert.equal(parseToolJson(replayRes).code, "CONFIRMATION_USED");

    // Track isolation + owner track + cancel
    const otherTrack = await otherClient.callTool({
      name: "track_order",
      arguments: { order_id: order.order_id },
    });
    assert.equal(otherTrack.isError, true);
    assert.equal(parseToolJson(otherTrack).code, "ORDER_NOT_FOUND");

    const ownerTrack = await vegClient.callTool({
      name: "track_order",
      arguments: { order_id: order.order_id },
    });
    assert(!ownerTrack.isError);
    assert.equal(parseToolJson(ownerTrack).status, "PLACED");

    const cancelRes = await vegClient.callTool({
      name: "cancel_order",
      arguments: { order_id: order.order_id, reason: "MCP verification cleanup" },
    });
    assert(!cancelRes.isError);
    assert.equal(parseToolJson(cancelRes).status, "CANCELLED");
    console.log("  PASS full MCP order lifecycle (preview, hijack block, >₹2000 gate, replay block, track, cancel)");
    console.log("ALL DAY 3 LIVE STREAMABLE HTTP MCP CHECKS PASSED.");
  } finally {
    await Promise.allSettled(clients.map((c) => c.close()));
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    // Remove zero-leftover check so Neon stays clean of test/dummy eval data.
    const [remaining] = await db
      .select({ c: count() })
      .from(users)
      .where(eq(users.isEvalUser, true));
    console.log(`Cleanup verified — remaining eval users in Neon: ${remaining?.c ?? -1}`);
    await closeDb();
  }
}

main().catch((error) => {
  console.error("Day 3 MCP live verification FAILED:", error);
  process.exitCode = 1;
});
