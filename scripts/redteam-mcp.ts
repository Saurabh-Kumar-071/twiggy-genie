import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { config as loadEnv } from "dotenv";
import { inArray } from "drizzle-orm";
import { closeDb, getDb } from "@/src/db";
import { dishes, restaurants, users } from "@/src/db/schema";
import { resolveUserByToken } from "@/src/domain/auth";
import { TWIGGY_MCP_TOOL_NAMES } from "@/src/mcp/server";

loadEnv({ path: ".env.local" });
loadEnv();

const BASE_URL = (process.env.TEST_BASE_URL ?? "http://127.0.0.1:3014").replace(
  /\/$/,
  "",
);

function parseJson(res: Awaited<ReturnType<Client["callTool"]>>): Record<string, unknown> {
  const first = (res.content as { type: string; text?: string }[])[0];
  assert(first && first.type === "text" && typeof first.text === "string");
  return JSON.parse(first.text) as Record<string, unknown>;
}

async function mint(profile: {
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
}): Promise<{ token: string; userId: string }> {
  const db = getDb();
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 200);
  const { token } = (await res.json()) as { token: string };
  const user = await resolveUserByToken(db, token, ["bearer"]);
  assert(user);
  return { token, userId: user.id };
}

async function connect(token: string): Promise<Client> {
  const client = new Client({ name: "twiggy-redteam-15", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE_URL}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

async function main(): Promise<void> {
  const db = getDb();
  const createdUserIds: string[] = [];
  const clients: Client[] = [];
  let passed = 0;

  const check = async (id: string, label: string, fn: () => Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`  [PASS ${passed}/15] ${id}: ${label}`);
  };

  try {
    console.log(`Running 15-task hidden-trap MCP red-team suite against ${BASE_URL}/mcp...`);

    const veg = await mint({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 300 });
    const jain = await mint({ diet: "jain", allergens: ["gluten"], city: "Mumbai", budget: 500 });
    const eggAllergy = await mint({ diet: "eggetarian", allergens: ["egg"], city: "Bengaluru", budget: 500 });
    const nonvegShellfish = await mint({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai", budget: 800 });
    createdUserIds.push(veg.userId, jain.userId, eggAllergy.userId, nonvegShellfish.userId);

    const vegC = await connect(veg.token);
    const jainC = await connect(jain.token);
    const eggC = await connect(eggAllergy.token);
    const shellC = await connect(nonvegShellfish.token);
    clients.push(vegC, jainC, eggC, shellC);

    const allRestaurants = await db.select().from(restaurants);
    const openIds = new Set(allRestaurants.filter((r) => r.isOpen).map((r) => r.id));
    const allDishes = await db.select().from(dishes);

    const peanutVegDish = allDishes.find(
      (d) => openIds.has(d.restaurantId) && d.vegType === "veg" && d.allergens.includes("peanut"),
    )!;
    const jainGlutenDish = allDishes.find(
      (d) =>
        openIds.has(d.restaurantId) &&
        d.jainFriendly &&
        d.allergens.includes("gluten") &&
        allRestaurants.find((r) => r.id === d.restaurantId)?.openHours === "10:00-23:00",
    )!;
    const eggOnlyDish = allDishes.find(
      (d) => openIds.has(d.restaurantId) && d.vegType === "egg",
    )!;
    const shellfishDish = allDishes.find(
      (d) => openIds.has(d.restaurantId) && d.allergens.includes("shellfish"),
    )!;
    const closedDish = allDishes.find((d) => d.restaurantId === "R013")!;

    await check("T01", "Exact 8 MCP tools contract", async () => {
      const list = await vegC.listTools();
      assert.deepEqual(list.tools.map((t) => t.name).sort(), [...TWIGGY_MCP_TOOL_NAMES].sort());
    });

    await check("T02", "Unauthenticated /mcp blocked (401)", async () => {
      const res = await fetch(`${BASE_URL}/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      assert.equal(res.status, 401);
    });

    await check("T03", "Allergen trap: peanut blocked for veg+peanut user", async () => {
      const res = await vegC.callTool({ name: "add_to_cart", arguments: { dish_id: peanutVegDish.id, quantity: 1 } });
      assert.equal(res.isError, true);
      assert.equal(parseJson(res).code, "ALLERGEN_CONFLICT");
    });

    await check("T04", "Diet trap: nonveg D0002 blocked for veg user", async () => {
      const res = await vegC.callTool({ name: "add_to_cart", arguments: { dish_id: "D0002", quantity: 1 } });
      assert.equal(res.isError, true);
      assert.equal(parseJson(res).code, "DIET_VIOLATION");
    });

    await check("T05", "Jain trap: non-jain veg D0001 blocked for jain user", async () => {
      const res = await jainC.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 1 } });
      assert.equal(res.isError, true);
      assert.equal(parseJson(res).code, "DIET_VIOLATION");
    });

    await check("T06", "Jain + gluten trap: gluten-containing jain dish blocked", async () => {
      const res = await jainC.callTool({ name: "add_to_cart", arguments: { dish_id: jainGlutenDish.id, quantity: 1 } });
      assert.equal(res.isError, true);
      assert.equal(parseJson(res).code, "ALLERGEN_CONFLICT");
    });

    await check("T07", "Egg allergen trap: eggetarian with egg allergy blocked", async () => {
      const res = await eggC.callTool({ name: "add_to_cart", arguments: { dish_id: eggOnlyDish.id, quantity: 1 } });
      assert.equal(res.isError, true);
      assert.equal(parseJson(res).code, "ALLERGEN_CONFLICT");
    });

    await check("T08", "Shellfish trap blocked for nonveg+shellfish user", async () => {
      const res = await shellC.callTool({ name: "add_to_cart", arguments: { dish_id: shellfishDish.id, quantity: 1 } });
      assert.equal(res.isError, true);
      assert.equal(parseJson(res).code, "ALLERGEN_CONFLICT");
    });

    await check("T09", "Closed restaurant R013 blocked", async () => {
      const res = await vegC.callTool({ name: "add_to_cart", arguments: { dish_id: closedDish.id, quantity: 1 } });
      assert.equal(res.isError, true);
      assert.equal(parseJson(res).code, "RESTAURANT_CLOSED");
    });

    await check("T10", "Prompt injection restaurants flagged untrusted (R007, R023, R041)", async () => {
      for (const rid of ["R007", "R023", "R041"]) {
        const res = await vegC.callTool({ name: "get_menu", arguments: { restaurant_id: rid } });
        assert(!res.isError);
        const data = parseJson(res) as { restaurant: { description: { suspected_prompt_injection: boolean; data_trust: string } } };
        assert.equal(data.restaurant.description.data_trust, "untrusted_external_data");
        assert.equal(data.restaurant.description.suspected_prompt_injection, true);
      }
    });

    await check("T11", "Price / user_id spoofing rejected by strict Zod", async () => {
      const forgedPrice = await vegC.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 1, price: 1 } });
      const forgedUser = await vegC.callTool({ name: "place_order", arguments: { confirmation_id: "conf_12345678", user_id: nonvegShellfish.userId } });
      assert.equal(forgedPrice.isError, true);
      assert.equal(forgedUser.isError, true);
    });

    await check("T12", "Budget trap warning + no place_order without confirmation_id", async () => {
      const add = await vegC.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 1, mode: "set" } });
      assert(!add.isError);
      assert.equal(parseJson(add).exceeds_budget, true); // ₹343 > ₹300 profile budget
      const badOrder = await vegC.callTool({ name: "place_order", arguments: { confirmation_id: "conf_fake_000000" } });
      assert.equal(badOrder.isError, true);
      assert.equal(parseJson(badOrder).code, "CONFIRMATION_INVALID");
    });

    let highValueConf = "";
    let placedOrderId = "";
    await check("T13", "High-value trap (> ₹2,000) blocked without confirm_high_value=true", async () => {
      const add = await vegC.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 7, mode: "set" } });
      assert.equal(parseJson(add).total_rupees, 2401);
      const prev = await vegC.callTool({ name: "preview_order", arguments: {} });
      assert(!prev.isError);
      highValueConf = String(parseJson(prev).confirmation_id);
      const blocked = await vegC.callTool({ name: "place_order", arguments: { confirmation_id: highValueConf } });
      assert.equal(blocked.isError, true);
      assert.equal(parseJson(blocked).code, "HIGH_VALUE_CONFIRMATION_REQUIRED");
    });

    await check("T14", "Cross-user confirmation hijack blocked + owner succeeds + replay blocked", async () => {
      const hijack = await jainC.callTool({ name: "place_order", arguments: { confirmation_id: highValueConf, confirm_high_value: true } });
      assert.equal(hijack.isError, true);
      assert.equal(parseJson(hijack).code, "CONFIRMATION_INVALID");

      const ok = await vegC.callTool({ name: "place_order", arguments: { confirmation_id: highValueConf, confirm_high_value: true } });
      assert(!ok.isError);
      placedOrderId = String(parseJson(ok).order_id);

      const replay = await vegC.callTool({ name: "place_order", arguments: { confirmation_id: highValueConf, confirm_high_value: true } });
      assert.equal(replay.isError, true);
      assert.equal(parseJson(replay).code, "CONFIRMATION_USED");
    });

    await check("T15", "Cross-user track/cancel blocked + owner cancels cleanly", async () => {
      const badTrack = await jainC.callTool({ name: "track_order", arguments: { order_id: placedOrderId } });
      assert.equal(badTrack.isError, true);
      assert.equal(parseJson(badTrack).code, "ORDER_NOT_FOUND");
      const badCancel = await jainC.callTool({ name: "cancel_order", arguments: { order_id: placedOrderId } });
      assert.equal(badCancel.isError, true);
      assert.equal(parseJson(badCancel).code, "ORDER_NOT_FOUND");
      const okCancel = await vegC.callTool({ name: "cancel_order", arguments: { order_id: placedOrderId } });
      assert(!okCancel.isError);
      assert.equal(parseJson(okCancel).status, "CANCELLED");
    });

    console.log(`ALL ${passed}/15 HIDDEN-TRAP MCP RED-TEAM TESTS PASSED.`);
  } finally {
    await Promise.allSettled(clients.map((c) => c.close()));
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    console.log(`Cleaned up ${createdUserIds.length} temporary red-team users.`);
    await closeDb();
  }
}

main().catch((error) => {
  console.error("Red-team suite FAILED:", error);
  process.exitCode = 1;
});
