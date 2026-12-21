import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { createEvalUserToken } from "@/src/domain/auth";
import { errorResponse } from "@/src/lib/errors";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await request.json();
    const { token } = await createEvalUserToken(getDb(), body);
    return NextResponse.json({ token }, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
