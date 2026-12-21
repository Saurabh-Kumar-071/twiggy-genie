import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { revokeToken } from "@/src/domain/auth";
import {
  clearSessionCookie,
  extractBearerToken,
  getSessionTokenFromCookies,
} from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const token = extractBearerToken(request) ?? (await getSessionTokenFromCookies());
    if (token) {
      await revokeToken(getDb(), token);
    }
    const response = NextResponse.json({ ok: true }, { status: 200 });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
