import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { createGroupOrder } from "@/src/domain/group-orders";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const body = await request.json();
    const group = await createGroupOrder(getDb(), user, body);
    return NextResponse.json(group, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
