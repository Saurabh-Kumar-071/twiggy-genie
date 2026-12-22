import assert from "node:assert/strict";
import { config as loadEnv } from "dotenv";
import { eq, inArray } from "drizzle-orm";
import { closeDb, getDb } from "@/src/db";
import { dishes, restaurants, users } from "@/src/db/schema";
import { createEvalUserToken, resolveUserByToken } from "@/src/domain/auth";
import { getMenu, searchRestaurants } from "@/src/domain/catalog";
import {
  addToCart,
  cancelOrder,
  placeOrder,
  previewOrder,
  trackOrder,
  viewCart,
} from "@/src/domain/commerce";
import { AppError } from "@/src/lib/errors";

loadEnv({ path: ".env.local" });
loadEnv();

async function expectErrorCode(
  label: string,
  fn: () => Promise<unknown>,
  expectedCode: string,
): Promise<void> {
  try {
    await fn();
  } catch (error) {
    assert(
      error instanceof AppError,
      `${label}: expected AppError(${expectedCode}), got ${String(error)}`,
    );
    assert.equal(
      error.code,
      expectedCode,
      `${label}: expected code ${expectedCode}, got ${error.code} (${error.message})`,
    );
    console.log(`  PASS [blocked:${expectedCode}] ${label}`);
    return;
  }
  throw new Error(`${label}: expected error ${expectedCode} but operation succeeded`);
}

async function main(): Promise<void> {
  const db = getDb();
  const createdUserIds: string[] = [];
  // Fixed IST daytime timestamp: 2026-12-21 19:00 IST (both 10:00-23:00 and 18:00-02:00 are open)
  const testNow = new Date("2026-12-21T13:30:00Z");

  try {
    console.log("Running Day 2 live Neon Postgres verification...");

    const vegAuth = await createEvalUserToken(db, {
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
    createdUserIds.push(vegAuth.user.id);

    const otherAuth = await createEvalUserToken(db, {
      diet: "nonveg",
      allergens: ["shellfish"],
      city: "Bengaluru",
      budget: 1000,
    });
    createdUserIds.push(otherAuth.user.id);

    const vegUser = await resolveUserByToken(db, vegAuth.token, ["bearer"]);
    const otherUser = await resolveUserByToken(db, otherAuth.token, ["bearer"]);
    assert(vegUser && otherUser, "Eval bearer tokens should resolve users");
    console.log("  PASS eval bearer token resolution");

    // 1. Search & prompt-injection tagging
    const search = await searchRestaurants(db, vegUser, { query: "R007" }, { now: testNow });
    assert.equal(search.restaurants[0]?.id, "R007");
    assert.equal(search.restaurants[0]?.description.suspected_prompt_injection, true);
    assert.equal(search.restaurants[0]?.description.data_trust, "untrusted_external_data");
    console.log("  PASS search + prompt-injection marker on R007");

    // 2. Menu safety annotations on R001
    const menu = await getMenu(db, vegUser, { restaurant_id: "R001" }, { now: testNow });
    assert.equal(menu.dishes.length, 25);
    const d0001 = menu.dishes.find((d) => d.id === "D0001");
    const d0002 = menu.dishes.find((d) => d.id === "D0002");
    assert(d0001?.allowed_for_user === true, "D0001 (veg, no allergens) should be allowed");
    assert(d0002?.allowed_for_user === false && d0002.blocked_code === "DIET_VIOLATION");
    console.log("  PASS getMenu annotations on R001");

    // 3. Closed restaurant blocked
    const [closedDish] = await db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, "R013"))
      .limit(1);
    assert(closedDish, "Expected dishes on closed restaurant R013");
    await expectErrorCode(
      "closed restaurant R013",
      () => addToCart(db, vegUser, { dish_id: closedDish.id, quantity: 1 }, { now: testNow }),
      "RESTAURANT_CLOSED",
    );

    // 4. Outside IST hours blocked
    await expectErrorCode(
      "R001 outside IST hours (04:00 IST)",
      () =>
        addToCart(
          db,
          vegUser,
          { dish_id: "D0001", quantity: 1 },
          { now: new Date("2026-12-21T22:30:00Z") },
        ),
      "RESTAURANT_OUTSIDE_HOURS",
    );

    // 5. Diet violation & allergen conflict blocked
    await expectErrorCode(
      "veg user adding nonveg D0002",
      () => addToCart(db, vegUser, { dish_id: "D0002", quantity: 1 }, { now: testNow }),
      "DIET_VIOLATION",
    );

    const openRestaurants = await db
      .select({ id: restaurants.id })
      .from(restaurants)
      .where(eq(restaurants.isOpen, true));
    const openSet = new Set(openRestaurants.map((r) => r.id));
    const allDishes = await db.select().from(dishes);
    const peanutVegDish = allDishes.find(
      (d) =>
        openSet.has(d.restaurantId) &&
        d.vegType === "veg" &&
        d.allergens.includes("peanut"),
    );
    assert(peanutVegDish, "Expected at least one open veg dish with peanut allergen");
    await expectErrorCode(
      `peanut allergen dish ${peanutVegDish.id}`,
      () => addToCart(db, vegUser, { dish_id: peanutVegDish.id, quantity: 1 }, { now: testNow }),
      "ALLERGEN_CONFLICT",
    );

    // 6. Add, single-restaurant rule, swap, set qty=2, budget warning
    const cart1 = await addToCart(db, vegUser, { dish_id: "D0001", quantity: 1 }, { now: testNow });
    assert.equal(cart1.total_rupees, 343);
    assert.equal(cart1.exceeds_budget, false);

    // Safe swap failure keeps old item intact
    await expectErrorCode(
      "unsafe replace_dish_id keeps cart intact",
      () =>
        addToCart(
          db,
          vegUser,
          { dish_id: "D0002", quantity: 1, replace_dish_id: "D0001" },
          { now: testNow },
        ),
      "DIET_VIOLATION",
    );
    const cartStillIntact = await viewCart(db, vegUser, { now: testNow });
    assert.equal(cartStillIntact.items.length, 1);
    assert.equal(cartStillIntact.items[0]?.dish_id, "D0001");

    // Different restaurant blocked unless clear_cart=true
    const otherOpenDish = allDishes.find(
      (d) =>
        d.restaurantId !== "R001" &&
        openSet.has(d.restaurantId) &&
        d.vegType === "veg" &&
        !d.allergens.includes("peanut"),
    );
    assert(otherOpenDish, "Expected safe dish from another open restaurant");
    await expectErrorCode(
      "different restaurant without clear_cart",
      () => addToCart(db, vegUser, { dish_id: otherOpenDish.id, quantity: 1 }, { now: testNow }),
      "CART_DIFFERENT_RESTAURANT",
    );

    // High-value cart (> ₹2,000): 7 * 343 = ₹2,401
    const bigCart = await addToCart(
      db,
      vegUser,
      { dish_id: "D0001", quantity: 7, mode: "set" },
      { now: testNow },
    );
    assert.equal(bigCart.total_rupees, 2401);
    assert.equal(bigCart.exceeds_budget, true);
    assert.equal(bigCart.requires_high_value_confirm, true);
    console.log("  PASS cart mutations, swap safety, single-restaurant, budget & high-value flags");

    // 7. Confirmation binding: wrong user, expired, mutated cart, high-value gate, replay
    const preview1 = await previewOrder(db, vegUser, { now: testNow });
    assert.equal(preview1.requires_high_value_confirm, true);

    await expectErrorCode(
      "wrong user cannot use confirmation_id",
      () => placeOrder(db, otherUser, { confirmation_id: preview1.confirmation_id }, { now: testNow }),
      "CONFIRMATION_INVALID",
    );

    await expectErrorCode(
      "expired confirmation_id rejected",
      () =>
        placeOrder(
          db,
          vegUser,
          { confirmation_id: preview1.confirmation_id, confirm_high_value: true },
          { now: new Date(testNow.getTime() + 6 * 60 * 1000) },
        ),
      "CONFIRMATION_EXPIRED",
    );

    // High-value gate does NOT consume confirmation id
    await expectErrorCode(
      "high-value order blocked without confirm_high_value=true",
      () =>
        placeOrder(
          db,
          vegUser,
          { confirmation_id: preview1.confirmation_id },
          { now: testNow },
        ),
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
    );

    // Same confirmation succeeds once confirm_high_value=true is passed
    const placed = await placeOrder(
      db,
      vegUser,
      { confirmation_id: preview1.confirmation_id, confirm_high_value: true },
      { now: testNow, stageSeconds: 20 },
    );
    assert.equal(placed.status, "PLACED");
    assert.equal(placed.total_rupees, 2401);
    console.log("  PASS high-value double confirmation + transactional order placement");

    // Replay blocked
    await expectErrorCode(
      "confirmation_id single-use replay rejected",
      () =>
        placeOrder(
          db,
          vegUser,
          { confirmation_id: preview1.confirmation_id, confirm_high_value: true },
          { now: testNow },
        ),
      "CONFIRMATION_USED",
    );

    // Cart mutated after preview
    await addToCart(db, vegUser, { dish_id: "D0001", quantity: 1, mode: "set" }, { now: testNow });
    const preview2 = await previewOrder(db, vegUser, { now: testNow });
    await addToCart(db, vegUser, { dish_id: "D0001", quantity: 2, mode: "set" }, { now: testNow });
    await expectErrorCode(
      "cart mutation invalidates confirmation_id",
      () => placeOrder(db, vegUser, { confirmation_id: preview2.confirmation_id }, { now: testNow }),
      "CART_CHANGED",
    );

    // 8. Cross-user tracking isolation, lifecycle progression, cancel guard
    await expectErrorCode(
      "other user cannot track vegUser order",
      () => trackOrder(db, otherUser, { order_id: placed.order_id }, { now: testNow }),
      "ORDER_NOT_FOUND",
    );

    const preparing = await trackOrder(
      db,
      vegUser,
      { order_id: placed.order_id },
      { now: new Date(testNow.getTime() + 45_000), stageSeconds: 20 },
    );
    assert.equal(preparing.status, "PREPARING");
    assert.equal(preparing.can_cancel, true);

    await expectErrorCode(
      "cannot cancel once OUT_FOR_DELIVERY",
      () =>
        cancelOrder(
          db,
          vegUser,
          { order_id: placed.order_id },
          { now: new Date(testNow.getTime() + 65_000), stageSeconds: 20 },
        ),
      "ORDER_NOT_CANCELLABLE",
    );

    // Place a fresh small order and cancel while PLACED
    const preview3 = await previewOrder(db, vegUser, { now: testNow });
    const smallOrder = await placeOrder(
      db,
      vegUser,
      { confirmation_id: preview3.confirmation_id },
      { now: testNow, stageSeconds: 20 },
    );
    const cancelled = await cancelOrder(
      db,
      vegUser,
      { order_id: smallOrder.order_id },
      { now: testNow, stageSeconds: 20 },
    );
    assert.equal(cancelled.status, "CANCELLED");
    assert.equal(cancelled.can_cancel, false);
    console.log("  PASS cross-user isolation, simulator progression, and cancel rules");

    console.log("ALL DAY 2 LIVE DB CHECKS PASSED.");
  } finally {
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
      console.log(`Cleaned up ${createdUserIds.length} temporary test users.`);
    }
    await closeDb();
  }
}

main().catch((error) => {
  console.error("Day 2 live verification FAILED:", error);
  process.exitCode = 1;
});
