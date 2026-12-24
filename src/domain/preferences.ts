import { desc, eq, inArray, ne, and } from "drizzle-orm";
import type { AppDb } from "@/src/db";
import {
  dishes,
  orderItems,
  orders,
  restaurants,
  type UserRow,
} from "@/src/db/schema";
import { checkDishSafety, evaluateRestaurantOpen } from "@/src/domain/rules";

export interface UsualOrderItem {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price_rupees: number;
}

export interface UsualOrderSuggestion {
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  open_now: boolean;
  order_count: number;
  last_ordered_at: string;
  total_rupees: number;
  items: UsualOrderItem[];
  prompt_text: string;
}

export interface UserPreferencesView {
  has_history: boolean;
  total_past_orders: number;
  favorite_restaurants: {
    restaurant_id: string;
    restaurant_name: string;
    order_count: number;
  }[];
  usual: UsualOrderSuggestion | null;
}

export async function getUserPreferences(
  db: AppDb,
  user: UserRow,
  now = new Date(),
): Promise<UserPreferencesView> {
  const pastOrders = await db
    .select({
      id: orders.id,
      restaurantId: orders.restaurantId,
      placedAt: orders.placedAt,
      restaurantName: restaurants.name,
      cuisine: restaurants.cuisine,
      isOpen: restaurants.isOpen,
      openHours: restaurants.openHours,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(eq(orders.userId, user.id), ne(orders.status, "CANCELLED")))
    .orderBy(desc(orders.placedAt))
    .limit(30);

  if (pastOrders.length === 0) {
    return {
      has_history: false,
      total_past_orders: 0,
      favorite_restaurants: [],
      usual: null,
    };
  }

  const freq = new Map<
    string,
    {
      restaurantId: string;
      restaurantName: string;
      cuisine: string;
      isOpen: boolean;
      openHours: string;
      count: number;
      latestOrderId: string;
      latestPlacedAt: Date;
    }
  >();

  for (const row of pastOrders) {
    const existing = freq.get(row.restaurantId);
    if (existing) {
      existing.count += 1;
    } else {
      freq.set(row.restaurantId, {
        restaurantId: row.restaurantId,
        restaurantName: row.restaurantName,
        cuisine: row.cuisine,
        isOpen: row.isOpen,
        openHours: row.openHours,
        count: 1,
        latestOrderId: row.id,
        latestPlacedAt: row.placedAt,
      });
    }
  }

  const ranked = Array.from(freq.values()).sort(
    (a, b) => b.count - a.count || b.latestPlacedAt.getTime() - a.latestPlacedAt.getTime(),
  );

  const itemsByOrder = await db
    .select()
    .from(orderItems)
    .where(
      inArray(
        orderItems.orderId,
        ranked.map((r) => r.latestOrderId),
      ),
    );

  const dishIds = [...new Set(itemsByOrder.map((i) => i.dishId))];
  const dishRows =
    dishIds.length > 0
      ? await db.select().from(dishes).where(inArray(dishes.id, dishIds))
      : [];
  const dishMap = new Map(dishRows.map((d) => [d.id, d]));

  let usual: UsualOrderSuggestion | null = null;

  for (const candidate of ranked) {
    const candidateItems = itemsByOrder.filter(
      (i) => i.orderId === candidate.latestOrderId,
    );
    const safeItems: UsualOrderItem[] = [];

    for (const item of candidateItems) {
      const dish = dishMap.get(item.dishId);
      if (!dish) continue;
      // Always re-check past items against the user's CURRENT diet and allergen settings.
      const safety = checkDishSafety(dish, {
        diet: user.diet,
        allergens: user.allergens,
      });
      if (!safety.allowed) continue;

      safeItems.push({
        dish_id: dish.id,
        name: dish.name,
        quantity: item.quantity,
        unit_price_rupees: dish.price,
      });
    }

    if (safeItems.length === 0) {
      continue;
    }

    const openCheck = evaluateRestaurantOpen(
      {
        id: candidate.restaurantId,
        name: candidate.restaurantName,
        isOpen: candidate.isOpen,
        openHours: candidate.openHours,
      },
      now,
    );

    const totalRupees = safeItems.reduce(
      (sum, item) => sum + item.unit_price_rupees * item.quantity,
      0,
    );
    const itemSummary = safeItems
      .map((i) => `${i.quantity}x ${i.name}`)
      .join(", ");

    usual = {
      restaurant_id: candidate.restaurantId,
      restaurant_name: candidate.restaurantName,
      cuisine: candidate.cuisine,
      open_now: openCheck.open,
      order_count: candidate.count,
      last_ordered_at: candidate.latestPlacedAt.toISOString(),
      total_rupees: totalRupees,
      items: safeItems,
      prompt_text: `Order my usual from ${candidate.restaurantName}: ${itemSummary}`,
    };
    break;
  }

  return {
    has_history: true,
    total_past_orders: pastOrders.length,
    favorite_restaurants: ranked.slice(0, 3).map((r) => ({
      restaurant_id: r.restaurantId,
      restaurant_name: r.restaurantName,
      order_count: r.count,
    })),
    usual,
  };
}
