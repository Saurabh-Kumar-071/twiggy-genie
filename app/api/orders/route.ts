import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { listOrders, placeOrder } from "@/src/domain/commerce";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const items = await listOrders(getDb(), user);
    return NextResponse.json({ orders: items }, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const body = await request.json();
    const order = await placeOrder(getDb(), user, body);
    return NextResponse.json(order, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
