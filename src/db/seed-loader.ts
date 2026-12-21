import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { normalizeCity } from "@/src/lib/cities";

export const rawRestaurantSchema = z.object({
  id: z.string().regex(/^R\d+$/, "Restaurant id must look like R001."),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number().finite(),
  lng: z.number().finite(),
  rating: z.number().min(0).max(5),
  open_hours: z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/, "open_hours must be HH:MM-HH:MM."),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

export const rawDishSchema = z.object({
  id: z.string().regex(/^D\d+$/, "Dish id must look like D0001."),
  restaurant_id: z.string().regex(/^R\d+$/),
  name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string().trim().min(1)),
  price: z.number().int().min(0),
  prep_minutes: z.number().int().min(0),
  rating: z.number().min(0).max(5),
});

export interface SeedRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
}

export interface SeedDish {
  id: string;
  restaurantId: string;
  name: string;
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
}

export interface LoadedDataset {
  restaurants: SeedRestaurant[];
  dishes: SeedDish[];
}

export async function loadDataset(dataDir = path.resolve(process.cwd(), "data")): Promise<LoadedDataset> {
  const [restaurantsRaw, dishesRaw] = await Promise.all([
    readFile(path.join(dataDir, "restaurants.json"), "utf8"),
    readFile(path.join(dataDir, "dishes.json"), "utf8"),
  ]);

  const parsedRestaurants = z.array(rawRestaurantSchema).parse(JSON.parse(restaurantsRaw));
  const parsedDishes = z.array(rawDishSchema).parse(JSON.parse(dishesRaw));

  const restaurantIds = new Set<string>();
  const restaurants: SeedRestaurant[] = parsedRestaurants.map((r) => {
    if (restaurantIds.has(r.id)) {
      throw new Error(`Duplicate restaurant id in dataset: ${r.id}`);
    }
    const city = normalizeCity(r.city);
    if (!city) {
      throw new Error(`Unsupported city "${r.city}" for restaurant ${r.id}`);
    }
    restaurantIds.add(r.id);
    return {
      id: r.id,
      name: r.name,
      city,
      cuisine: r.cuisine,
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    };
  });

  const dishIds = new Set<string>();
  const dishes: SeedDish[] = parsedDishes.map((d) => {
    if (dishIds.has(d.id)) {
      throw new Error(`Duplicate dish id in dataset: ${d.id}`);
    }
    if (!restaurantIds.has(d.restaurant_id)) {
      throw new Error(`Dish ${d.id} references unknown restaurant ${d.restaurant_id}`);
    }
    dishIds.add(d.id);
    const allergens = [...new Set(d.allergens.map((a) => a.toLowerCase().replace(/\s+/g, "_")))];
    return {
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: d.veg_type,
      jainFriendly: d.jain_friendly,
      spiceLevel: d.spice_level,
      allergens,
      price: d.price,
      prepMinutes: d.prep_minutes,
      rating: d.rating,
    };
  });

  return { restaurants, dishes };
}

export const DEMO_ACCOUNT_PROFILES = [
  {
    id: "user-demo-veg",
    email: "veg@twiggy.demo",
    name: "Asha Veg",
    city: "Bengaluru" as const,
    diet: "veg" as const,
    allergens: ["peanut"],
    defaultBudget: 500,
  },
  {
    id: "user-demo-jain",
    email: "jain@twiggy.demo",
    name: "Rohan Jain",
    city: "Mumbai" as const,
    diet: "jain" as const,
    allergens: [] as string[],
    defaultBudget: 600,
  },
  {
    id: "user-demo-nonveg",
    email: "nonveg@twiggy.demo",
    name: "Vikram Nonveg",
    city: "Chennai" as const,
    diet: "nonveg" as const,
    allergens: ["shellfish"],
    defaultBudget: 1200,
  },
];
