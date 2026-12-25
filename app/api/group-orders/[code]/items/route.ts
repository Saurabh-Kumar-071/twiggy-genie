import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { addItemToGroupOrder } from "@/src/domain/group-orders";
import { getCurrentSessionUser } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  try {
    const { code } = await params;
    const viewer = await getCurrentSessionUser();
    const body = await request.json();
    const updated = await addItemToGroupOrder(getDb(), code, body, viewer);
    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
