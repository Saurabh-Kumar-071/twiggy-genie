import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { cancelOrder } from "@/src/domain/commerce";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const { id } = await params;
    let reason: string | undefined;
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      const parsed = JSON.parse(rawText) as { reason?: unknown };
      if (typeof parsed.reason === "string") {
        reason = parsed.reason;
      }
    }
    const order = await cancelOrder(getDb(), user, {
      order_id: id,
      ...(reason ? { reason } : {}),
    });
    return NextResponse.json(order, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
