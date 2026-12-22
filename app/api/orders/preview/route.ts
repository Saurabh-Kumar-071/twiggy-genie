import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { previewOrder } from "@/src/domain/commerce";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const preview = await previewOrder(getDb(), user);
    return NextResponse.json(preview, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
