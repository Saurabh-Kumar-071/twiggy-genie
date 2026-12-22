import { and, asc, desc, eq, gt, isNull } from "drizzle-orm";
import type { AppDb } from "@/src/db";
import {
  cartItems,
  carts,
  dishes,
  orderConfirmations,
  orderItems,
  orders,
  restaurants,
  type OrderStatus,
  type UserRow,
} from "@/src/db/schema";
import type { DomainClockOptions } from "@/src/domain/catalog";
import {
  calculateDistanceKm,
  calculateEtaMinutes,
  calculateOrderTotalRupees,
  canCancelOrderStatus,
  checkDishSafety,
  computeCartHash,
  computeSimulatedOrderStatus,
  CONFIRMATION_TTL_MS,
  evaluateRestaurantOpen,
  getOrderStageSeconds,
  HIGH_VALUE_THRESHOLD_RUPEES,
  ORDER_PROGRESSION,
  requiresHighValueConfirmation,
  UNTRUSTED_DATA_NOTICE,
} from "@/src/domain/rules";
import {
  addToCartInputSchema,
  cancelOrderInputSchema,
  placeOrderInputSchema,
  trackOrderInputSchema,
} from "@/src/domain/schemas";
import { createId, createOpaqueToken } from "@/src/lib/crypto";
import { AppError } from "@/src/lib/errors";

export interface CartItemView {
  dish_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price_rupees: number;
  quantity: number;
  line_total_rupees: number;
  prep_minutes: number;
}

export interface CartView {
  empty: boolean;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    open_hours: string;
    open_now: boolean;
    closed_reason: string | null;
    distance_km: number;
  } | null;
  items: CartItemView[];
  item_count: number;
  total_rupees: number;
  eta_minutes: number | null;
  budget_rupees: number;
  exceeds_budget: boolean;
  budget_warning: string | null;
  requires_high_value_confirm: boolean;
}

export interface OrderPreviewView {
  confirmation_id: string;
  expires_at: string;
  restaurant: NonNullable<CartView["restaurant"]>;
  items: CartItemView[];
  total_rupees: number;
  eta_minutes: number;
  delivery_address: string;
  budget_rupees: number;
  exceeds_budget: boolean;
  budget_warning: string | null;
  requires_high_value_confirm: boolean;
  warnings: string[];
  untrusted_data_notice: string;
  next_step: string;
}

export interface OrderStageEntry {
  status: OrderStatus;
  completed: boolean;
  current: boolean;
}

export interface OrderView {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  total_rupees: number;
  eta_minutes: number;
  delivery_address: string;
  placed_at: string;
  updated_at: string;
  cancelled_at: string | null;
  can_cancel: boolean;
  stage_duration_seconds: number;
  timeline: OrderStageEntry[];
  items: {
    dish_id: string;
    name: string;
    unit_price_rupees: number;
    quantity: number;
    line_total_rupees: number;
  }[];
}

export interface CommerceOptions extends DomainClockOptions {
  stageSeconds?: number;
}

type DbOrTx = Pick<AppDb, "select" | "insert" | "update" | "delete">;

interface LoadedCartState {
  cartId: string;
  restaurant: typeof restaurants.$inferSelect;
  items: {
    dish: typeof dishes.$inferSelect;
    quantity: number;
  }[];
}

function emptyCartView(user: UserRow): CartView {
  return {
    empty: true,
    restaurant: null,
    items: [],
    item_count: 0,
    total_rupees: 0,
    eta_minutes: null,
    budget_rupees: user.defaultBudget,
    exceeds_budget: false,
    budget_warning: null,
    requires_high_value_confirm: false,
  };
}

function buildCartView(
  user: UserRow,
  state: LoadedCartState | null,
  now: Date,
): CartView {
  if (!state || state.items.length === 0) {
    return emptyCartView(user);
  }

  const distanceKm = calculateDistanceKm(
    { lat: user.lat, lng: user.lng },
    { lat: state.restaurant.lat, lng: state.restaurant.lng },
  );
  const openCheck = evaluateRestaurantOpen(state.restaurant, now);

  const items: CartItemView[] = state.items.map(({ dish, quantity }) => ({
    dish_id: dish.id,
    name: dish.name,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    unit_price_rupees: dish.price,
    quantity,
    line_total_rupees: dish.price * quantity,
    prep_minutes: dish.prepMinutes,
  }));

  const totalRupees = calculateOrderTotalRupees(
    items.map((i) => ({
      unitPriceRupees: i.unit_price_rupees,
      quantity: i.quantity,
    })),
  );
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const etaMinutes = calculateEtaMinutes(
    items.map((i) => i.prep_minutes),
    distanceKm,
  );
  const exceedsBudget = totalRupees > user.defaultBudget;
  const requiresHighValue = requiresHighValueConfirmation(totalRupees);

  return {
    empty: false,
    restaurant: {
      id: state.restaurant.id,
      name: state.restaurant.name,
      city: state.restaurant.city,
      cuisine: state.restaurant.cuisine,
      open_hours: state.restaurant.openHours,
      open_now: openCheck.open,
      closed_reason: openCheck.open ? null : (openCheck.message ?? "Closed"),
      distance_km: distanceKm,
    },
    items,
    item_count: itemCount,
    total_rupees: totalRupees,
    eta_minutes: etaMinutes,
    budget_rupees: user.defaultBudget,
    exceeds_budget: exceedsBudget,
    budget_warning: exceedsBudget
      ? `Cart total ₹${totalRupees} exceeds your default budget of ₹${user.defaultBudget}. Remove or swap items, or confirm if you still want to proceed.`
      : null,
    requires_high_value_confirm: requiresHighValue,
  };
}

async function loadCartState(db: DbOrTx, userId: string): Promise<LoadedCartState | null> {
  const [cartRow] = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);

  if (!cartRow) {
    return null;
  }

  const [restaurantRow] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cartRow.restaurantId))
    .limit(1);

  if (!restaurantRow) {
    return null;
  }

  const rows = await db
    .select({
      quantity: cartItems.quantity,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cartRow.id))
    .orderBy(asc(dishes.id));

  if (rows.length === 0) {
    return null;
  }

  return {
    cartId: cartRow.id,
    restaurant: restaurantRow,
    items: rows.map((row) => ({
      dish: row.dish,
      quantity: row.quantity,
    })),
  };
}

function buildTimeline(status: OrderStatus): OrderStageEntry[] {
  if (status === "CANCELLED") {
    return [
      { status: "PLACED", completed: true, current: false },
      { status: "CANCELLED", completed: true, current: true },
    ];
  }
  const activeIndex = ORDER_PROGRESSION.indexOf(status);
  return ORDER_PROGRESSION.map((stage, idx) => ({
    status: stage,
    completed: idx <= activeIndex,
    current: idx === activeIndex,
  }));
}

async function buildOrderView(
  db: DbOrTx,
  orderRow: typeof orders.$inferSelect,
  restaurantName: string,
  stageSeconds: number,
): Promise<OrderView> {
  const itemRows = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderRow.id))
    .orderBy(asc(orderItems.dishId));

  return {
    order_id: orderRow.id,
    restaurant_id: orderRow.restaurantId,
    restaurant_name: restaurantName,
    status: orderRow.status,
    total_rupees: orderRow.totalRupees,
    eta_minutes: orderRow.etaMinutes,
    delivery_address: orderRow.deliveryAddress,
    placed_at: orderRow.placedAt.toISOString(),
    updated_at: orderRow.updatedAt.toISOString(),
    cancelled_at: orderRow.cancelledAt ? orderRow.cancelledAt.toISOString() : null,
    can_cancel: canCancelOrderStatus(orderRow.status),
    stage_duration_seconds: stageSeconds,
    timeline: buildTimeline(orderRow.status),
    items: itemRows.map((item) => ({
      dish_id: item.dishId,
      name: item.dishNameSnapshot,
      unit_price_rupees: item.unitPriceRupees,
      quantity: item.quantity,
      line_total_rupees: item.unitPriceRupees * item.quantity,
    })),
  };
}

export async function viewCart(
  db: AppDb,
  user: UserRow,
  options?: CommerceOptions,
): Promise<CartView> {
  const now = options?.now ?? new Date();
  const state = await loadCartState(db, user.id);
  return buildCartView(user, state, now);
}

export async function clearCart(db: AppDb, user: UserRow): Promise<CartView> {
  await db.transaction(async (tx) => {
    await tx.delete(carts).where(eq(carts.userId, user.id));
  });
  return emptyCartView(user);
}

export async function addToCart(
  db: AppDb,
  user: UserRow,
  rawInput: unknown,
  options?: CommerceOptions,
): Promise<CartView> {
  const input = addToCartInputSchema.parse(rawInput);
  const now = options?.now ?? new Date();

  if (input.mode === "add" && input.quantity === 0) {
    throw new AppError(
      "INVALID_QUANTITY",
      "Quantity must be at least 1 when adding items. To remove an item, pass mode: \"set\" with quantity: 0.",
      400,
    );
  }

  return db.transaction(async (tx) => {
    // Removal path: mode="set" and quantity=0 skips open/safety checks so users can always remove items.
    if (input.mode === "set" && input.quantity === 0) {
      const [existingCart] = await tx
        .select()
        .from(carts)
        .where(eq(carts.userId, user.id))
        .limit(1);

      if (!existingCart) {
        return emptyCartView(user);
      }

      await tx
        .delete(cartItems)
        .where(
          and(
            eq(cartItems.cartId, existingCart.id),
            eq(cartItems.dishId, input.dish_id),
          ),
        );

      const remaining = await tx
        .select({ id: cartItems.id })
        .from(cartItems)
        .where(eq(cartItems.cartId, existingCart.id))
        .limit(1);

      if (remaining.length === 0) {
        await tx.delete(carts).where(eq(carts.id, existingCart.id));
        return emptyCartView(user);
      }

      await tx
        .update(carts)
        .set({ updatedAt: now })
        .where(eq(carts.id, existingCart.id));

      const refreshed = await loadCartState(tx, user.id);
      return buildCartView(user, refreshed, now);
    }

    // Load dish and restaurant from the server database (never trust client price/metadata).
    const [dishRow] = await tx
      .select()
      .from(dishes)
      .where(eq(dishes.id, input.dish_id))
      .limit(1);

    if (!dishRow) {
      throw new AppError(
        "DISH_NOT_FOUND",
        `Dish ${input.dish_id} was not found. Use get_menu to see valid dish ids.`,
        404,
      );
    }

    const [restaurantRow] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, dishRow.restaurantId))
      .limit(1);

    if (!restaurantRow) {
      throw new AppError(
        "RESTAURANT_NOT_FOUND",
        `Restaurant ${dishRow.restaurantId} for dish ${dishRow.id} was not found.`,
        404,
      );
    }

    // Hard guardrail 1: restaurant must be open (flag + IST opening hours).
    const openCheck = evaluateRestaurantOpen(restaurantRow, now);
    if (!openCheck.open) {
      throw new AppError(
        openCheck.code ?? "RESTAURANT_CLOSED",
        openCheck.message ?? "This restaurant is closed and cannot accept orders.",
        400,
      );
    }

    // Hard guardrail 2: diet & allergen checks in code.
    const safety = checkDishSafety(dishRow, {
      diet: user.diet,
      allergens: user.allergens,
    });
    if (!safety.allowed) {
      throw new AppError(
        safety.code ?? "SAFETY_VIOLATION",
        safety.message ?? "Dish violates your dietary or allergen settings.",
        400,
      );
    }

    // Single-restaurant cart enforcement.
    const [existingCart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .limit(1);

    let cartId: string;

    if (!existingCart) {
      cartId = createId();
      await tx.insert(carts).values({
        id: cartId,
        userId: user.id,
        restaurantId: restaurantRow.id,
        updatedAt: now,
      });
    } else if (existingCart.restaurantId !== restaurantRow.id) {
      if (!input.clear_cart) {
        throw new AppError(
          "CART_DIFFERENT_RESTAURANT",
          `Your cart currently has items from restaurant ${existingCart.restaurantId}. A cart can hold dishes from one restaurant only. Retry with clear_cart: true to switch to ${restaurantRow.name} (${restaurantRow.id}).`,
          409,
        );
      }
      await tx.delete(cartItems).where(eq(cartItems.cartId, existingCart.id));
      await tx
        .update(carts)
        .set({ restaurantId: restaurantRow.id, updatedAt: now })
        .where(eq(carts.id, existingCart.id));
      cartId = existingCart.id;
    } else {
      cartId = existingCart.id;
      await tx
        .update(carts)
        .set({ updatedAt: now })
        .where(eq(carts.id, cartId));
    }

    // Safe swap: only remove the old dish after the replacement dish passed all checks.
    if (input.replace_dish_id && input.replace_dish_id !== input.dish_id) {
      await tx
        .delete(cartItems)
        .where(
          and(
            eq(cartItems.cartId, cartId),
            eq(cartItems.dishId, input.replace_dish_id),
          ),
        );
    }

    const [existingItem] = await tx
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cartId), eq(cartItems.dishId, dishRow.id)))
      .limit(1);

    const nextQuantity =
      input.mode === "set"
        ? input.quantity
        : (existingItem?.quantity ?? 0) + input.quantity;

    if (nextQuantity > 50) {
      throw new AppError(
        "MAX_QUANTITY_EXCEEDED",
        "Maximum 50 units per dish in one order. Reduce the quantity and retry.",
        400,
      );
    }

    if (existingItem) {
      await tx
        .update(cartItems)
        .set({ quantity: nextQuantity })
        .where(eq(cartItems.id, existingItem.id));
    } else {
      await tx.insert(cartItems).values({
        id: createId(),
        cartId,
        dishId: dishRow.id,
        quantity: nextQuantity,
      });
    }

    const refreshed = await loadCartState(tx, user.id);
    return buildCartView(user, refreshed, now);
  });
}

export async function previewOrder(
  db: AppDb,
  user: UserRow,
  options?: CommerceOptions,
): Promise<OrderPreviewView> {
  const now = options?.now ?? new Date();

  return db.transaction(async (tx) => {
    const state = await loadCartState(tx, user.id);
    if (!state || state.items.length === 0) {
      throw new AppError(
        "CART_EMPTY",
        "Your cart is empty. Use add_to_cart before previewing an order.",
        400,
      );
    }

    const openCheck = evaluateRestaurantOpen(state.restaurant, now);
    if (!openCheck.open) {
      throw new AppError(
        openCheck.code ?? "RESTAURANT_CLOSED",
        openCheck.message ?? "This restaurant is closed and cannot accept orders.",
        400,
      );
    }

    // Re-validate every dish in case the user changed diet/allergens after adding to cart.
    for (const item of state.items) {
      const safety = checkDishSafety(item.dish, {
        diet: user.diet,
        allergens: user.allergens,
      });
      if (!safety.allowed) {
        throw new AppError(
          safety.code ?? "SAFETY_VIOLATION",
          safety.message ?? "A dish in your cart violates your current safety settings.",
          400,
        );
      }
    }

    const cartView = buildCartView(user, state, now);
    const etaMinutes = cartView.eta_minutes ?? 0;
    const cartHash = computeCartHash({
      userId: user.id,
      restaurantId: state.restaurant.id,
      items: state.items.map((i) => ({ dishId: i.dish.id, quantity: i.quantity })),
      totalRupees: cartView.total_rupees,
    });

    const confirmationId = `conf_${createOpaqueToken()}`;
    const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS);

    await tx.insert(orderConfirmations).values({
      id: confirmationId,
      userId: user.id,
      restaurantId: state.restaurant.id,
      cartHash,
      totalRupees: cartView.total_rupees,
      etaMinutes,
      requiresHighValueConfirm: cartView.requires_high_value_confirm,
      expiresAt,
    });

    const warnings: string[] = [];
    if (cartView.budget_warning) {
      warnings.push(cartView.budget_warning);
    }
    if (cartView.requires_high_value_confirm) {
      warnings.push(
        `High-value order: total ₹${cartView.total_rupees} is above ₹${HIGH_VALUE_THRESHOLD_RUPEES}. A second explicit yes is required (pass confirm_high_value: true in place_order).`,
      );
    }

    return {
      confirmation_id: confirmationId,
      expires_at: expiresAt.toISOString(),
      restaurant: cartView.restaurant!,
      items: cartView.items,
      total_rupees: cartView.total_rupees,
      eta_minutes: etaMinutes,
      delivery_address: user.address,
      budget_rupees: user.defaultBudget,
      exceeds_budget: cartView.exceeds_budget,
      budget_warning: cartView.budget_warning,
      requires_high_value_confirm: cartView.requires_high_value_confirm,
      warnings,
      untrusted_data_notice: UNTRUSTED_DATA_NOTICE,
      next_step: cartView.requires_high_value_confirm
        ? `Show this preview to the user and get two explicit confirmations for ₹${cartView.total_rupees} (> ₹${HIGH_VALUE_THRESHOLD_RUPEES}), then call place_order with confirmation_id and confirm_high_value: true.`
        : "Show this preview to the user and wait for explicit \"yes\" before calling place_order with confirmation_id.",
    };
  });
}

export async function placeOrder(
  db: AppDb,
  user: UserRow,
  rawInput: unknown,
  options?: CommerceOptions,
): Promise<OrderView> {
  const input = placeOrderInputSchema.parse(rawInput);
  const now = options?.now ?? new Date();
  const stageSeconds = options?.stageSeconds ?? getOrderStageSeconds();

  return db.transaction(async (tx) => {
    const [confirmation] = await tx
      .select()
      .from(orderConfirmations)
      .where(eq(orderConfirmations.id, input.confirmation_id))
      .limit(1);

    if (!confirmation || confirmation.userId !== user.id) {
      throw new AppError(
        "CONFIRMATION_INVALID",
        "Invalid confirmation_id for this user. Call preview_order to get a fresh confirmation_id.",
        400,
      );
    }

    if (confirmation.usedAt) {
      throw new AppError(
        "CONFIRMATION_USED",
        "This confirmation_id has already been used. Call preview_order again to place a new order.",
        409,
      );
    }

    if (confirmation.expiresAt.getTime() <= now.getTime()) {
      throw new AppError(
        "CONFIRMATION_EXPIRED",
        "This confirmation_id has expired (5-minute limit). Call preview_order to get a fresh one.",
        400,
      );
    }

    const state = await loadCartState(tx, user.id);
    if (!state || state.items.length === 0) {
      throw new AppError(
        "CART_EMPTY",
        "Your cart is empty. Add items and call preview_order before placing an order.",
        400,
      );
    }

    if (state.restaurant.id !== confirmation.restaurantId) {
      throw new AppError(
        "CART_CHANGED",
        "Your cart restaurant changed after preview_order. Call preview_order again to confirm the updated cart.",
        409,
      );
    }

    const openCheck = evaluateRestaurantOpen(state.restaurant, now);
    if (!openCheck.open) {
      throw new AppError(
        openCheck.code ?? "RESTAURANT_CLOSED",
        openCheck.message ?? "This restaurant is closed and cannot accept orders.",
        400,
      );
    }

    for (const item of state.items) {
      const safety = checkDishSafety(item.dish, {
        diet: user.diet,
        allergens: user.allergens,
      });
      if (!safety.allowed) {
        throw new AppError(
          safety.code ?? "SAFETY_VIOLATION",
          safety.message ?? "A dish in your cart violates your current safety settings.",
          400,
        );
      }
    }

    const serverTotal = calculateOrderTotalRupees(
      state.items.map((i) => ({
        unitPriceRupees: i.dish.price,
        quantity: i.quantity,
      })),
    );

    const currentHash = computeCartHash({
      userId: user.id,
      restaurantId: state.restaurant.id,
      items: state.items.map((i) => ({ dishId: i.dish.id, quantity: i.quantity })),
      totalRupees: serverTotal,
    });

    if (currentHash !== confirmation.cartHash || serverTotal !== confirmation.totalRupees) {
      throw new AppError(
        "CART_CHANGED",
        "Your cart changed after preview_order. Call preview_order again so the user approves the exact final cart and total.",
        409,
      );
    }

    // Check high-value gate BEFORE consuming the confirmation id so the user can give their second yes cleanly.
    if (
      (confirmation.requiresHighValueConfirm ||
        requiresHighValueConfirmation(serverTotal)) &&
      input.confirm_high_value !== true
    ) {
      throw new AppError(
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        `Order total ₹${serverTotal} is above ₹${HIGH_VALUE_THRESHOLD_RUPEES}. Ask the user for a second explicit yes, then retry place_order with confirm_high_value: true.`,
        400,
      );
    }

    // Atomic single-use claim prevents concurrent replay of the same confirmation_id.
    const [consumed] = await tx
      .update(orderConfirmations)
      .set({ usedAt: now })
      .where(
        and(
          eq(orderConfirmations.id, confirmation.id),
          eq(orderConfirmations.userId, user.id),
          isNull(orderConfirmations.usedAt),
          gt(orderConfirmations.expiresAt, now),
        ),
      )
      .returning({ id: orderConfirmations.id });

    if (!consumed) {
      throw new AppError(
        "CONFIRMATION_USED",
        "This confirmation_id could not be claimed (already used or expired). Call preview_order again.",
        409,
      );
    }

    const distanceKm = calculateDistanceKm(
      { lat: user.lat, lng: user.lng },
      { lat: state.restaurant.lat, lng: state.restaurant.lng },
    );
    const etaMinutes = calculateEtaMinutes(
      state.items.map((i) => i.dish.prepMinutes),
      distanceKm,
    );

    const orderId = `ord_${createId().replace(/-/g, "").slice(0, 16)}`;
    const [createdOrder] = await tx
      .insert(orders)
      .values({
        id: orderId,
        userId: user.id,
        restaurantId: state.restaurant.id,
        confirmationId: confirmation.id,
        status: "PLACED",
        totalRupees: serverTotal,
        etaMinutes,
        deliveryAddress: user.address,
        placedAt: now,
        updatedAt: now,
      })
      .returning();

    if (!createdOrder) {
      throw new AppError(
        "ORDER_CREATE_FAILED",
        "Failed to create order. Please retry.",
        500,
      );
    }

    await tx.insert(orderItems).values(
      state.items.map((item) => ({
        id: createId(),
        orderId: createdOrder.id,
        dishId: item.dish.id,
        dishNameSnapshot: item.dish.name,
        unitPriceRupees: item.dish.price,
        quantity: item.quantity,
      })),
    );

    await tx.delete(carts).where(eq(carts.id, state.cartId));

    return buildOrderView(tx, createdOrder, state.restaurant.name, stageSeconds);
  });
}

async function syncSimulatedStatus(
  db: DbOrTx,
  orderRow: typeof orders.$inferSelect,
  now: Date,
  stageSeconds: number,
): Promise<typeof orders.$inferSelect> {
  const simulated = computeSimulatedOrderStatus({
    currentStatus: orderRow.status,
    placedAt: orderRow.placedAt,
    now,
    stageSeconds,
  });

  if (simulated === orderRow.status) {
    return orderRow;
  }

  const [updated] = await db
    .update(orders)
    .set({ status: simulated, updatedAt: now })
    .where(and(eq(orders.id, orderRow.id), eq(orders.userId, orderRow.userId)))
    .returning();

  return updated ?? { ...orderRow, status: simulated, updatedAt: now };
}

export async function trackOrder(
  db: AppDb,
  user: UserRow,
  rawInput: unknown,
  options?: CommerceOptions,
): Promise<OrderView> {
  const input = trackOrderInputSchema.parse(rawInput);
  const now = options?.now ?? new Date();
  const stageSeconds = options?.stageSeconds ?? getOrderStageSeconds();

  const [row] = await db
    .select({
      order: orders,
      restaurantName: restaurants.name,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(eq(orders.id, input.order_id), eq(orders.userId, user.id)))
    .limit(1);

  if (!row) {
    throw new AppError(
      "ORDER_NOT_FOUND",
      `Order ${input.order_id} was not found for your account.`,
      404,
    );
  }

  const synced = await syncSimulatedStatus(db, row.order, now, stageSeconds);
  return buildOrderView(db, synced, row.restaurantName, stageSeconds);
}

export async function listOrders(
  db: AppDb,
  user: UserRow,
  options?: CommerceOptions,
): Promise<OrderView[]> {
  const now = options?.now ?? new Date();
  const stageSeconds = options?.stageSeconds ?? getOrderStageSeconds();

  const rows = await db
    .select({
      order: orders,
      restaurantName: restaurants.name,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(eq(orders.userId, user.id))
    .orderBy(desc(orders.placedAt))
    .limit(30);

  const views: OrderView[] = [];
  for (const row of rows) {
    const synced = await syncSimulatedStatus(db, row.order, now, stageSeconds);
    views.push(await buildOrderView(db, synced, row.restaurantName, stageSeconds));
  }
  return views;
}

export async function cancelOrder(
  db: AppDb,
  user: UserRow,
  rawInput: unknown,
  options?: CommerceOptions,
): Promise<OrderView> {
  const input = cancelOrderInputSchema.parse(rawInput);
  const now = options?.now ?? new Date();
  const stageSeconds = options?.stageSeconds ?? getOrderStageSeconds();

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        order: orders,
        restaurantName: restaurants.name,
      })
      .from(orders)
      .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .where(and(eq(orders.id, input.order_id), eq(orders.userId, user.id)))
      .limit(1);

    if (!row) {
      throw new AppError(
        "ORDER_NOT_FOUND",
        `Order ${input.order_id} was not found for your account.`,
        404,
      );
    }

    const synced = await syncSimulatedStatus(tx, row.order, now, stageSeconds);

    if (synced.status === "CANCELLED") {
      throw new AppError(
        "ORDER_ALREADY_CANCELLED",
        `Order ${synced.id} is already cancelled.`,
        409,
      );
    }

    if (!canCancelOrderStatus(synced.status)) {
      throw new AppError(
        "ORDER_NOT_CANCELLABLE",
        `Order ${synced.id} is currently ${synced.status} and can no longer be cancelled.`,
        409,
      );
    }

    const [cancelled] = await tx
      .update(orders)
      .set({
        status: "CANCELLED",
        cancelledAt: now,
        updatedAt: now,
      })
      .where(and(eq(orders.id, synced.id), eq(orders.userId, user.id)))
      .returning();

    if (!cancelled) {
      throw new AppError(
        "ORDER_CANCEL_FAILED",
        "Could not cancel order. Please retry.",
        500,
      );
    }

    return buildOrderView(tx, cancelled, row.restaurantName, stageSeconds);
  });
}
