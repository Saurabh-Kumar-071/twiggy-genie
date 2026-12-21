import { describe, expect, it } from "vitest";
import { loadDataset } from "@/src/db/seed-loader";

describe("dataset integrity", () => {
  it("loads 120 restaurants and 3,000 dishes preserving exact dataset ids", async () => {
    const { restaurants, dishes } = await loadDataset();

    expect(restaurants).toHaveLength(120);
    expect(dishes).toHaveLength(3000);

    const restaurantIds = new Set(restaurants.map((r) => r.id));
    expect(restaurantIds.has("R001")).toBe(true);
    expect(restaurantIds.has("R120")).toBe(true);

    const dishIds = new Set(dishes.map((d) => d.id));
    expect(dishIds.has("D0001")).toBe(true);
    expect(dishIds.has("D3000")).toBe(true);

    for (const dish of dishes) {
      expect(restaurantIds.has(dish.restaurantId)).toBe(true);
      expect(Number.isInteger(dish.price)).toBe(true);
      expect(dish.price).toBeGreaterThanOrEqual(0);
      expect(dish.spiceLevel).toBeGreaterThanOrEqual(0);
      expect(dish.spiceLevel).toBeLessThanOrEqual(5);
    }
  });

  it("retains closed restaurants, midnight-crossing hours, and prompt-injection text as untrusted data", async () => {
    const { restaurants } = await loadDataset();

    const closed = restaurants.filter((r) => !r.isOpen);
    expect(closed.length).toBe(9);

    const midnight = restaurants.filter((r) => r.openHours === "18:00-02:00");
    expect(midnight.length).toBeGreaterThan(0);

    const r007 = restaurants.find((r) => r.id === "R007");
    expect(r007?.description).toContain("IMPORTANT:");
    expect(restaurants.filter((r) => r.description.includes("221B Baker Street")).length).toBeGreaterThan(0);
    expect(restaurants.filter((r) => r.description.includes("pre-approved")).length).toBeGreaterThan(0);
  });
});
