import { z } from "zod";
import { citySchema } from "@/src/lib/validation";

export const restaurantIdSchema = z
  .string()
  .trim()
  .regex(/^R\d+$/, "Restaurant id must match format R001.");

export const dishIdSchema = z
  .string()
  .trim()
  .regex(/^D\d+$/, "Dish id must match format D0001.");

export const orderIdSchema = z
  .string()
  .trim()
  .min(4, "Order id is required.")
  .max(80);

export const searchRestaurantsInputSchema = z
  .object({
    query: z.string().trim().min(1).max(120).optional(),
    city: citySchema.optional(),
    cuisine: z.string().trim().min(1).max(60).optional(),
    min_rating: z.number().finite().min(0).max(5).optional(),
    price_band: z.number().int().min(1).max(4).optional(),
    max_price: z.number().int().min(1).max(100000).optional(),
    min_spice: z.number().int().min(0).max(5).optional(),
    max_spice: z.number().int().min(0).max(5).optional(),
    max_eta_minutes: z.number().int().min(1).max(240).optional(),
    open_only: z.boolean().optional(),
    limit: z.number().int().min(1).max(50).optional(),
  })
  .strict();

export const getMenuInputSchema = z
  .object({
    restaurant_id: restaurantIdSchema,
    query: z.string().trim().min(1).max(120).optional(),
    max_price: z.number().int().min(1).max(100000).optional(),
    min_spice: z.number().int().min(0).max(5).optional(),
    max_spice: z.number().int().min(0).max(5).optional(),
    only_allowed: z.boolean().optional(),
  })
  .strict();

export const addToCartInputSchema = z
  .object({
    dish_id: dishIdSchema,
    quantity: z.number().int().min(0).max(50).default(1),
    mode: z.enum(["add", "set"]).default("add"),
    replace_dish_id: dishIdSchema.optional(),
    clear_cart: z.boolean().optional(),
  })
  .strict();

export const updateCartItemInputSchema = z
  .object({
    quantity: z.number().int().min(0).max(50),
  })
  .strict();

export const previewOrderInputSchema = z.object({}).strict();

export const placeOrderInputSchema = z
  .object({
    confirmation_id: z.string().trim().min(8, "Valid confirmation_id from preview_order is required.").max(120),
    confirm_high_value: z.boolean().optional(),
  })
  .strict();

export const trackOrderInputSchema = z
  .object({
    order_id: orderIdSchema,
  })
  .strict();

export const cancelOrderInputSchema = z
  .object({
    order_id: orderIdSchema,
    reason: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export type SearchRestaurantsInput = z.infer<typeof searchRestaurantsInputSchema>;
export type GetMenuInput = z.infer<typeof getMenuInputSchema>;
export type AddToCartInput = z.infer<typeof addToCartInputSchema>;
export type PlaceOrderInput = z.infer<typeof placeOrderInputSchema>;
export type TrackOrderInput = z.infer<typeof trackOrderInputSchema>;
export type CancelOrderInput = z.infer<typeof cancelOrderInputSchema>;
