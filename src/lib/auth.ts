import "server-only";
import { io } from "next/cache";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import type { UserRow } from "@/src/db/schema";
import { resolveUserByToken } from "@/src/domain/auth";
import { isProduction } from "@/src/lib/env";
import { AppError } from "@/src/lib/errors";

export const SESSION_COOKIE_NAME = "twiggy_session";

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return null;
  }
  return match[1].trim() || null;
}

export async function getSessionTokenFromCookies(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value?.trim() || null;
}

export async function getCurrentSessionUser(): Promise<UserRow | null> {
  const token = await getSessionTokenFromCookies();
  if (!token) {
    return null;
  }
  // Stop runtime prerendering before resolveUserByToken reads `new Date()`.
  await io();
  try {
    return await resolveUserByToken(getDb(), token, ["session"]);
  } catch {
    return null;
  }
}

export async function authenticateRequest(request: Request): Promise<UserRow> {
  const bearer = extractBearerToken(request);
  if (bearer) {
    const user = await resolveUserByToken(getDb(), bearer, ["bearer", "session"]);
    if (!user) {
      throw new AppError(
        "UNAUTHORIZED",
        "Invalid or expired bearer token. Request a new token via POST /api/eval/token or log in.",
        401,
      );
    }
    return user;
  }

  const cookieToken = await getSessionTokenFromCookies();
  if (cookieToken) {
    const user = await resolveUserByToken(getDb(), cookieToken, ["session"]);
    if (user) {
      return user;
    }
  }

  throw new AppError(
    "UNAUTHORIZED",
    "Authentication required. Log in or pass Authorization: Bearer <token>.",
    401,
  );
}

export async function authenticateBearerOnly(request: Request): Promise<UserRow> {
  const bearer = extractBearerToken(request);
  if (!bearer) {
    throw new AppError(
      "UNAUTHORIZED",
      "Missing Authorization: Bearer <token> header. Request a test token via POST /api/eval/token.",
      401,
    );
  }

  const user = await resolveUserByToken(getDb(), bearer, ["bearer", "session"]);
  if (!user) {
    throw new AppError(
      "UNAUTHORIZED",
      "Invalid or expired bearer token. Request a new token via POST /api/eval/token.",
      401,
    );
  }
  return user;
}

export function attachSessionCookie(
  response: NextResponse,
  token: string,
  expiresAt: Date,
): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
