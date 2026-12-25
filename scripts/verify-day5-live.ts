import assert from "node:assert/strict";
import { config as loadEnv } from "dotenv";
import { inArray } from "drizzle-orm";
import { closeDb, getDb } from "@/src/db";
import { groupOrders, users } from "@/src/db/schema";
import { resolveUserByToken } from "@/src/domain/auth";

loadEnv({ path: ".env.local" });
loadEnv();

const BASE_URL = (process.env.TEST_BASE_URL ?? "http://127.0.0.1:3013").replace(
  /\/$/,
  "",
);

async function main(): Promise<void> {
  const db = getDb();
  const createdUserIds: string[] = [];
  const createdGroupCodes: string[] = [];

  try {
    console.log("Running Day 5 live B3 (Group Orders) + B4 (Suggestions) checks...");

    // Mint host & non-host users
    const hostTokenRes = await fetch(`${BASE_URL}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
      }),
    });
    assert.equal(hostTokenRes.status, 200);
    const { token: hostToken } = (await hostTokenRes.json()) as { token: string };
    const hostUser = await resolveUserByToken(db, hostToken, ["bearer"]);
    assert(hostUser);
    createdUserIds.push(hostUser.id);

    const otherTokenRes = await fetch(`${BASE_URL}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 500,
      }),
    });
    const { token: otherToken } = (await otherTokenRes.json()) as { token: string };
    const otherUser = await resolveUserByToken(db, otherToken, ["bearer"]);
    assert(otherUser);
    createdUserIds.push(otherUser.id);

    // 1. B4 Suggestions (time + Open-Meteo weather with graceful fallback)
    const sugRes = await fetch(`${BASE_URL}/api/suggestions`, {
      headers: { Authorization: `Bearer ${hostToken}` },
    });
    assert.equal(sugRes.status, 200);
    const sugData = (await sugRes.json()) as {
      city: string;
      time_bucket: string;
      weather: { source: string; label: string };
      suggestions: { dish_id: string }[];
    };
    assert.equal(sugData.city, "Bengaluru");
    assert(sugData.suggestions.length >= 1, "Expected at least 1 safe suggestion");
    console.log(
      `  PASS B4 suggestions (${sugData.time_bucket}, weather=${sugData.weather.source}:${sugData.weather.label}, ${sugData.suggestions.length} picks)`,
    );

    // 2. B3 Group Orders: create on R001 (Wait: open 10:00-23:00 IST — it's ~10:05 AM IST so open!)
    const createRes = await fetch(`${BASE_URL}/api/group-orders`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hostToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ restaurant_id: "R001", title: "Team Lunch" }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { code: string; restaurant: { id: string } };
    createdGroupCodes.push(created.code);

    // Friend blocked on allergen / diet violation
    const badFriendRes = await fetch(
      `${BASE_URL}/api/group-orders/${created.code}/items`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participant_name: "Priya",
          dish_id: "D0002", // Chettinad Chicken
          quantity: 1,
          diet: "veg",
          allergens: [],
        }),
      },
    );
    assert.equal(badFriendRes.status, 400);
    assert.equal(((await badFriendRes.json()) as { code: string }).code, "DIET_VIOLATION");

    // Valid friend adds 7x D0001 (₹2,401 -> tests >₹2,000 gate on group checkout!)
    const goodFriendRes = await fetch(
      `${BASE_URL}/api/group-orders/${created.code}/items`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participant_name: "Aman",
          dish_id: "D0001",
          quantity: 7,
          diet: "veg",
          allergens: ["peanut"],
        }),
      },
    );
    assert.equal(goodFriendRes.status, 200);
    const updatedGroup = (await goodFriendRes.json()) as { total_rupees: number };
    assert.equal(updatedGroup.total_rupees, 2401);

    // Non-host blocked from checkout
    const nonHostRes = await fetch(
      `${BASE_URL}/api/group-orders/${created.code}/checkout`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${otherToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "preview" }),
      },
    );
    assert.equal(nonHostRes.status, 403);
    assert.equal(((await nonHostRes.json()) as { code: string }).code, "HOST_ONLY");

    // Host preview -> high-value blocked without confirm_high_value -> succeeds with true
    const previewRes = await fetch(
      `${BASE_URL}/api/group-orders/${created.code}/checkout`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${hostToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "preview" }),
      },
    );
    assert.equal(previewRes.status, 200);
    const preview = (await previewRes.json()) as {
      confirmation_id: string;
      requires_high_value_confirm: boolean;
    };
    assert.equal(preview.requires_high_value_confirm, true);

    const noHvRes = await fetch(
      `${BASE_URL}/api/group-orders/${created.code}/checkout`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${hostToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "place",
          confirmation_id: preview.confirmation_id,
        }),
      },
    );
    assert.equal(noHvRes.status, 400);
    assert.equal(
      ((await noHvRes.json()) as { code: string }).code,
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
    );

    const placeRes = await fetch(
      `${BASE_URL}/api/group-orders/${created.code}/checkout`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${hostToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "place",
          confirmation_id: preview.confirmation_id,
          confirm_high_value: true,
        }),
      },
    );
    assert.equal(placeRes.status, 201);
    console.log("  PASS B3 group order (create, friend diet block, host-only, >₹2000 gate, place)");
    console.log("ALL DAY 5 LIVE B3/B4 CHECKS PASSED.");
  } finally {
    if (createdGroupCodes.length > 0) {
      await db.delete(groupOrders).where(inArray(groupOrders.code, createdGroupCodes));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    console.log(`Cleaned up ${createdUserIds.length} temp users and ${createdGroupCodes.length} temp group orders.`);
    await closeDb();
  }
}

main().catch((error) => {
  console.error("Day 5 live verification FAILED:", error);
  process.exitCode = 1;
});
