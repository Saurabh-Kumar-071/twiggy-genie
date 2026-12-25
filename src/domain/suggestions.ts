import { eq, inArray } from "drizzle-orm";
import type { AppDb } from "@/src/db";
import { dishes, restaurants, type UserRow } from "@/src/db/schema";
import {
  calculateDistanceKm,
  calculateEtaMinutes,
  checkDishSafety,
  evaluateRestaurantOpen,
} from "@/src/domain/rules";

export type TimeBucket =
  | "breakfast"
  | "lunch"
  | "evening_snacks"
  | "dinner"
  | "late_night";

export type WeatherMood = "rainy" | "hot" | "cool" | "pleasant" | "unknown";

export interface WeatherContext {
  temperature_c: number | null;
  precipitation_mm: number | null;
  weather_code: number | null;
  mood: WeatherMood;
  label: string;
  source: "open-meteo" | "fallback";
}

export interface DishSuggestion {
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  price_rupees: number;
  spice_level: number;
  eta_minutes: number;
  reason: string;
  prompt_text: string;
}

export interface SuggestionsResult {
  city: string;
  ist_hour: number;
  time_bucket: TimeBucket;
  time_label: string;
  weather: WeatherContext;
  headline: string;
  suggestions: DishSuggestion[];
}

export function getIstHour(date: Date): number {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  });
  const hour = Number.parseInt(formatter.format(date), 10);
  return hour === 24 ? 0 : hour;
}

export function getTimeBucketInfo(date: Date): {
  istHour: number;
  bucket: TimeBucket;
  label: string;
  preferredCuisines: string[];
  keywords: string[];
} {
  const istHour = getIstHour(date);
  if (istHour >= 6 && istHour < 11) {
    return {
      istHour,
      bucket: "breakfast",
      label: "Breakfast",
      preferredCuisines: ["South Indian", "Healthy"],
      keywords: ["idli", "dosa", "upma", "vada", "poha", "paratha", "salad"],
    };
  }
  if (istHour >= 11 && istHour < 16) {
    return {
      istHour,
      bucket: "lunch",
      label: "Lunch",
      preferredCuisines: ["North Indian", "Biryani", "South Indian", "Healthy"],
      keywords: ["biryani", "rice", "thali", "dal", "paneer", "bowl", "dosa"],
    };
  }
  if (istHour >= 16 && istHour < 19) {
    return {
      istHour,
      bucket: "evening_snacks",
      label: "Evening snacks",
      preferredCuisines: ["Street Food", "Desserts", "Chinese"],
      keywords: ["chaat", "vada", "samosa", "noodles", "momos", "roll", "cake", "jamun"],
    };
  }
  if (istHour >= 19 && istHour < 23) {
    return {
      istHour,
      bucket: "dinner",
      label: "Dinner",
      preferredCuisines: ["North Indian", "Biryani", "Chinese", "Seafood"],
      keywords: ["biryani", "curry", "paneer", "noodles", "fried rice", "masala", "naan"],
    };
  }
  return {
    istHour,
    bucket: "late_night",
    label: "Late night",
    preferredCuisines: ["Biryani", "Chinese", "Street Food", "Desserts"],
    keywords: ["biryani", "noodles", "fried rice", "roll", "jamun", "dosa"],
  };
}

export function classifyWeatherMood(params: {
  temperatureC: number | null;
  precipitationMm: number | null;
  weatherCode: number | null;
}): { mood: WeatherMood; label: string } {
  const code = params.weatherCode ?? -1;
  const isRainCode =
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82) ||
    (code >= 95 && code <= 99);

  if (isRainCode || (params.precipitationMm !== null && params.precipitationMm > 0.2)) {
    return { mood: "rainy", label: "Rainy & cozy" };
  }
  if (params.temperatureC !== null && params.temperatureC >= 32) {
    return { mood: "hot", label: `Warm (${Math.round(params.temperatureC)}°C)` };
  }
  if (params.temperatureC !== null && params.temperatureC <= 21) {
    return { mood: "cool", label: `Cool (${Math.round(params.temperatureC)}°C)` };
  }
  if (params.temperatureC !== null) {
    return { mood: "pleasant", label: `Pleasant (${Math.round(params.temperatureC)}°C)` };
  }
  return { mood: "unknown", label: "Weather unavailable" };
}

interface CacheEntry {
  expiresAt: number;
  value: WeatherContext;
}

const weatherCache = new Map<string, CacheEntry>();
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;

export async function fetchCityWeather(
  lat: number,
  lng: number,
  city: string,
): Promise<WeatherContext> {
  const key = `${city}:${lat.toFixed(2)}:${lng.toFixed(2)}`;
  const cached = weatherCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const baseUrl = (
    process.env.OPEN_METEO_BASE_URL?.trim() ||
    "https://api.open-meteo.com/v1/forecast"
  ).replace(/\/$/, "");

  try {
    const url = `${baseUrl}?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&current=temperature_2m,precipitation,weather_code&timezone=Asia%2FKolkata`;
    const response = await fetch(url, {
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const payload = (await response.json()) as {
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        weather_code?: number;
      };
    };
    const temperatureC =
      typeof payload.current?.temperature_2m === "number"
        ? payload.current.temperature_2m
        : null;
    const precipitationMm =
      typeof payload.current?.precipitation === "number"
        ? payload.current.precipitation
        : null;
    const weatherCode =
      typeof payload.current?.weather_code === "number"
        ? payload.current.weather_code
        : null;
    const classified = classifyWeatherMood({
      temperatureC,
      precipitationMm,
      weatherCode,
    });
    const value: WeatherContext = {
      temperature_c: temperatureC,
      precipitation_mm: precipitationMm,
      weather_code: weatherCode,
      mood: classified.mood,
      label: classified.label,
      source: "open-meteo",
    };
    weatherCache.set(key, {
      expiresAt: Date.now() + WEATHER_CACHE_TTL_MS,
      value,
    });
    return value;
  } catch {
    return {
      temperature_c: null,
      precipitation_mm: null,
      weather_code: null,
      mood: "unknown",
      label: "Time-based picks",
      source: "fallback",
    };
  }
}

export async function getContextualSuggestions(
  db: AppDb,
  user: UserRow,
  options?: { now?: Date; weatherOverride?: WeatherContext },
): Promise<SuggestionsResult> {
  const now = options?.now ?? new Date();
  const timeInfo = getTimeBucketInfo(now);
  const weather =
    options?.weatherOverride ??
    (await fetchCityWeather(user.lat, user.lng, user.city));

  const cityRestaurants = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.city, user.city));

  const openRestaurants = cityRestaurants.filter(
    (r) => evaluateRestaurantOpen(r, now).open,
  );

  // If no restaurant is open right now (e.g. 04:00 IST), still show safe daytime picks labeled cleanly.
  const poolRestaurants =
    openRestaurants.length > 0 ? openRestaurants : cityRestaurants.filter((r) => r.isOpen);

  if (poolRestaurants.length === 0) {
    return {
      city: user.city,
      ist_hour: timeInfo.istHour,
      time_bucket: timeInfo.bucket,
      time_label: timeInfo.label,
      weather,
      headline: `${timeInfo.label} picks for ${user.city}`,
      suggestions: [],
    };
  }

  const allDishes = await db
    .select()
    .from(dishes)
    .where(
      inArray(
        dishes.restaurantId,
        poolRestaurants.map((r) => r.id),
      ),
    );
  const restaurantMap = new Map(poolRestaurants.map((r) => [r.id, r]));

  const scored: { score: number; suggestion: DishSuggestion }[] = [];

  for (const dish of allDishes) {
    const rest = restaurantMap.get(dish.restaurantId);
    if (!rest) continue;

    // Strictly enforce user diet & allergens on every suggestion.
    const safety = checkDishSafety(dish, {
      diet: user.diet,
      allergens: user.allergens,
    });
    if (!safety.allowed) continue;

    const withinBudget = dish.price <= user.defaultBudget;
    let score = dish.rating + rest.rating * 0.5 + (withinBudget ? 2 : 0);

    const nameLower = dish.name.toLowerCase();
    if (timeInfo.preferredCuisines.includes(rest.cuisine)) score += 2.5;
    if (timeInfo.keywords.some((kw) => nameLower.includes(kw))) score += 2;

    let reason = `${timeInfo.label} favourite`;
    if (weather.mood === "rainy") {
      if (dish.spiceLevel >= 2 || /soup|chaat|vada|dosa|biryani|noodles/.test(nameLower)) {
        score += 2.5;
        reason = "Warm & comforting for rainy weather";
      }
    } else if (weather.mood === "hot") {
      if (dish.spiceLevel <= 2 || rest.cuisine === "Healthy" || rest.cuisine === "Desserts") {
        score += 2.5;
        reason = "Light & cooling for warm weather";
      }
    } else if (weather.mood === "cool") {
      if (dish.spiceLevel >= 2 || rest.cuisine === "North Indian" || rest.cuisine === "Biryani") {
        score += 2.5;
        reason = "Hot comfort food for cool weather";
      }
    }

    const distanceKm = calculateDistanceKm(
      { lat: user.lat, lng: user.lng },
      { lat: rest.lat, lng: rest.lng },
    );
    const etaMinutes = calculateEtaMinutes([dish.prepMinutes], distanceKm);

    scored.push({
      score,
      suggestion: {
        dish_id: dish.id,
        dish_name: dish.name,
        restaurant_id: rest.id,
        restaurant_name: rest.name,
        cuisine: rest.cuisine,
        price_rupees: dish.price,
        spice_level: dish.spiceLevel,
        eta_minutes: etaMinutes,
        reason,
        prompt_text: `Add 1 ${dish.name} (${dish.id}) from ${rest.name} (${rest.id}) to my cart and preview the order`,
      },
    });
  }

  scored.sort((a, b) => b.score - a.score || a.suggestion.price_rupees - b.suggestion.price_rupees);

  const picked: DishSuggestion[] = [];
  const seenRestaurants = new Set<string>();
  for (const entry of scored) {
    if (seenRestaurants.has(entry.suggestion.restaurant_id)) continue;
    seenRestaurants.add(entry.suggestion.restaurant_id);
    picked.push(entry.suggestion);
    if (picked.length >= 4) break;
  }

  const headline =
    weather.mood !== "unknown"
      ? `${timeInfo.label} picks · ${weather.label} in ${user.city}`
      : `${timeInfo.label} picks in ${user.city}`;

  return {
    city: user.city,
    ist_hour: timeInfo.istHour,
    time_bucket: timeInfo.bucket,
    time_label: timeInfo.label,
    weather,
    headline,
    suggestions: picked,
  };
}
