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

export interface ExecutedToolLog {
  name: string;
  summary: string;
  is_error: boolean;
  error_code: string | null;
  output_preview: unknown;
}

export function buildToolDigestForSynthesis(logs: readonly ExecutedToolLog[]): string {
  if (logs.length === 0) {
    return "No tools were called yet.";
  }
  return logs
    .map((entry, idx) => {
      const status = entry.is_error
        ? `ERROR(${entry.error_code ?? "ERROR"})`
        : "OK";
      const snippet = JSON.stringify(entry.output_preview ?? {}).slice(0, 360);
      return `${idx + 1}. ${entry.name} [${status}] ${entry.summary} -> ${snippet}`;
    })
    .join("\n");
}

export async function runGenieCleanup(
  closeMcp: (() => Promise<void>) | null,
  onFinally?: () => Promise<void>,
): Promise<void> {
  if (closeMcp) {
    try {
      await closeMcp();
    } catch {
      // Closing an aborted MCP transport must never block ephemeral token deletion.
    }
  }
  if (onFinally) {
    try {
      await onFinally();
    } catch {
      // Token TTL remains the backstop if Postgres is transiently unreachable.
    }
  }
}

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
      const toolLogs: ExecutedToolLog[] = [];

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
              toolLogs.push({
                name: event.name,
                summary: event.summary,
                is_error: event.is_error,
                error_code: event.error_code,
                output_preview: event.output_preview,
              });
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
          stopWhen: stepCountIs(10),
        });

        let emittedText = "";
        for await (const textPart of result.textStream) {
          if (textPart.length > 0) {
            emittedText += textPart;
            emit({ type: "text_delta", text: textPart });
          }
        }

        let [usage, finishReason] = await Promise.all([
          result.totalUsage,
          result.finishReason,
        ]);

        let inputTokens = usage.inputTokens ?? 0;
        let outputTokens = usage.outputTokens ?? 0;
        let totalTokens = usage.totalTokens ?? 0;

        // Guaranteed no-empty-reply synthesis when the tool loop hits the step cap (fixes I20).
        if (emittedText.trim().length === 0) {
          const digest = buildToolDigestForSynthesis(toolLogs);
          const synthesis = streamText({
            model: google(modelId),
            system: `${system}\n\nFINAL REPLY ONLY: Do not call any tools. Summarize clearly for the user using ONLY the verified tool results below. If nothing matched their constraints, explain plainly and suggest a practical next step (such as slightly increasing the price limit or changing cuisine).`,
            messages: [
              ...modelMessages,
              {
                role: "user",
                content: `Summarize these tool results in 2-3 clear sentences for my last request:\n${digest}`,
              },
            ],
          });

          for await (const textPart of synthesis.textStream) {
            if (textPart.length > 0) {
              emittedText += textPart;
              emit({ type: "text_delta", text: textPart });
            }
          }

          [usage, finishReason] = await Promise.all([
            synthesis.totalUsage,
            synthesis.finishReason,
          ]);
          inputTokens += usage.inputTokens ?? 0;
          outputTokens += usage.outputTokens ?? 0;
          totalTokens += usage.totalTokens ?? 0;

          if (emittedText.trim().length === 0) {
            emit({
              type: "text_delta",
              text: "I checked the available safe menus but couldn't find an exact match for all your filters. Try slightly increasing your budget or asking for another cuisine.",
            });
          }
        }

        emit({
          type: "done",
          model: modelId,
          tool_call_count: toolCallCount,
          finish_reason: finishReason,
          usage: {
            input_tokens: inputTokens,
            output_tokens: outputTokens,
            total_tokens: totalTokens,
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
        await runGenieCleanup(closeMcp, params.onFinally);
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
