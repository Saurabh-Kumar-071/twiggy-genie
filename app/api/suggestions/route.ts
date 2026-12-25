import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { getContextualSuggestions } from "@/src/domain/suggestions";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const result = await getContextualSuggestions(getDb(), user);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
