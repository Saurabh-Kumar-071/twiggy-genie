import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { signupUser } from "@/src/domain/auth";
import { attachSessionCookie } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await request.json();
    const { user, token, expiresAt } = await signupUser(getDb(), body);
    const response = NextResponse.json({ user }, { status: 201 });
    attachSessionCookie(response, token, expiresAt);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
