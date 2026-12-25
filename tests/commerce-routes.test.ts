import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
  }),
}));

import { GET as cartGet, DELETE as cartDelete } from "@/app/api/cart/route";
import { POST as cartItemsPost } from "@/app/api/cart/items/route";
import { POST as previewPost } from "@/app/api/orders/preview/route";
import { GET as ordersGet, POST as ordersPost } from "@/app/api/orders/route";
import { GET as restaurantsGet } from "@/app/api/restaurants/route";

describe("commerce route authentication", () => {
  it("rejects unauthenticated requests with 401 UNAUTHORIZED", async () => {
    const responses = await Promise.all([
      restaurantsGet(new Request("http://localhost/api/restaurants")),
      cartGet(new Request("http://localhost/api/cart")),
      cartDelete(new Request("http://localhost/api/cart", { method: "DELETE" })),
      cartItemsPost(
        new Request("http://localhost/api/cart/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dish_id: "D0001", quantity: 1 }),
        }),
      ),
      previewPost(new Request("http://localhost/api/orders/preview", { method: "POST" })),
      ordersGet(new Request("http://localhost/api/orders")),
      ordersPost(
        new Request("http://localhost/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirmation_id: "conf_1234567890" }),
        }),
      ),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(401);
      const body = (await response.json()) as { code: string; message: string };
      expect(body.code).toBe("UNAUTHORIZED");
      expect(body.message.length).toBeGreaterThan(5);
    }
  });
});
