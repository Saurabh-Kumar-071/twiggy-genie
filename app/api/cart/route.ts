import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { clearCart, viewCart } from "@/src/domain/commerce";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const cart = await viewCart(getDb(), user);
    return NextResponse.json(cart, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const cart = await clearCart(getDb(), user);
    return NextResponse.json(cart, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
