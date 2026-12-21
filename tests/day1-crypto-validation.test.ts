import { describe, expect, it } from "vitest";
import {
  createOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "@/src/lib/crypto";
import {
  evalTokenSchema,
  loginSchema,
  signupSchema,
  updateProfileSchema,
} from "@/src/lib/validation";

describe("crypto helpers", () => {
  it("hashes and verifies passwords with random salts", async () => {
    const first = await hashPassword("StrongPass#123");
    const second = await hashPassword("StrongPass#123");

    expect(first).not.toBe(second);
    expect(first.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("StrongPass#123", first)).toBe(true);
    expect(await verifyPassword("WrongPass#123", first)).toBe(false);
    expect(await verifyPassword("StrongPass#123", "invalid$hash")).toBe(false);
  });

  it("generates unique opaque tokens and deterministic SHA-256 hashes", () => {
    const tokenA = createOpaqueToken();
    const tokenB = createOpaqueToken();

    expect(tokenA).not.toBe(tokenB);
    expect(tokenA.length).toBeGreaterThanOrEqual(40);
    expect(hashToken(tokenA)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(tokenA)).toBe(hashToken(tokenA));
    expect(hashToken(tokenA)).not.toBe(tokenA);
  });
});

describe("auth and eval validation schemas", () => {
  it("normalizes city aliases, diet labels, and deduplicates allergens", () => {
    const parsed = evalTokenSchema.parse({
      diet: "Vegetarian",
      allergens: ["Peanut", " peanut ", "Tree Nut", "TREE_NUT"],
      city: "bangalore",
      budget: 500,
    });

    expect(parsed).toEqual({
      diet: "veg",
      allergens: ["peanut", "tree_nut"],
      city: "Bengaluru",
      budget: 500,
    });
  });

  it("rejects extra injected fields such as user_id or price", () => {
    expect(() =>
      signupSchema.parse({
        name: "Asha",
        email: "asha@example.com",
        password: "Password#1",
        city: "Pune",
        diet: "jain",
        user_id: "attacker-id",
      }),
    ).toThrow();

    expect(() =>
      updateProfileSchema.parse({
        diet: "veg",
        user_id: "other-user",
      }),
    ).toThrow();

    expect(() =>
      evalTokenSchema.parse({
        diet: "veg",
        allergens: [],
        city: "Delhi",
        budget: 400,
        price: 1,
      }),
    ).toThrow();
  });

  it("rejects unsupported cities, fractional budgets, and empty profile updates", () => {
    expect(() =>
      evalTokenSchema.parse({
        diet: "veg",
        allergens: [],
        city: "Atlantis",
        budget: 500,
      }),
    ).toThrow();

    expect(() =>
      evalTokenSchema.parse({
        diet: "veg",
        allergens: [],
        city: "Mumbai",
        budget: 299.5,
      }),
    ).toThrow();

    expect(() => updateProfileSchema.parse({})).toThrow();
    expect(() => loginSchema.parse({ email: "not-an-email", password: "x" })).toThrow();
  });
});
