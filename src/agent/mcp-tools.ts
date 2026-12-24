import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { jsonSchema, tool, type ToolSet } from "ai";

export interface ToolTraceEvent {
  id: string;
  name: string;
  summary: string;
  args: Record<string, unknown>;
}

export interface ToolResultEvent {
  id: string;
  name: string;
  summary: string;
  duration_ms: number;
  is_error: boolean;
  error_code: string | null;
  output_preview: unknown;
}

export interface McpToolBridgeCallbacks {
  onToolStart?: (event: ToolTraceEvent) => void;
  onToolResult?: (event: ToolResultEvent) => void;
  onCartChanged?: () => void;
  onOrderActive?: (order: Record<string, unknown>) => void;
}

function formatDuration(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

export function summarizeToolCall(
  name: string,
  args: Record<string, unknown>,
): string {
  const parts: string[] = [];
  switch (name) {
    case "search_restaurants": {
      if (typeof args.query === "string") parts.push(args.query);
      if (typeof args.cuisine === "string") parts.push(args.cuisine);
      if (typeof args.max_price === "number") parts.push(`under ₹${args.max_price}`);
      if (typeof args.max_eta_minutes === "number") parts.push(`${args.max_eta_minutes} min`);
      if (typeof args.city === "string") parts.push(args.city);
      return parts.length > 0 ? `${name}, ${parts.join(", ")}` : name;
    }
    case "get_menu":
      return typeof args.restaurant_id === "string"
        ? `${name}, ${args.restaurant_id}`
        : name;
    case "add_to_cart": {
      const dish = typeof args.dish_id === "string" ? args.dish_id : "dish";
      const qty = typeof args.quantity === "number" ? args.quantity : 1;
      if (args.mode === "set" && qty === 0) return `${name}, remove ${dish}`;
      if (typeof args.replace_dish_id === "string") {
        return `${name}, swap ${args.replace_dish_id} -> ${dish}`;
      }
      return `${name}, ${dish} × ${qty}`;
    }
    case "place_order":
      return args.confirm_high_value === true
        ? `${name}, high-value confirmed`
        : name;
    case "track_order":
    case "cancel_order":
      return typeof args.order_id === "string"
        ? `${name}, ${args.order_id}`
        : name;
    default:
      return name;
  }
}

export function summarizeToolResult(
  name: string,
  callSummary: string,
  payload: Record<string, unknown> | null,
  isError: boolean,
  durationMs: number,
): string {
  if (isError) {
    const code = typeof payload?.code === "string" ? payload.code : "ERROR";
    return `${callSummary} · blocked (${code}, ${formatDuration(durationMs)})`;
  }

  if (name === "search_restaurants" && typeof payload?.count === "number") {
    return `${callSummary} · ${payload.count} found (${formatDuration(durationMs)})`;
  }
  if (name === "add_to_cart" && typeof payload?.total_rupees === "number") {
    const items = Array.isArray(payload.items) ? payload.items : [];
    const firstItem = items[0] as { name?: string; quantity?: number } | undefined;
    if (firstItem?.name && typeof firstItem.quantity === "number" && items.length === 1) {
      return `add_to_cart, ${firstItem.name} × ${firstItem.quantity} (${formatDuration(durationMs)})`;
    }
    return `add_to_cart, ₹${payload.total_rupees} (${formatDuration(durationMs)})`;
  }
  if (name === "preview_order" && typeof payload?.total_rupees === "number") {
    return `preview_order, ₹${payload.total_rupees} (${formatDuration(durationMs)})`;
  }
  if (name === "place_order" && typeof payload?.order_id === "string") {
    return `place_order, ${payload.order_id} (${formatDuration(durationMs)})`;
  }
  if (name === "track_order" && typeof payload?.status === "string") {
    return `track_order, ${payload.status} (${formatDuration(durationMs)})`;
  }
  if (name === "cancel_order" && typeof payload?.status === "string") {
    return `cancel_order, ${payload.status} (${formatDuration(durationMs)})`;
  }

  return `${callSummary} (${formatDuration(durationMs)})`;
}

function parseToolPayload(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const result = raw as {
    structuredContent?: unknown;
    content?: { type?: string; text?: string }[];
  };
  if (
    result.structuredContent &&
    typeof result.structuredContent === "object"
  ) {
    return result.structuredContent as Record<string, unknown>;
  }
  const firstText = Array.isArray(result.content)
    ? result.content.find((c) => c.type === "text" && typeof c.text === "string")?.text
    : undefined;
  if (!firstText) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(firstText);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function createMcpToolBridge(params: {
  mcpUrl: string;
  bearerToken: string;
  callbacks?: McpToolBridgeCallbacks;
}): Promise<{
  tools: ToolSet;
  toolNames: string[];
  close: () => Promise<void>;
}> {
  const client = new Client({ name: "twiggy-genie-web-agent", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(params.mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${params.bearerToken}`,
      },
    },
  });

  await client.connect(transport);
  const listed = await client.listTools();
  const tools: ToolSet = {};
  let callCounter = 0;

  for (const mcpTool of listed.tools) {
    const inputSchema = jsonSchema<Record<string, unknown>>(
      mcpTool.inputSchema as Parameters<typeof jsonSchema>[0],
    );

    tools[mcpTool.name] = tool({
      description: mcpTool.description ?? mcpTool.name,
      inputSchema,
      execute: async (args: Record<string, unknown>) => {
        const callId = `tc_${++callCounter}`;
        const callSummary = summarizeToolCall(mcpTool.name, args);
        params.callbacks?.onToolStart?.({
          id: callId,
          name: mcpTool.name,
          summary: callSummary,
          args,
        });

        const startedAt = Date.now();
        const rawResult = await client.callTool({
          name: mcpTool.name,
          arguments: args,
        });
        const durationMs = Date.now() - startedAt;
        const isError = rawResult.isError === true;
        const payload = parseToolPayload(rawResult);
        const errorCode =
          isError && typeof payload?.code === "string" ? payload.code : null;
        const resultSummary = summarizeToolResult(
          mcpTool.name,
          callSummary,
          payload,
          isError,
          durationMs,
        );

        params.callbacks?.onToolResult?.({
          id: callId,
          name: mcpTool.name,
          summary: resultSummary,
          duration_ms: durationMs,
          is_error: isError,
          error_code: errorCode,
          output_preview: payload,
        });

        if (!isError) {
          if (mcpTool.name === "add_to_cart" || mcpTool.name === "place_order") {
            params.callbacks?.onCartChanged?.();
          }
          if (
            (mcpTool.name === "place_order" ||
              mcpTool.name === "track_order" ||
              mcpTool.name === "cancel_order") &&
            payload
          ) {
            params.callbacks?.onOrderActive?.(payload);
          }
        }

        if (isError) {
          return {
            ok: false,
            error: payload ?? {
              code: "TOOL_ERROR",
              message: "The tool rejected this request.",
            },
          };
        }

        return payload ?? {};
      },
    });
  }

  return {
    tools,
    toolNames: listed.tools.map((t) => t.name),
    close: async () => {
      await Promise.allSettled([client.close(), transport.close()]);
    },
  };
}
