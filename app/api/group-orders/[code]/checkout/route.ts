import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { checkoutGroupOrder } from "@/src/domain/group-orders";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const { code } = await params;
    const body = await request.json();
    const result = await checkoutGroupOrder(getDb(), code, user, body);
    return NextResponse.json(result, {
      status: result.action === "place" ? 201 : 200,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
