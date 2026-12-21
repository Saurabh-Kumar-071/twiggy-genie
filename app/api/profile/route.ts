import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { toPublicProfile, updateUserProfile } from "@/src/domain/auth";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    return NextResponse.json({ user: toPublicProfile(user) }, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const body = await request.json();
    const updated = await updateUserProfile(getDb(), user.id, body);
    return NextResponse.json({ user: updated }, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
