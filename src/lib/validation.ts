import { z } from "zod";
import { normalizeCity, SUPPORTED_CITIES } from "@/src/lib/cities";

export const DIET_VALUES = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIET_VALUES)[number];

export const KNOWN_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
] as const;

export const dietSchema = z
  .string()
  .trim()
  .transform((val) => {
    const lower = val.toLowerCase().replace(/[\s_-]+/g, "");
    if (lower === "veg" || lower === "vegetarian") return "veg";
    if (lower === "jain") return "jain";
    if (lower === "eggetarian" || lower === "egg") return "eggetarian";
    if (lower === "nonveg" || lower === "nonvegetarian") return "nonveg";
    return val;
  })
  .pipe(z.enum(DIET_VALUES));

export const citySchema = z
  .string()
  .trim()
  .transform((val, ctx) => {
    const normalized = normalizeCity(val);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message: `Unsupported city "${val}". Choose one of: ${SUPPORTED_CITIES.join(", ")}`,
      });
      return z.NEVER;
    }
    return normalized;
  });

export const allergenListSchema = z
  .array(z.string().trim().min(1).max(40))
  .max(20)
  .transform((items) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of items) {
      const normalized = item.toLowerCase().replace(/\s+/g, "_");
      if (!seen.has(normalized)) {
        seen.add(normalized);
        out.push(normalized);
      }
    }
    return out;
  });

export const budgetSchema = z
  .number()
  .finite()
  .int("Budget must be a whole number in rupees.")
  .min(50, "Budget must be at least ₹50.")
  .max(100000, "Budget must be ₹1,00,000 or less.");

export const signupSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80),
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(128, "Password is too long."),
    city: citySchema.default("Bengaluru"),
    address: z.string().trim().min(3, "Address must be at least 3 characters.").max(240).optional(),
    diet: dietSchema.default("veg"),
    allergens: allergenListSchema.default([]),
    default_budget: budgetSchema.default(500),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(160),
    password: z.string().min(1, "Password is required.").max(128),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80).optional(),
    city: citySchema.optional(),
    address: z.string().trim().min(3, "Address must be at least 3 characters.").max(240).optional(),
    diet: dietSchema.optional(),
    allergens: allergenListSchema.optional(),
    default_budget: budgetSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one profile field to update.",
  });

export const evalTokenSchema = z
  .object({
    diet: dietSchema.default("veg"),
    allergens: allergenListSchema.default([]),
    city: citySchema.default("Bengaluru"),
    budget: budgetSchema.default(500),
  })
  .strict();

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type EvalTokenInput = z.infer<typeof evalTokenSchema>;
