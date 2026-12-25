import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { getGroupOrder } from "@/src/domain/group-orders";
import { getCurrentSessionUser } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  try {
    const { code } = await params;
    const viewer = await getCurrentSessionUser();
    const group = await getGroupOrder(getDb(), code, viewer);
    return NextResponse.json(group, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
