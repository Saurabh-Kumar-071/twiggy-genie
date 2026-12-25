import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import type { AppDb } from "@/src/db";
import {
  carts,
  cartItems,
  dishes,
  groupOrderItems,
  groupOrders,
  orderConfirmations,
  orderItems,
  orders,
  restaurants,
  type GroupOrderStatus,
  type UserRow,
} from "@/src/db/schema";
import {
  calculateDistanceKm,
  calculateEtaMinutes,
  calculateOrderTotalRupees,
  checkDishSafety,
  computeCartHash,
  CONFIRMATION_TTL_MS,
  evaluateRestaurantOpen,
  HIGH_VALUE_THRESHOLD_RUPEES,
  requiresHighValueConfirmation,
} from "@/src/domain/rules";
import { dishIdSchema, restaurantIdSchema } from "@/src/domain/schemas";
import { createId, createOpaqueToken } from "@/src/lib/crypto";
import { AppError } from "@/src/lib/errors";
import { allergenListSchema, dietSchema } from "@/src/lib/validation";

export const GROUP_ORDER_TTL_MS = 30 * 60 * 1000;

export const createGroupOrderSchema = z
  .object({
    restaurant_id: restaurantIdSchema,
    title: z.string().trim().min(2).max(80).optional(),
    seed_from_cart: z.boolean().optional(),
  })
  .strict();

export const addGroupOrderItemSchema = z
  .object({
    participant_name: z.string().trim().min(1, "Enter your name.").max(40),
    dish_id: dishIdSchema,
    quantity: z.number().int().min(1).max(20).default(1),
    diet: dietSchema.default("nonveg"),
    allergens: allergenListSchema.default([]),
  })
  .strict();

export const removeGroupOrderItemSchema = z
  .object({
    item_id: z.string().trim().min(4).max(80),
  })
  .strict();

export const groupCheckoutSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview") }).strict(),
  z
    .object({
      action: z.literal("place"),
      confirmation_id: z.string().trim().min(8).max(120),
      confirm_high_value: z.boolean().optional(),
    })
    .strict(),
]);

export interface GroupMenuDish {
  id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price_rupees: number;
}

export interface GroupCartItemView {
  id: string;
  participant_name: string;
  dish_id: string;
  dish_name: string;
  veg_type: "veg" | "egg" | "nonveg";
  allergens: string[];
  unit_price_rupees: number;
  quantity: number;
  line_total_rupees: number;
  participant_diet: string;
  participant_allergens: string[];
}

export interface GroupOrderView {
  code: string;
  title: string;
  status: GroupOrderStatus;
  expires_at: string;
  placed_order_id: string | null;
  is_host: boolean;
  share_path: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    open_hours: string;
    open_now: boolean;
    closed_reason: string | null;
  };
  items: GroupCartItemView[];
  total_rupees: number;
  requires_high_value_confirm: boolean;
  host_warnings: string[];
  menu: GroupMenuDish[];
}

function generateGroupCode(): string {
  // Clean 6-char lowercase alphanumeric code (matches mockup style e.g. a8f3k2).
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}

function aggregateItemsForHash(
  items: readonly { dishId: string; quantity: number }[],
): { dishId: string; quantity: number }[] {
  const totals = new Map<string, number>();
  for (const item of items) {
    totals.set(item.dishId, (totals.get(item.dishId) ?? 0) + item.quantity);
  }
  return Array.from(totals.entries()).map(([dishId, quantity]) => ({
    dishId,
    quantity,
  }));
}

export async function createGroupOrder(
  db: AppDb,
  host: UserRow,
  rawInput: unknown,
  now = new Date(),
): Promise<GroupOrderView> {
  const input = createGroupOrderSchema.parse(rawInput);

  const code = await db.transaction(async (tx) => {
    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, input.restaurant_id))
      .limit(1);

    if (!restaurant) {
      throw new AppError(
        "RESTAURANT_NOT_FOUND",
        `Restaurant ${input.restaurant_id} was not found.`,
        404,
      );
    }

    const openCheck = evaluateRestaurantOpen(restaurant, now);
    if (!openCheck.open) {
      throw new AppError(
        openCheck.code ?? "RESTAURANT_CLOSED",
        openCheck.message ?? "Closed restaurants cannot host group orders.",
        400,
      );
    }

    let createdCode = generateGroupCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const exists = await tx
        .select({ code: groupOrders.code })
        .from(groupOrders)
        .where(eq(groupOrders.code, createdCode))
        .limit(1);
      if (exists.length === 0) break;
      createdCode = generateGroupCode();
    }

    await tx.insert(groupOrders).values({
      code: createdCode,
      title: input.title ?? `${restaurant.name} group order`,
      hostUserId: host.id,
      restaurantId: restaurant.id,
      status: "OPEN",
      expiresAt: new Date(now.getTime() + GROUP_ORDER_TTL_MS),
      createdAt: now,
    });

    if (input.seed_from_cart) {
      const [hostCart] = await tx
        .select()
        .from(carts)
        .where(eq(carts.userId, host.id))
        .limit(1);

      if (hostCart && hostCart.restaurantId === restaurant.id) {
        const existingItems = await tx
          .select()
          .from(cartItems)
          .where(eq(cartItems.cartId, hostCart.id));
        if (existingItems.length > 0) {
          await tx.insert(groupOrderItems).values(
            existingItems.map((ci) => ({
              id: createId(),
              groupCode: createdCode,
              participantName: `${host.name} (Host)`,
              dishId: ci.dishId,
              quantity: ci.quantity,
              diet: host.diet,
              allergens: host.allergens,
              createdAt: now,
            })),
          );
        }
      }
    }

    return createdCode;
  });

  return getGroupOrder(db, code, host, now);
}

export async function getGroupOrder(
  db: AppDb,
  code: string,
  viewer?: UserRow | null,
  now = new Date(),
): Promise<GroupOrderView> {
  const normalizedCode = code.trim().toLowerCase();
  const [group] = await db
    .select()
    .from(groupOrders)
    .where(eq(groupOrders.code, normalizedCode))
    .limit(1);

  if (!group) {
    throw new AppError(
      "GROUP_NOT_FOUND",
      "Group order link not found. Check the share link and try again.",
      404,
    );
  }

  let effectiveStatus: GroupOrderStatus = group.status;
  if (effectiveStatus === "OPEN" && group.expiresAt.getTime() <= now.getTime()) {
    effectiveStatus = "EXPIRED";
    await db
      .update(groupOrders)
      .set({ status: "EXPIRED" })
      .where(eq(groupOrders.code, group.code));
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, group.restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new AppError(
      "RESTAURANT_NOT_FOUND",
      "Restaurant for this group order is no longer available.",
      404,
    );
  }

  const [itemRows, menuRows] = await Promise.all([
    db
      .select({
        item: groupOrderItems,
        dish: dishes,
      })
      .from(groupOrderItems)
      .innerJoin(dishes, eq(groupOrderItems.dishId, dishes.id))
      .where(eq(groupOrderItems.groupCode, group.code))
      .orderBy(asc(groupOrderItems.createdAt)),
    db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, restaurant.id))
      .orderBy(asc(dishes.id)),
  ]);

  const openCheck = evaluateRestaurantOpen(restaurant, now);
  const items: GroupCartItemView[] = itemRows.map(({ item, dish }) => ({
    id: item.id,
    participant_name: item.participantName,
    dish_id: dish.id,
    dish_name: dish.name,
    veg_type: dish.vegType,
    allergens: dish.allergens,
    unit_price_rupees: dish.price,
    quantity: item.quantity,
    line_total_rupees: dish.price * item.quantity,
    participant_diet: item.diet,
    participant_allergens: item.allergens,
  }));

  const totalRupees = calculateOrderTotalRupees(
    items.map((i) => ({
      unitPriceRupees: i.unit_price_rupees,
      quantity: i.quantity,
    })),
  );

  const isHost = Boolean(viewer && viewer.id === group.hostUserId);
  const hostWarnings: string[] = [];
  if (isHost && viewer) {
    for (const { item, dish } of itemRows) {
      const safety = checkDishSafety(dish, {
        diet: viewer.diet,
        allergens: viewer.allergens,
      });
      if (!safety.allowed) {
        hostWarnings.push(
          `${item.participantName}'s ${dish.name} differs from host's ${viewer.diet}/allergen profile (${safety.code}).`,
        );
      }
    }
  }

  return {
    code: group.code,
    title: group.title,
    status: effectiveStatus,
    expires_at: group.expiresAt.toISOString(),
    placed_order_id: group.placedOrderId,
    is_host: isHost,
    share_path: `/group/${group.code}`,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      open_hours: restaurant.openHours,
      open_now: openCheck.open,
      closed_reason: openCheck.open ? null : (openCheck.message ?? "Closed"),
    },
    items,
    total_rupees: totalRupees,
    requires_high_value_confirm: requiresHighValueConfirmation(totalRupees),
    host_warnings: hostWarnings,
    menu: menuRows.map((d) => ({
      id: d.id,
      name: d.name,
      veg_type: d.vegType,
      jain_friendly: d.jainFriendly,
      spice_level: d.spiceLevel,
      allergens: d.allergens,
      price_rupees: d.price,
    })),
  };
}

export async function addItemToGroupOrder(
  db: AppDb,
  code: string,
  rawInput: unknown,
  viewer?: UserRow | null,
  now = new Date(),
): Promise<GroupOrderView> {
  const input = addGroupOrderItemSchema.parse(rawInput);
  const normalizedCode = code.trim().toLowerCase();

  await db.transaction(async (tx) => {
    const [group] = await tx
      .select()
      .from(groupOrders)
      .where(eq(groupOrders.code, normalizedCode))
      .limit(1);

    if (!group) {
      throw new AppError("GROUP_NOT_FOUND", "Group order link not found.", 404);
    }
    if (group.status !== "OPEN" || group.expiresAt.getTime() <= now.getTime()) {
      throw new AppError(
        "GROUP_CLOSED",
        "This group order has expired or has already been placed.",
        409,
      );
    }

    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, group.restaurantId))
      .limit(1);
    if (!restaurant) {
      throw new AppError("RESTAURANT_NOT_FOUND", "Restaurant not found.", 404);
    }

    const openCheck = evaluateRestaurantOpen(restaurant, now);
    if (!openCheck.open) {
      throw new AppError(
        openCheck.code ?? "RESTAURANT_CLOSED",
        openCheck.message ?? "Restaurant is closed.",
        400,
      );
    }

    const [dish] = await tx
      .select()
      .from(dishes)
      .where(
        and(eq(dishes.id, input.dish_id), eq(dishes.restaurantId, restaurant.id)),
      )
      .limit(1);
    if (!dish) {
      throw new AppError(
        "DISH_NOT_IN_RESTAURANT",
        `Dish ${input.dish_id} is not on ${restaurant.name}'s menu.`,
        400,
      );
    }

    // Enforce the participant's own diet & allergen guardrails in code.
    const safety = checkDishSafety(dish, {
      diet: input.diet,
      allergens: input.allergens,
    });
    if (!safety.allowed) {
      throw new AppError(
        safety.code ?? "SAFETY_VIOLATION",
        safety.message ?? "Dish violates participant safety preferences.",
        400,
      );
    }

    await tx.insert(groupOrderItems).values({
      id: createId(),
      groupCode: group.code,
      participantName: input.participant_name,
      dishId: dish.id,
      quantity: input.quantity,
      diet: input.diet,
      allergens: input.allergens,
      createdAt: now,
    });
  });

  return getGroupOrder(db, normalizedCode, viewer, now);
}

export async function checkoutGroupOrder(
  db: AppDb,
  code: string,
  host: UserRow,
  rawInput: unknown,
  now = new Date(),
): Promise<
  | {
      action: "preview";
      confirmation_id: string;
      expires_at: string;
      total_rupees: number;
      eta_minutes: number;
      requires_high_value_confirm: boolean;
      warnings: string[];
    }
  | {
      action: "place";
      order_id: string;
      total_rupees: number;
      eta_minutes: number;
      status: "PLACED";
    }
> {
  const input = groupCheckoutSchema.parse(rawInput);
  const normalizedCode = code.trim().toLowerCase();

  return db.transaction(async (tx) => {
    const [group] = await tx
      .select()
      .from(groupOrders)
      .where(eq(groupOrders.code, normalizedCode))
      .limit(1);

    if (!group) {
      throw new AppError("GROUP_NOT_FOUND", "Group order link not found.", 404);
    }
    if (group.hostUserId !== host.id) {
      throw new AppError(
        "HOST_ONLY",
        "Only the host who created this group order can preview or place the order.",
        403,
      );
    }
    if (group.status !== "OPEN" || group.expiresAt.getTime() <= now.getTime()) {
      throw new AppError(
        "GROUP_CLOSED",
        "This group order has expired or has already been placed.",
        409,
      );
    }

    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, group.restaurantId))
      .limit(1);
    if (!restaurant) {
      throw new AppError("RESTAURANT_NOT_FOUND", "Restaurant not found.", 404);
    }

    const openCheck = evaluateRestaurantOpen(restaurant, now);
    if (!openCheck.open) {
      throw new AppError(
        openCheck.code ?? "RESTAURANT_CLOSED",
        openCheck.message ?? "Restaurant is closed.",
        400,
      );
    }

    const itemRows = await tx
      .select({
        item: groupOrderItems,
        dish: dishes,
      })
      .from(groupOrderItems)
      .innerJoin(dishes, eq(groupOrderItems.dishId, dishes.id))
      .where(eq(groupOrderItems.groupCode, group.code));

    if (itemRows.length === 0) {
      throw new AppError(
        "GROUP_EMPTY",
        "Add at least one item before previewing the group order.",
        400,
      );
    }

    const totalRupees = calculateOrderTotalRupees(
      itemRows.map(({ item, dish }) => ({
        unitPriceRupees: dish.price,
        quantity: item.quantity,
      })),
    );
    const distanceKm = calculateDistanceKm(
      { lat: host.lat, lng: host.lng },
      { lat: restaurant.lat, lng: restaurant.lng },
    );
    const etaMinutes = calculateEtaMinutes(
      itemRows.map(({ dish }) => dish.prepMinutes),
      distanceKm,
    );
    const cartHash = computeCartHash({
      userId: host.id,
      restaurantId: restaurant.id,
      items: aggregateItemsForHash(
        itemRows.map(({ item }) => ({
          dishId: item.dishId,
          quantity: item.quantity,
        })),
      ),
      totalRupees,
    });
    const requiresHighValue = requiresHighValueConfirmation(totalRupees);

    if (input.action === "preview") {
      const confirmationId = `gconf_${createOpaqueToken()}`;
      const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS);

      await tx.insert(orderConfirmations).values({
        id: confirmationId,
        userId: host.id,
        restaurantId: restaurant.id,
        cartHash,
        totalRupees,
        etaMinutes,
        requiresHighValueConfirm: requiresHighValue,
        expiresAt,
      });

      const warnings: string[] = [];
      if (totalRupees > host.defaultBudget) {
        warnings.push(
          `Group total ₹${totalRupees} exceeds host default budget ₹${host.defaultBudget}.`,
        );
      }
      if (requiresHighValue) {
        warnings.push(
          `High-value group order above ₹${HIGH_VALUE_THRESHOLD_RUPEES}. Second explicit confirmation is required.`,
        );
      }

      return {
        action: "preview" as const,
        confirmation_id: confirmationId,
        expires_at: expiresAt.toISOString(),
        total_rupees: totalRupees,
        eta_minutes: etaMinutes,
        requires_high_value_confirm: requiresHighValue,
        warnings,
      };
    }

    // Place path: exact same transactional confirmation rules as individual orders.
    const [confirmation] = await tx
      .select()
      .from(orderConfirmations)
      .where(eq(orderConfirmations.id, input.confirmation_id))
      .limit(1);

    if (!confirmation || confirmation.userId !== host.id) {
      throw new AppError(
        "CONFIRMATION_INVALID",
        "Invalid confirmation_id for this group order. Preview the order again.",
        400,
      );
    }
    if (confirmation.usedAt) {
      throw new AppError(
        "CONFIRMATION_USED",
        "This confirmation_id has already been used.",
        409,
      );
    }
    if (confirmation.expiresAt.getTime() <= now.getTime()) {
      throw new AppError(
        "CONFIRMATION_EXPIRED",
        "This confirmation_id expired. Preview the group order again.",
        400,
      );
    }
    if (confirmation.cartHash !== cartHash || confirmation.totalRupees !== totalRupees) {
      throw new AppError(
        "CART_CHANGED",
        "Group cart items changed after preview. Preview again to confirm the latest total.",
        409,
      );
    }
    if (requiresHighValue && input.confirm_high_value !== true) {
      throw new AppError(
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        `Group order total ₹${totalRupees} is above ₹${HIGH_VALUE_THRESHOLD_RUPEES}. Give a second explicit yes to place it.`,
        400,
      );
    }

    const [consumed] = await tx
      .update(orderConfirmations)
      .set({ usedAt: now })
      .where(
        and(
          eq(orderConfirmations.id, confirmation.id),
          eq(orderConfirmations.userId, host.id),
          isNull(orderConfirmations.usedAt),
          gt(orderConfirmations.expiresAt, now),
        ),
      )
      .returning({ id: orderConfirmations.id });

    if (!consumed) {
      throw new AppError(
        "CONFIRMATION_USED",
        "Could not claim confirmation_id. Please preview again.",
        409,
      );
    }

    const orderId = `ord_${createId().replace(/-/g, "").slice(0, 16)}`;
    await tx.insert(orders).values({
      id: orderId,
      userId: host.id,
      restaurantId: restaurant.id,
      confirmationId: confirmation.id,
      status: "PLACED",
      totalRupees,
      etaMinutes,
      deliveryAddress: host.address,
      placedAt: now,
      updatedAt: now,
    });

    await tx.insert(orderItems).values(
      itemRows.map(({ item, dish }) => ({
        id: createId(),
        orderId,
        dishId: dish.id,
        dishNameSnapshot: `${item.participantName}: ${dish.name}`,
        unitPriceRupees: dish.price,
        quantity: item.quantity,
      })),
    );

    await tx
      .update(groupOrders)
      .set({ status: "ORDERED", placedOrderId: orderId })
      .where(eq(groupOrders.code, group.code));

    return {
      action: "place" as const,
      order_id: orderId,
      total_rupees: totalRupees,
      eta_minutes: etaMinutes,
      status: "PLACED" as const,
    };
  });
}
