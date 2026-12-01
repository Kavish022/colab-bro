import { type NextRequest } from "next/server";
import type { ZodType } from "zod";
import { ApiError } from "@/server/middleware/auth";

export async function parseBody<T>(
  request: NextRequest,
  schema: ZodType<T>
): Promise<T> {
  const raw = await request.json().catch(() => {
    throw new ApiError(400, "Invalid JSON request body");
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new ApiError(
      400,
      firstIssue ? `${firstIssue.path.join(".")}: ${firstIssue.message}` : "Validation failed"
    );
  }
  return parsed.data;
}
