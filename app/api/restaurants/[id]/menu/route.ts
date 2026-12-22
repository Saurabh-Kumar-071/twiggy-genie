import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { getMenu } from "@/src/domain/catalog";
import { authenticateRequest } from "@/src/lib/auth";
import { AppError, errorResponse } from "@/src/lib/errors";

function parseOptionalNumber(params: URLSearchParams, key: string): number | undefined {
  const raw = params.get(key);
  if (raw === null || raw.trim() === "") {
    return undefined;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Query parameter "${key}" must be a valid number.`,
      400,
    );
  }
  return num;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const { id } = await params;
    const sp = new URL(request.url).searchParams;

    const input: Record<string, unknown> = { restaurant_id: id };
    const query = sp.get("query")?.trim();
    if (query) input.query = query;

    const maxPrice = parseOptionalNumber(sp, "max_price");
    const minSpice = parseOptionalNumber(sp, "min_spice");
    const maxSpice = parseOptionalNumber(sp, "max_spice");
    if (maxPrice !== undefined) input.max_price = maxPrice;
    if (minSpice !== undefined) input.min_spice = minSpice;
    if (maxSpice !== undefined) input.max_spice = maxSpice;

    const onlyAllowed = sp.get("only_allowed");
    if (onlyAllowed === "true" || onlyAllowed === "1") {
      input.only_allowed = true;
    } else if (onlyAllowed === "false" || onlyAllowed === "0") {
      input.only_allowed = false;
    }

    const result = await getMenu(getDb(), user, input);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
