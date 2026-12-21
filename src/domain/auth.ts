import { and, eq, gt, isNull } from "drizzle-orm";
import type { AppDb } from "@/src/db";
import { authTokens, users, type TokenKind, type UserRow } from "@/src/db/schema";
import { getCityCenter, normalizeCity } from "@/src/lib/cities";
import {
  createId,
  createOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "@/src/lib/crypto";
import { AppError } from "@/src/lib/errors";
import {
  evalTokenSchema,
  loginSchema,
  signupSchema,
  updateProfileSchema,
  type Diet,
} from "@/src/lib/validation";

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const EVAL_BEARER_TTL_MS = 24 * 60 * 60 * 1000;

export interface PublicUserProfile {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  default_budget: number;
  is_eval_user: boolean;
}

export function toPublicProfile(row: UserRow): PublicUserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    diet: row.diet,
    allergens: row.allergens,
    default_budget: row.defaultBudget,
    is_eval_user: row.isEvalUser,
  };
}

export interface IssuedAuth {
  user: PublicUserProfile;
  token: string;
  expiresAt: Date;
}

export async function signupUser(db: AppDb, rawInput: unknown): Promise<IssuedAuth> {
  const input = signupSchema.parse(rawInput);
  const center = getCityCenter(input.city);
  const passwordHash = await hashPassword(input.password);
  const rawToken = createOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const created = await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    if (existing.length > 0) {
      throw new AppError(
        "EMAIL_ALREADY_EXISTS",
        "An account with this email already exists. Log in instead or use a different email.",
        409,
      );
    }

    const [insertedUser] = await tx
      .insert(users)
      .values({
        id: createId(),
        email: input.email,
        passwordHash,
        name: input.name,
        city: input.city,
        address: input.address ?? center.defaultAddress,
        lat: center.lat,
        lng: center.lng,
        diet: input.diet,
        allergens: input.allergens,
        defaultBudget: input.default_budget,
        isEvalUser: false,
      })
      .returning();

    if (!insertedUser) {
      throw new AppError(
        "USER_CREATE_FAILED",
        "Could not create user account. Please retry.",
        500,
      );
    }

    await tx.insert(authTokens).values({
      id: createId(),
      userId: insertedUser.id,
      tokenHash,
      kind: "session",
      expiresAt,
    });

    return insertedUser;
  });

  return {
    user: toPublicProfile(created),
    token: rawToken,
    expiresAt,
  };
}

export async function loginUser(db: AppDb, rawInput: unknown): Promise<IssuedAuth> {
  const input = loginSchema.parse(rawInput);

  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);

  if (!userRow || userRow.isEvalUser) {
    throw new AppError(
      "INVALID_CREDENTIALS",
      "Email or password is incorrect. Check your credentials and try again.",
      401,
    );
  }

  const valid = await verifyPassword(input.password, userRow.passwordHash);
  if (!valid) {
    throw new AppError(
      "INVALID_CREDENTIALS",
      "Email or password is incorrect. Check your credentials and try again.",
      401,
    );
  }

  const rawToken = createOpaqueToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(authTokens).values({
    id: createId(),
    userId: userRow.id,
    tokenHash: hashToken(rawToken),
    kind: "session",
    expiresAt,
  });

  return {
    user: toPublicProfile(userRow),
    token: rawToken,
    expiresAt,
  };
}

export async function createEvalUserToken(
  db: AppDb,
  rawInput: unknown,
): Promise<{ token: string; user: PublicUserProfile; expiresAt: Date }> {
  const input = evalTokenSchema.parse(rawInput);
  const center = getCityCenter(input.city);
  const userId = createId();
  const rawToken = createOpaqueToken();
  const expiresAt = new Date(Date.now() + EVAL_BEARER_TTL_MS);
  // Random unusable hash so eval users cannot sign in via password login.
  const unusablePasswordHash = `eval$${createOpaqueToken()}`;

  const created = await db.transaction(async (tx) => {
    const [insertedUser] = await tx
      .insert(users)
      .values({
        id: userId,
        email: `eval-${userId}@twiggy.local`,
        passwordHash: unusablePasswordHash,
        name: `Eval User (${input.city})`,
        city: input.city,
        address: center.defaultAddress,
        lat: center.lat,
        lng: center.lng,
        diet: input.diet,
        allergens: input.allergens,
        defaultBudget: input.budget,
        isEvalUser: true,
      })
      .returning();

    if (!insertedUser) {
      throw new AppError(
        "EVAL_USER_CREATE_FAILED",
        "Could not create eval user. Please retry.",
        500,
      );
    }

    await tx.insert(authTokens).values({
      id: createId(),
      userId: insertedUser.id,
      tokenHash: hashToken(rawToken),
      kind: "bearer",
      expiresAt,
    });

    return insertedUser;
  });

  return {
    token: rawToken,
    user: toPublicProfile(created),
    expiresAt,
  };
}

export async function issueBearerTokenForUser(
  db: AppDb,
  userId: string,
  ttlMs = EVAL_BEARER_TTL_MS,
): Promise<{ token: string; expiresAt: Date }> {
  const rawToken = createOpaqueToken();
  const expiresAt = new Date(Date.now() + ttlMs);

  await db.insert(authTokens).values({
    id: createId(),
    userId,
    tokenHash: hashToken(rawToken),
    kind: "bearer",
    expiresAt,
  });

  return { token: rawToken, expiresAt };
}

export async function resolveUserByToken(
  db: AppDb,
  rawToken: string,
  allowedKinds?: readonly TokenKind[],
): Promise<UserRow | null> {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    return null;
  }

  const now = new Date();
  const [row] = await db
    .select({
      user: users,
      kind: authTokens.kind,
    })
    .from(authTokens)
    .innerJoin(users, eq(authTokens.userId, users.id))
    .where(
      and(
        eq(authTokens.tokenHash, hashToken(trimmed)),
        isNull(authTokens.revokedAt),
        gt(authTokens.expiresAt, now),
      ),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  if (allowedKinds && !allowedKinds.includes(row.kind)) {
    return null;
  }

  return row.user;
}

export async function revokeToken(db: AppDb, rawToken: string): Promise<void> {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    return;
  }

  await db
    .update(authTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(authTokens.tokenHash, hashToken(trimmed)), isNull(authTokens.revokedAt)));
}

export async function updateUserProfile(
  db: AppDb,
  userId: string,
  rawInput: unknown,
): Promise<PublicUserProfile> {
  const input = updateProfileSchema.parse(rawInput);

  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!existing) {
    throw new AppError(
      "USER_NOT_FOUND",
      "Your user account could not be found. Please log in again.",
      404,
    );
  }

  const nextCity = input.city ?? normalizeCity(existing.city) ?? "Bengaluru";
  const cityChanged = input.city !== undefined && input.city !== existing.city;
  const center = getCityCenter(nextCity);

  const [updated] = await db
    .update(users)
    .set({
      name: input.name ?? existing.name,
      city: nextCity,
      address:
        input.address ?? (cityChanged ? center.defaultAddress : existing.address),
      lat: cityChanged ? center.lat : existing.lat,
      lng: cityChanged ? center.lng : existing.lng,
      diet: input.diet ?? existing.diet,
      allergens: input.allergens ?? existing.allergens,
      defaultBudget: input.default_budget ?? existing.defaultBudget,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId))
    .returning();

  if (!updated) {
    throw new AppError(
      "PROFILE_UPDATE_FAILED",
      "Failed to save profile changes. Please try again.",
      500,
    );
  }

  return toPublicProfile(updated);
}
