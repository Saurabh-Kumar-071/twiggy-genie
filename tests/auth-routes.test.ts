import { beforeEach, describe, expect, it, vi } from "vitest";

const { cookieGetMock, ioMock, resolveUserByTokenMock } = vi.hoisted(() => ({
  cookieGetMock: vi.fn<() => { value: string } | undefined>(() => undefined),
  ioMock: vi.fn(async () => undefined),
  resolveUserByTokenMock: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: cookieGetMock,
  }),
}));

vi.mock("next/cache", () => ({
  io: ioMock,
}));

vi.mock("@/src/db", () => ({
  getDb: () => ({}),
}));

vi.mock("@/src/domain/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/src/domain/auth")>();
  return {
    ...actual,
    resolveUserByToken: resolveUserByTokenMock,
  };
});

import { POST as evalTokenPost } from "@/app/api/eval/token/route";
import { GET as profileGet } from "@/app/api/profile/route";
import { toPublicProfile } from "@/src/domain/auth";
import { extractBearerToken, getCurrentSessionUser } from "@/src/lib/auth";
import { AppError, toErrorPayload } from "@/src/lib/errors";

describe("auth helpers and API error contract", () => {
  beforeEach(() => {
    cookieGetMock.mockReset();
    cookieGetMock.mockReturnValue(undefined);
    ioMock.mockReset();
    ioMock.mockResolvedValue(undefined);
    resolveUserByTokenMock.mockReset();
  });
  it("extracts bearer token safely and rejects non-bearer headers", () => {
    const okReq = new Request("http://localhost/api/profile", {
      headers: { Authorization: "Bearer abc123token" },
    });
    expect(extractBearerToken(okReq)).toBe("abc123token");

    const basicReq = new Request("http://localhost/api/profile", {
      headers: { Authorization: "Basic dXNlcjpwYXNz" },
    });
    expect(extractBearerToken(basicReq)).toBeNull();

    const missingReq = new Request("http://localhost/api/profile");
    expect(extractBearerToken(missingReq)).toBeNull();
  });

  it("never exposes passwordHash in public profile projection", () => {
    const projected = toPublicProfile({
      id: "u1",
      email: "u1@example.com",
      passwordHash: "scrypt$secret$hash",
      name: "Test User",
      city: "Bengaluru",
      address: "MG Road",
      lat: 12.9716,
      lng: 77.5946,
      diet: "veg",
      allergens: ["peanut"],
      defaultBudget: 500,
      isEvalUser: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    expect(projected).not.toHaveProperty("passwordHash");
    expect(projected.default_budget).toBe(500);
    expect(projected.is_eval_user).toBe(false);
  });

  it("returns structured {code, message} without stack traces", () => {
    const appErr = toErrorPayload(new AppError("DIET_VIOLATION", "Blocked by veg rule.", 400));
    expect(appErr).toEqual({
      status: 400,
      body: { code: "DIET_VIOLATION", message: "Blocked by veg rule." },
    });

    const unknownErr = toErrorPayload(new Error("sensitive DB detail"));
    expect(unknownErr.status).toBe(500);
    expect(unknownErr.body.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(unknownErr.body)).not.toContain("sensitive DB detail");
    expect(unknownErr.body).not.toHaveProperty("stack");
  });

  it("returns 400 INVALID_JSON on malformed eval token payload", async () => {
    const req = new Request("http://localhost/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad-json",
    });

    const res = await evalTokenPost(req);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body).toHaveProperty("code");
    expect(body).toHaveProperty("message");
  });

  it("returns 401 UNAUTHORIZED when profile is called without auth", async () => {
    const req = new Request("http://localhost/api/profile", { method: "GET" });
    const res = await profileGet(req);
    const body = await res.json();
    expect(res.status).toBe(401);
    expect(body.code).toBe("UNAUTHORIZED");
  });

  it("skips io() and token lookup when no session cookie is present", async () => {
    const user = await getCurrentSessionUser();
    expect(user).toBeNull();
    expect(ioMock).not.toHaveBeenCalled();
    expect(resolveUserByTokenMock).not.toHaveBeenCalled();
  });

  it("awaits io() before resolveUserByToken when a session cookie is present", async () => {
    const order: string[] = [];
    const fakeUser = { id: "u1", email: "u1@example.com" };

    cookieGetMock.mockReturnValue({ value: "session-token-123" });
    ioMock.mockImplementation(async () => {
      order.push("io");
    });
    resolveUserByTokenMock.mockImplementation(async () => {
      order.push("resolveUserByToken");
      return fakeUser;
    });

    const user = await getCurrentSessionUser();
    expect(user).toEqual(fakeUser);
    expect(order).toEqual(["io", "resolveUserByToken"]);
    expect(resolveUserByTokenMock).toHaveBeenCalledWith({}, "session-token-123", ["session"]);
  });

  it("does not swallow prerender suspension errors thrown by io()", async () => {
    cookieGetMock.mockReturnValue({ value: "session-token-123" });
    ioMock.mockRejectedValue(new Error("prerender-suspend"));

    await expect(getCurrentSessionUser()).rejects.toThrow("prerender-suspend");
    expect(resolveUserByTokenMock).not.toHaveBeenCalled();
  });
});
