import { AppError } from "@/src/lib/errors";

export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new AppError(
      "DATABASE_NOT_CONFIGURED",
      "DATABASE_URL is missing. Copy .env.example to .env.local and add your Neon Postgres URL.",
      503,
    );
  }
  return url;
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}
