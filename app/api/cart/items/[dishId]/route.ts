import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { addToCart } from "@/src/domain/commerce";
import { updateCartItemInputSchema } from "@/src/domain/schemas";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ dishId: string }> },
): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const { dishId } = await params;
    const body = updateCartItemInputSchema.parse(await request.json());
    const cart = await addToCart(getDb(), user, {
      dish_id: dishId,
      quantity: body.quantity,
      mode: "set",
    });
    return NextResponse.json(cart, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ dishId: string }> },
): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const { dishId } = await params;
    const cart = await addToCart(getDb(), user, {
      dish_id: dishId,
      quantity: 0,
      mode: "set",
    });
    return NextResponse.json(cart, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
