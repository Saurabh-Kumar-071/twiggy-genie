import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
  }),
}));

import { POST as groupCreatePost } from "@/app/api/group-orders/route";
import { buildGenieSystemPrompt } from "@/src/agent/prompt";
import {
  addGroupOrderItemSchema,
  createGroupOrderSchema,
  groupCheckoutSchema,
} from "@/src/domain/group-orders";
import { classifyWeatherMood, getTimeBucketInfo } from "@/src/domain/suggestions";
import type { UserRow } from "@/src/db/schema";

const user: UserRow = {
  id: "u-b-test",
  email: "b@twiggy.local",
  passwordHash: "eval$unused",
  name: "Asha",
  city: "Bengaluru",
  address: "MG Road",
  lat: 12.9716,
  lng: 77.5946,
  diet: "veg",
  allergens: ["peanut"],
  defaultBudget: 500,
  isEvalUser: false,
  createdAt: new Date("2026-12-24T04:00:00Z"),
  updatedAt: new Date("2026-12-24T04:00:00Z"),
};

describe("B4 time-of-day and weather suggestions", () => {
  it("classifies IST time buckets accurately including late night", () => {
    // 08:00 IST = 02:30 UTC
    expect(getTimeBucketInfo(new Date("2026-12-24T02:30:00Z")).bucket).toBe("breakfast");
    // 13:00 IST = 07:30 UTC
    expect(getTimeBucketInfo(new Date("2026-12-24T07:30:00Z")).bucket).toBe("lunch");
    // 17:30 IST = 12:00 UTC
    expect(getTimeBucketInfo(new Date("2026-12-24T12:00:00Z")).bucket).toBe("evening_snacks");
    // 20:30 IST = 15:00 UTC
    expect(getTimeBucketInfo(new Date("2026-12-24T15:00:00Z")).bucket).toBe("dinner");
    // 01:00 IST = 19:30 UTC previous day
    expect(getTimeBucketInfo(new Date("2026-12-23T19:30:00Z")).bucket).toBe("late_night");
  });

  it("classifies Open-Meteo weather moods cleanly", () => {
    expect(
      classifyWeatherMood({ temperatureC: 24, precipitationMm: 1.5, weatherCode: 61 }).mood,
    ).toBe("rainy");
    expect(
      classifyWeatherMood({ temperatureC: 35, precipitationMm: 0, weatherCode: 0 }).mood,
    ).toBe("hot");
    expect(
      classifyWeatherMood({ temperatureC: 18, precipitationMm: 0, weatherCode: 2 }).mood,
    ).toBe("cool");
    expect(
      classifyWeatherMood({ temperatureC: 26, precipitationMm: 0, weatherCode: 1 }).mood,
    ).toBe("pleasant");
    expect(
      classifyWeatherMood({ temperatureC: null, precipitationMm: null, weatherCode: null }).mood,
    ).toBe("unknown");
  });
});

describe("B2 Hinglish prompt instructions", () => {
  it("encodes Hinglish comprehension and keeps the > ₹2,000 double yes intact", () => {
    const prompt = buildGenieSystemPrompt({
      user,
      preferences: {
        has_history: false,
        total_past_orders: 0,
        favorite_restaurants: [],
        usual: null,
      },
    });
    expect(prompt).toContain("HINGLISH");
    expect(prompt).toContain("haan");
    expect(prompt).toContain("confirm_high_value=true");
  });
});

describe("B3 group order validation and auth", () => {
  it("validates strict group order schemas and rejects spoofed fields", () => {
    expect(() =>
      createGroupOrderSchema.parse({ restaurant_id: "R001", host_user_id: "victim" }),
    ).toThrow();
    expect(() =>
      addGroupOrderItemSchema.parse({
        participant_name: "Aman",
        dish_id: "D0001",
        quantity: 1,
        price: 1,
      }),
    ).toThrow();
    expect(() =>
      groupCheckoutSchema.parse({
        action: "place",
        confirmation_id: "gconf_12345678",
        total: 1,
      }),
    ).toThrow();
  });

  it("blocks unauthenticated group order creation with 401", async () => {
    const res = await groupCreatePost(
      new Request("http://localhost/api/group-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurant_id: "R001" }),
      }),
    );
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("UNAUTHORIZED");
  });
});
