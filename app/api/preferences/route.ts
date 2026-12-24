import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { getUserPreferences } from "@/src/domain/preferences";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const preferences = await getUserPreferences(getDb(), user);
    return NextResponse.json(preferences, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
