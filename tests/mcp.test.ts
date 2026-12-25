import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import {
  DELETE as mcpDelete,
  GET as mcpGet,
  OPTIONS as mcpOptions,
  POST as mcpPost,
} from "@/app/mcp/route";
import type { AppDb } from "@/src/db";
import type { UserRow } from "@/src/db/schema";
import {
  createTwiggyMcpServer,
  TWIGGY_MCP_TOOL_NAMES,
} from "@/src/mcp/server";

const dummyUser: UserRow = {
  id: "u-test-mcp",
  email: "test@twiggy.local",
  passwordHash: "eval$unused",
  name: "Test User",
  city: "Bengaluru",
  address: "MG Road",
  lat: 12.9716,
  lng: 77.5946,
  diet: "veg",
  allergens: ["peanut"],
  defaultBudget: 500,
  isEvalUser: true,
  createdAt: new Date("2026-12-22T05:00:00Z"),
  updatedAt: new Date("2026-12-22T05:00:00Z"),
};

describe("MCP HTTP endpoint auth and CORS", () => {
  it("rejects unauthenticated POST, GET, and DELETE requests with 401 and WWW-Authenticate", async () => {
    const responses = await Promise.all([
      mcpPost(
        new Request("http://localhost/mcp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        }),
      ),
      mcpGet(new Request("http://localhost/mcp", { method: "GET" })),
      mcpDelete(new Request("http://localhost/mcp", { method: "DELETE" })),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain("Bearer");
      const body = (await res.json()) as { code: string; message: string };
      expect(body.code).toBe("UNAUTHORIZED");
      expect(body.message.length).toBeGreaterThan(5);
    }
  });

  it("responds to CORS preflight OPTIONS for MCP Inspector compatibility", async () => {
    const res = await mcpOptions();
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-headers")).toContain("Authorization");
    expect(res.headers.get("access-control-allow-headers")).toContain(
      "MCP-Protocol-Version",
    );
  });
});

describe("MCP server tool registry and strict validation", () => {
  it("exposes the exact 8 required tools with JSON schemas and rejects injected fields", async () => {
    const server = createTwiggyMcpServer({
      db: {} as AppDb,
      user: dummyUser,
    });
    const client = new Client({ name: "vitest-mcp-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      const listed = await client.listTools();
      const names = listed.tools.map((t) => t.name).sort();
      expect(names).toEqual([...TWIGGY_MCP_TOOL_NAMES].sort());
      expect(listed.tools).toHaveLength(8);

      for (const tool of listed.tools) {
        expect(tool.description?.length ?? 0).toBeGreaterThan(20);
        expect(tool.inputSchema.type).toBe("object");
        expect(tool.outputSchema?.type).toBe("object");
      }

      // Strict input schema must reject injected price / user_id before hitting the database.
      const forgedPrice = await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0001", quantity: 1, price: 1 },
      });
      expect(forgedPrice.isError).toBe(true);

      const forgedUser = await client.callTool({
        name: "place_order",
        arguments: { confirmation_id: "conf_12345678", user_id: "victim" },
      });
      expect(forgedUser.isError).toBe(true);
    } finally {
      await Promise.allSettled([client.close(), server.close()]);
    }
  });
});
