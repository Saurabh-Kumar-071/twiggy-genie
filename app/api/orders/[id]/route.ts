import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { trackOrder } from "@/src/domain/commerce";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const { id } = await params;
    const order = await trackOrder(getDb(), user, { order_id: id });
    return NextResponse.json(order, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
