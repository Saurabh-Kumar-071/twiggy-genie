import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { authenticateBearerOnly } from "@/src/lib/auth";
import { errorResponse, toErrorPayload } from "@/src/lib/errors";
import { createTwiggyMcpServer } from "@/src/mcp/server";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function unauthorizedHeaders(): Record<string, string> {
  return {
    ...CORS_HEADERS,
    "WWW-Authenticate": 'Bearer realm="twiggy-genie-mcp"',
  };
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request): Promise<Response> {
  let user;
  try {
    user = await authenticateBearerOnly(request);
  } catch (error) {
    const { status } = toErrorPayload(error);
    return errorResponse(
      error,
      status === 401 ? unauthorizedHeaders() : CORS_HEADERS,
    );
  }

  const server = createTwiggyMcpServer({
    db: getDb(),
    user,
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // Stateless mode: serverless-safe across Vercel cold starts
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    return withCors(response);
  } catch (error) {
    return errorResponse(error, CORS_HEADERS);
  } finally {
    await Promise.allSettled([transport.close(), server.close()]);
  }
}

export async function GET(request: Request): Promise<Response> {
  try {
    await authenticateBearerOnly(request);
  } catch (error) {
    const { status } = toErrorPayload(error);
    return errorResponse(
      error,
      status === 401 ? unauthorizedHeaders() : CORS_HEADERS,
    );
  }

  return NextResponse.json(
    {
      code: "METHOD_NOT_ALLOWED",
      message:
        "This MCP endpoint runs in stateless Streamable HTTP mode. Send MCP JSON-RPC requests with HTTP POST to /mcp.",
    },
    { status: 405, headers: { ...CORS_HEADERS, Allow: "POST, OPTIONS" } },
  );
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    await authenticateBearerOnly(request);
  } catch (error) {
    const { status } = toErrorPayload(error);
    return errorResponse(
      error,
      status === 401 ? unauthorizedHeaders() : CORS_HEADERS,
    );
  }

  return NextResponse.json(
    {
      code: "METHOD_NOT_ALLOWED",
      message:
        "Stateless MCP mode does not maintain server-side sessions to delete.",
    },
    { status: 405, headers: { ...CORS_HEADERS, Allow: "POST, OPTIONS" } },
  );
}
