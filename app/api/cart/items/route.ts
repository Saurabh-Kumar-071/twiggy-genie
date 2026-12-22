import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { addToCart } from "@/src/domain/commerce";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const body = await request.json();
    const cart = await addToCart(getDb(), user, body);
    return NextResponse.json(cart, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
