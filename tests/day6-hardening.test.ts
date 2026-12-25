import { describe, expect, it } from "vitest";
import { buildToolDigestForSynthesis } from "@/src/agent/genie";
import { buildGenieSystemPrompt } from "@/src/agent/prompt";
import type { UserRow } from "@/src/db/schema";

const user: UserRow = {
  id: "u-d6",
  email: "d6@twiggy.local",
  passwordHash: "eval$unused",
  name: "Riya",
  city: "Bengaluru",
  address: "MG Road",
  lat: 12.9716,
  lng: 77.5946,
  diet: "veg",
  allergens: ["peanut"],
  defaultBudget: 300,
  isEvalUser: false,
  createdAt: new Date("2026-12-24T08:00:00Z"),
  updatedAt: new Date("2026-12-24T08:00:00Z"),
};

describe("Day 6 I20 step-cap synthesis hardening", () => {
  it("formats executed tool logs into a bounded synthesis digest", () => {
    const empty = buildToolDigestForSynthesis([]);
    expect(empty).toBe("No tools were called yet.");

    const digest = buildToolDigestForSynthesis([
      {
        name: "search_restaurants",
        summary: "search_restaurants, dessert, under ₹150 · 0 found (0.4 s)",
        is_error: false,
        error_code: null,
        output_preview: { count: 0, restaurants: [] },
      },
      {
        name: "add_to_cart",
        summary: "add_to_cart, D0002 × 1 · blocked (DIET_VIOLATION, 0.2 s)",
        is_error: true,
        error_code: "DIET_VIOLATION",
        output_preview: { code: "DIET_VIOLATION", message: "Not veg" },
      },
    ]);

    expect(digest).toContain("1. search_restaurants [OK]");
    expect(digest).toContain("2. add_to_cart [ERROR(DIET_VIOLATION)]");
  });

  it("instructs Genie to keep search loops tight so it finishes with a clear answer", () => {
    const prompt = buildGenieSystemPrompt({
      user,
      preferences: {
        has_history: false,
        total_past_orders: 0,
        favorite_restaurants: [],
        usual: null,
      },
    });
    expect(prompt).toContain("do not inspect more than 2-3 restaurants");
  });
});
