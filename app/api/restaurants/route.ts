import { NextResponse } from "next/server";
import { getDb } from "@/src/db";
import { searchRestaurants } from "@/src/domain/catalog";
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

function parseOptionalBoolean(params: URLSearchParams, key: string): boolean | undefined {
  const raw = params.get(key);
  if (raw === null || raw.trim() === "") {
    return undefined;
  }
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  throw new AppError(
    "VALIDATION_ERROR",
    `Query parameter "${key}" must be "true" or "false".`,
    400,
  );
}

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await authenticateRequest(request);
    const params = new URL(request.url).searchParams;

    const input: Record<string, unknown> = {};
    const query = params.get("query")?.trim();
    const city = params.get("city")?.trim();
    const cuisine = params.get("cuisine")?.trim();
    if (query) input.query = query;
    if (city) input.city = city;
    if (cuisine) input.cuisine = cuisine;

    const minRating = parseOptionalNumber(params, "min_rating");
    const priceBand = parseOptionalNumber(params, "price_band");
    const maxPrice = parseOptionalNumber(params, "max_price");
    const minSpice = parseOptionalNumber(params, "min_spice");
    const maxSpice = parseOptionalNumber(params, "max_spice");
    const maxEta = parseOptionalNumber(params, "max_eta_minutes");
    const limit = parseOptionalNumber(params, "limit");
    const openOnly = parseOptionalBoolean(params, "open_only");

    if (minRating !== undefined) input.min_rating = minRating;
    if (priceBand !== undefined) input.price_band = priceBand;
    if (maxPrice !== undefined) input.max_price = maxPrice;
    if (minSpice !== undefined) input.min_spice = minSpice;
    if (maxSpice !== undefined) input.max_spice = maxSpice;
    if (maxEta !== undefined) input.max_eta_minutes = maxEta;
    if (limit !== undefined) input.limit = limit;
    if (openOnly !== undefined) input.open_only = openOnly;

    const result = await searchRestaurants(getDb(), user, input);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
