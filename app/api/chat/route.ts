import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { authTokens } from "@/src/db/schema";
import {
  assertGeminiConfigured,
  chatRequestSchema,
  createGenieNdjsonStream,
} from "@/src/agent/genie";
import { issueBearerTokenForUser } from "@/src/domain/auth";
import { authenticateRequest, extractBearerToken } from "@/src/lib/auth";
import { hashToken } from "@/src/lib/crypto";
import { errorResponse } from "@/src/lib/errors";

const EPHEMERAL_MCP_TOKEN_TTL_MS = 5 * 60 * 1000;

function resolveMcpUrl(request: Request): string {
  try {
    const reqOrigin = new URL(request.url).origin;
    if (reqOrigin && reqOrigin !== "null") {
      return `${reqOrigin}/mcp`;
    }
  } catch {
    // Fall back to configured app URL.
  }
  const fallback = (process.env.NEXT_PUBLIC_APP_URL ?? "http://127.0.0.1:3000").replace(
    /\/$/,
    "",
  );
  return `${fallback}/mcp`;
}

export async function POST(request: Request): Promise<Response> {
  try {
    const user = await authenticateRequest(request);
    assertGeminiConfigured();
    const body = chatRequestSchema.parse(await request.json());
    const db = getDb();

    const incomingBearer = extractBearerToken(request);
    let bearerToken = incomingBearer;
    let ephemeralTokenHash: string | null = null;

    if (!bearerToken) {
      const issued = await issueBearerTokenForUser(
        db,
        user.id,
        EPHEMERAL_MCP_TOKEN_TTL_MS,
      );
      bearerToken = issued.token;
      ephemeralTokenHash = hashToken(issued.token);
    }

    const stream = createGenieNdjsonStream({
      db,
      user,
      messages: body.messages,
      mcpUrl: resolveMcpUrl(request),
      bearerToken,
      onFinally: ephemeralTokenHash
        ? async () => {
            await db
              .delete(authTokens)
              .where(eq(authTokens.tokenHash, ephemeralTokenHash!));
          }
        : undefined,
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
