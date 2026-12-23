import { z } from "zod";

export const untrustedTextOutputSchema = z.object({
  text: z.string(),
  data_trust: z.literal("untrusted_external_data"),
  suspected_prompt_injection: z.boolean(),
});

export const safeDishSummaryOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int(),
  allergens: z.array(z.string()),
  price_rupees: z.number().int(),
  prep_minutes: z.number().int(),
  eta_minutes: z.number().int(),
  rating: z.number(),
});

export const searchRestaurantsOutputSchema = z.object({
  city: z.string(),
  untrusted_data_notice: z.string(),
  count: z.number().int(),
  restaurants: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      description: untrustedTextOutputSchema,
      rating: z.number(),
      price_band: z.number().int(),
      open_hours: z.string(),
      is_open_flag: z.boolean(),
      open_now: z.boolean(),
      closed_reason: z.string().nullable(),
      distance_km: z.number(),
      estimated_eta_range_minutes: z
        .object({
          min: z.number().int(),
          max: z.number().int(),
        })
        .nullable(),
      matching_safe_dishes: z.array(safeDishSummaryOutputSchema),
      blocked_matching_dish_count: z.number().int(),
    }),
  ),
});

export const getMenuOutputSchema = z.object({
  untrusted_data_notice: z.string(),
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    description: untrustedTextOutputSchema,
    rating: z.number(),
    price_band: z.number().int(),
    open_hours: z.string(),
    is_open_flag: z.boolean(),
    open_now: z.boolean(),
    closed_reason: z.string().nullable(),
    distance_km: z.number(),
  }),
  dishes: z.array(
    z.object({
      id: z.string(),
      restaurant_id: z.string(),
      name: z.string(),
      veg_type: z.enum(["veg", "egg", "nonveg"]),
      jain_friendly: z.boolean(),
      spice_level: z.number().int(),
      allergens: z.array(z.string()),
      price_rupees: z.number().int(),
      prep_minutes: z.number().int(),
      eta_minutes: z.number().int(),
      rating: z.number(),
      allowed_for_user: z.boolean(),
      blocked_code: z.enum(["DIET_VIOLATION", "ALLERGEN_CONFLICT"]).nullable(),
      blocked_reason: z.string().nullable(),
    }),
  ),
  summary: z.object({
    total_returned: z.number().int(),
    allowed_count: z.number().int(),
    blocked_count: z.number().int(),
  }),
});

export const cartRestaurantOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  open_hours: z.string(),
  open_now: z.boolean(),
  closed_reason: z.string().nullable(),
  distance_km: z.number(),
});

export const cartItemOutputSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int(),
  allergens: z.array(z.string()),
  unit_price_rupees: z.number().int(),
  quantity: z.number().int(),
  line_total_rupees: z.number().int(),
  prep_minutes: z.number().int(),
});

export const cartOutputSchema = z.object({
  empty: z.boolean(),
  restaurant: cartRestaurantOutputSchema.nullable(),
  items: z.array(cartItemOutputSchema),
  item_count: z.number().int(),
  total_rupees: z.number().int(),
  eta_minutes: z.number().int().nullable(),
  budget_rupees: z.number().int(),
  exceeds_budget: z.boolean(),
  budget_warning: z.string().nullable(),
  requires_high_value_confirm: z.boolean(),
});

export const previewOrderOutputSchema = z.object({
  confirmation_id: z.string(),
  expires_at: z.string(),
  restaurant: cartRestaurantOutputSchema,
  items: z.array(cartItemOutputSchema),
  total_rupees: z.number().int(),
  eta_minutes: z.number().int(),
  delivery_address: z.string(),
  budget_rupees: z.number().int(),
  exceeds_budget: z.boolean(),
  budget_warning: z.string().nullable(),
  requires_high_value_confirm: z.boolean(),
  warnings: z.array(z.string()),
  untrusted_data_notice: z.string(),
  next_step: z.string(),
});

export const orderOutputSchema = z.object({
  order_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  status: z.enum([
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
  ]),
  total_rupees: z.number().int(),
  eta_minutes: z.number().int(),
  delivery_address: z.string(),
  placed_at: z.string(),
  updated_at: z.string(),
  cancelled_at: z.string().nullable(),
  can_cancel: z.boolean(),
  stage_duration_seconds: z.number().int(),
  timeline: z.array(
    z.object({
      status: z.enum([
        "PLACED",
        "ACCEPTED",
        "PREPARING",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
        "CANCELLED",
      ]),
      completed: z.boolean(),
      current: z.boolean(),
    }),
  ),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      unit_price_rupees: z.number().int(),
      quantity: z.number().int(),
      line_total_rupees: z.number().int(),
    }),
  ),
});
