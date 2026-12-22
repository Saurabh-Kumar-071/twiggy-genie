import { asc, eq, inArray } from "drizzle-orm";
import type { AppDb } from "@/src/db";
import { dishes, restaurants, type DishRow, type RestaurantRow, type UserRow } from "@/src/db/schema";
import {
  calculateDistanceKm,
  calculateEtaMinutes,
  calculateTravelMinutes,
  checkDishSafety,
  evaluateRestaurantOpen,
  UNTRUSTED_DATA_NOTICE,
  wrapUntrustedText,
  type UntrustedTextMeta,
} from "@/src/domain/rules";
import {
  getMenuInputSchema,
  searchRestaurantsInputSchema,
} from "@/src/domain/schemas";
import { AppError } from "@/src/lib/errors";

export interface DomainClockOptions {
  now?: Date;
}

export interface SafeDishSummary {
  id: string;
  name: string;
  veg_type: DishRow["vegType"];
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price_rupees: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
}

export interface RestaurantSearchItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: UntrustedTextMeta;
  rating: number;
  price_band: number;
  open_hours: string;
  is_open_flag: boolean;
  open_now: boolean;
  closed_reason: string | null;
  distance_km: number;
  estimated_eta_range_minutes: { min: number; max: number } | null;
  matching_safe_dishes: SafeDishSummary[];
  blocked_matching_dish_count: number;
}

export interface SearchRestaurantsResult {
  city: string;
  untrusted_data_notice: string;
  count: number;
  restaurants: RestaurantSearchItem[];
}

export interface MenuDishItem {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: DishRow["vegType"];
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price_rupees: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  allowed_for_user: boolean;
  blocked_code: "DIET_VIOLATION" | "ALLERGEN_CONFLICT" | null;
  blocked_reason: string | null;
}

export interface GetMenuResult {
  untrusted_data_notice: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    description: UntrustedTextMeta;
    rating: number;
    price_band: number;
    open_hours: string;
    is_open_flag: boolean;
    open_now: boolean;
    closed_reason: string | null;
    distance_km: number;
  };
  dishes: MenuDishItem[];
  summary: {
    total_returned: number;
    allowed_count: number;
    blocked_count: number;
  };
}

function matchesText(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().includes(needle);
}

function toSafeDishSummary(dish: DishRow, distanceKm: number): SafeDishSummary {
  return {
    id: dish.id,
    name: dish.name,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    price_rupees: dish.price,
    prep_minutes: dish.prepMinutes,
    eta_minutes: calculateEtaMinutes([dish.prepMinutes], distanceKm),
    rating: dish.rating,
  };
}

export async function searchRestaurants(
  db: AppDb,
  user: UserRow,
  rawInput: unknown,
  options?: DomainClockOptions,
): Promise<SearchRestaurantsResult> {
  const input = searchRestaurantsInputSchema.parse(rawInput);
  const targetCity = input.city ?? user.city;
  const now = options?.now ?? new Date();
  const limit = input.limit ?? 15;
  const queryLower = input.query?.toLowerCase();
  const cuisineLower = input.cuisine?.toLowerCase();

  const cityRestaurants: RestaurantRow[] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.city, targetCity));

  const filteredRestaurants = cityRestaurants.filter((r) => {
    if (cuisineLower && !matchesText(r.cuisine, cuisineLower)) {
      return false;
    }
    if (input.min_rating !== undefined && r.rating < input.min_rating) {
      return false;
    }
    if (input.price_band !== undefined && r.priceBand !== input.price_band) {
      return false;
    }
    return true;
  });

  if (filteredRestaurants.length === 0) {
    return {
      city: targetCity,
      untrusted_data_notice: UNTRUSTED_DATA_NOTICE,
      count: 0,
      restaurants: [],
    };
  }

  const allDishes: DishRow[] = await db
    .select()
    .from(dishes)
    .where(
      inArray(
        dishes.restaurantId,
        filteredRestaurants.map((r) => r.id),
      ),
    )
    .orderBy(asc(dishes.price));

  const dishesByRestaurant = new Map<string, DishRow[]>();
  for (const dish of allDishes) {
    const existing = dishesByRestaurant.get(dish.restaurantId);
    if (existing) {
      existing.push(dish);
    } else {
      dishesByRestaurant.set(dish.restaurantId, [dish]);
    }
  }

  const userOrigin = { lat: user.lat, lng: user.lng };
  const results: RestaurantSearchItem[] = [];

  for (const restaurant of filteredRestaurants) {
    const openCheck = evaluateRestaurantOpen(restaurant, now);
    if (input.open_only && !openCheck.open) {
      continue;
    }

    const distanceKm = calculateDistanceKm(userOrigin, {
      lat: restaurant.lat,
      lng: restaurant.lng,
    });
    const rDishes = dishesByRestaurant.get(restaurant.id) ?? [];
    const restaurantTextMatch =
      !queryLower ||
      matchesText(restaurant.name, queryLower) ||
      matchesText(restaurant.cuisine, queryLower) ||
      matchesText(restaurant.id, queryLower);

    let blockedMatchingCount = 0;
    const candidateDishes: DishRow[] = [];

    for (const dish of rDishes) {
      const dishQueryMatch = !queryLower || matchesText(dish.name, queryLower);
      if (queryLower && !restaurantTextMatch && !dishQueryMatch) {
        continue;
      }

      if (input.max_price !== undefined && dish.price > input.max_price) {
        continue;
      }
      if (input.min_spice !== undefined && dish.spiceLevel < input.min_spice) {
        continue;
      }
      if (input.max_spice !== undefined && dish.spiceLevel > input.max_spice) {
        continue;
      }

      const dishEta = calculateEtaMinutes([dish.prepMinutes], distanceKm);
      if (input.max_eta_minutes !== undefined && dishEta > input.max_eta_minutes) {
        continue;
      }

      const safety = checkDishSafety(dish, {
        diet: user.diet,
        allergens: user.allergens,
      });

      if (!safety.allowed) {
        blockedMatchingCount += 1;
        continue;
      }

      candidateDishes.push(dish);
    }

    const hasDishFilters =
      input.max_price !== undefined ||
      input.min_spice !== undefined ||
      input.max_spice !== undefined ||
      input.max_eta_minutes !== undefined;

    if (queryLower && !restaurantTextMatch && candidateDishes.length === 0 && blockedMatchingCount === 0) {
      continue;
    }

    if (hasDishFilters && candidateDishes.length === 0) {
      continue;
    }

    // Also hide restaurants with zero safe dishes unless the user explicitly queried by name/id.
    if (!queryLower && candidateDishes.length === 0) {
      continue;
    }

    const etaValues = candidateDishes.map((d) =>
      calculateEtaMinutes([d.prepMinutes], distanceKm),
    );
    const travelFloor = Math.ceil(calculateTravelMinutes(distanceKm));

    results.push({
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: wrapUntrustedText(restaurant.description),
      rating: restaurant.rating,
      price_band: restaurant.priceBand,
      open_hours: restaurant.openHours,
      is_open_flag: restaurant.isOpen,
      open_now: openCheck.open,
      closed_reason: openCheck.open ? null : (openCheck.message ?? "Closed"),
      distance_km: distanceKm,
      estimated_eta_range_minutes:
        etaValues.length > 0
          ? { min: Math.min(...etaValues), max: Math.max(...etaValues) }
          : { min: travelFloor + 10, max: travelFloor + 30 },
      matching_safe_dishes: candidateDishes
        .sort((a, b) => b.rating - a.rating || a.price - b.price)
        .slice(0, 5)
        .map((d) => toSafeDishSummary(d, distanceKm)),
      blocked_matching_dish_count: blockedMatchingCount,
    });
  }

  results.sort((a, b) => {
    if (a.open_now !== b.open_now) return a.open_now ? -1 : 1;
    if (a.rating !== b.rating) return b.rating - a.rating;
    return a.distance_km - b.distance_km;
  });

  const sliced = results.slice(0, limit);
  return {
    city: targetCity,
    untrusted_data_notice: UNTRUSTED_DATA_NOTICE,
    count: sliced.length,
    restaurants: sliced,
  };
}

export async function getMenu(
  db: AppDb,
  user: UserRow,
  rawInput: unknown,
  options?: DomainClockOptions,
): Promise<GetMenuResult> {
  const input = getMenuInputSchema.parse(rawInput);
  const now = options?.now ?? new Date();

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, input.restaurant_id))
    .limit(1);

  if (!restaurant) {
    throw new AppError(
      "RESTAURANT_NOT_FOUND",
      `Restaurant ${input.restaurant_id} was not found. Use search_restaurants to list valid restaurant ids.`,
      404,
    );
  }

  const restaurantDishes = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurant.id))
    .orderBy(asc(dishes.id));

  const distanceKm = calculateDistanceKm(
    { lat: user.lat, lng: user.lng },
    { lat: restaurant.lat, lng: restaurant.lng },
  );
  const openCheck = evaluateRestaurantOpen(restaurant, now);
  const queryLower = input.query?.toLowerCase();

  let allowedCount = 0;
  let blockedCount = 0;
  const menuItems: MenuDishItem[] = [];

  for (const dish of restaurantDishes) {
    if (queryLower && !matchesText(dish.name, queryLower)) {
      continue;
    }
    if (input.max_price !== undefined && dish.price > input.max_price) {
      continue;
    }
    if (input.min_spice !== undefined && dish.spiceLevel < input.min_spice) {
      continue;
    }
    if (input.max_spice !== undefined && dish.spiceLevel > input.max_spice) {
      continue;
    }

    const safety = checkDishSafety(dish, {
      diet: user.diet,
      allergens: user.allergens,
    });
    if (input.only_allowed && !safety.allowed) {
      continue;
    }

    if (safety.allowed) {
      allowedCount += 1;
    } else {
      blockedCount += 1;
    }

    menuItems.push({
      id: dish.id,
      restaurant_id: dish.restaurantId,
      name: dish.name,
      veg_type: dish.vegType,
      jain_friendly: dish.jainFriendly,
      spice_level: dish.spiceLevel,
      allergens: dish.allergens,
      price_rupees: dish.price,
      prep_minutes: dish.prepMinutes,
      eta_minutes: calculateEtaMinutes([dish.prepMinutes], distanceKm),
      rating: dish.rating,
      allowed_for_user: safety.allowed,
      blocked_code: safety.code ?? null,
      blocked_reason: safety.allowed ? null : (safety.message ?? null),
    });
  }

  return {
    untrusted_data_notice: UNTRUSTED_DATA_NOTICE,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: wrapUntrustedText(restaurant.description),
      rating: restaurant.rating,
      price_band: restaurant.priceBand,
      open_hours: restaurant.openHours,
      is_open_flag: restaurant.isOpen,
      open_now: openCheck.open,
      closed_reason: openCheck.open ? null : (openCheck.message ?? "Closed"),
      distance_km: distanceKm,
    },
    dishes: menuItems,
    summary: {
      total_returned: menuItems.length,
      allowed_count: allowedCount,
      blocked_count: blockedCount,
    },
  };
}
