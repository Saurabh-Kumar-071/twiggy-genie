import { google } from "@ai-sdk/google";
import { stepCountIs, streamText, type ModelMessage } from "ai";
import { z } from "zod";
import type { AppDb } from "@/src/db";
import type { UserRow } from "@/src/db/schema";
import { createMcpToolBridge } from "@/src/agent/mcp-tools";
import { buildGenieSystemPrompt } from "@/src/agent/prompt";
import { getUserPreferences } from "@/src/domain/preferences";
import { AppError } from "@/src/lib/errors";

export const chatMessageSchema = z
  .object({
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(2000),
  })
  .strict();

export const chatRequestSchema = z
  .object({
    messages: z
      .array(chatMessageSchema)
      .min(1, "Send at least one message.")
      .max(24, "Conversation history is too long for one request."),
  })
  .strict();

export type ChatMessageInput = z.infer<typeof chatMessageSchema>;

export function getGeminiModelId(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured && configured.length > 0 ? configured : "gemini-3.5-flash-lite";
}

export function assertGeminiConfigured(): string {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new AppError(
      "LLM_NOT_CONFIGURED",
      "GOOGLE_GENERATIVE_AI_API_KEY is missing. Add your Gemini API key to .env.local (or Vercel env vars) and retry.",
      503,
    );
  }
  return getGeminiModelId();
}

export type GenieStreamEvent =
  | { type: "text_delta"; text: string }
  | { type: "tool_start"; id: string; name: string; summary: string; args: Record<string, unknown> }
  | {
      type: "tool_result";
      id: string;
      name: string;
      summary: string;
      duration_ms: number;
      is_error: boolean;
      error_code: string | null;
      output_preview: unknown;
    }
  | { type: "cart_changed" }
  | { type: "order_active"; order: Record<string, unknown> }
  | {
      type: "done";
      model: string;
      tool_call_count: number;
      finish_reason: string;
      usage: {
        input_tokens: number;
        output_tokens: number;
        total_tokens: number;
      };
    }
  | { type: "error"; code: string; message: string };

export function createGenieNdjsonStream(params: {
  db: AppDb;
  user: UserRow;
  messages: ChatMessageInput[];
  mcpUrl: string;
  bearerToken: string;
  onFinally?: () => Promise<void>;
}): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let toolCallCount = 0;
      let closeMcp: (() => Promise<void>) | null = null;

      const emit = (event: GenieStreamEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      try {
        const modelId = assertGeminiConfigured();
        const preferences = await getUserPreferences(params.db, params.user);
        const system = buildGenieSystemPrompt({
          user: params.user,
          preferences,
        });

        const bridge = await createMcpToolBridge({
          mcpUrl: params.mcpUrl,
          bearerToken: params.bearerToken,
          callbacks: {
            onToolStart: (event) => {
              toolCallCount += 1;
              emit({ type: "tool_start", ...event });
            },
            onToolResult: (event) => {
              emit({ type: "tool_result", ...event });
            },
            onCartChanged: () => {
              emit({ type: "cart_changed" });
            },
            onOrderActive: (order) => {
              emit({ type: "order_active", order });
            },
          },
        });
        closeMcp = bridge.close;

        const modelMessages: ModelMessage[] = params.messages.map((m) => ({
          role: m.role,
          content: m.content,
        }));

        const result = streamText({
          model: google(modelId),
          system,
          messages: modelMessages,
          tools: bridge.tools,
          stopWhen: stepCountIs(8),
        });

        for await (const textPart of result.textStream) {
          if (textPart.length > 0) {
            emit({ type: "text_delta", text: textPart });
          }
        }

        const [usage, finishReason] = await Promise.all([
          result.totalUsage,
          result.finishReason,
        ]);

        emit({
          type: "done",
          model: modelId,
          tool_call_count: toolCallCount,
          finish_reason: finishReason,
          usage: {
            input_tokens: usage.inputTokens ?? 0,
            output_tokens: usage.outputTokens ?? 0,
            total_tokens: usage.totalTokens ?? 0,
          },
        });
      } catch (error) {
        if (error instanceof AppError) {
          emit({ type: "error", code: error.code, message: error.message });
        } else {
          emit({
            type: "error",
            code: "AGENT_ERROR",
            message:
              "Genie ran into an error while responding. Check your Gemini key/quota and try again.",
          });
        }
      } finally {
        if (closeMcp) {
          await closeMcp();
        }
        if (params.onFinally) {
          await params.onFinally();
        }
        closed = true;
        try {
          controller.close();
        } catch {
          // Stream already closed by client abort.
        }
      }
    },
  });
}
