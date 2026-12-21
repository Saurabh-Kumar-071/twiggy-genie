import { NextResponse } from "next/server";
import { ZodError } from "zod";

export interface ErrorPayload {
  code: string;
  message: string;
}

export class AppError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
  }
}

export function formatZodError(error: ZodError): string {
  const first = error.issues[0];
  if (!first) {
    return "Invalid request data. Please check your input and try again.";
  }
  const path = first.path.length > 0 ? `${first.path.join(".")}: ` : "";
  return `${path}${first.message}`;
}

export function toErrorPayload(error: unknown): {
  status: number;
  body: ErrorPayload;
} {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: { code: error.code, message: error.message },
    };
  }

  if (error instanceof ZodError) {
    return {
      status: 400,
      body: {
        code: "VALIDATION_ERROR",
        message: `${formatZodError(error)} Please fix the input and retry.`,
      },
    };
  }

  if (error instanceof SyntaxError) {
    return {
      status: 400,
      body: {
        code: "INVALID_JSON",
        message: "Request body must be valid JSON. Please check formatting and retry.",
      },
    };
  }

  return {
    status: 500,
    body: {
      code: "INTERNAL_ERROR",
      message: "Something went wrong on the server. Please try again in a moment.",
    },
  };
}

export function errorResponse(error: unknown, headers?: HeadersInit): NextResponse<ErrorPayload> {
  const { status, body } = toErrorPayload(error);
  return NextResponse.json(body, { status, headers });
}
