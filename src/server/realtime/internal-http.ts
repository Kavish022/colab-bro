import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  executeLocalRealtimeEmit,
  type RealtimeRelayCommand,
} from "@/server/realtime/emitter";

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Handles standalone health checks and cross-service real-time emits from Vercel API routes.
 * Returns true if the request was handled synchronously or asynchronously; false lets Next.js handle it.
 */
export function handleInternalHttpRequest(
  req: IncomingMessage,
  res: ServerResponse
): boolean {
  const pathname = (req.url ?? "/").split("?")[0];

  if (pathname === "/health" && req.method === "GET") {
    sendJson(res, 200, { ok: true, service: "colab-bro-realtime" });
    return true;
  }

  if (pathname === "/internal/emit" && req.method === "POST") {
    const expectedSecret = process.env.SOCKET_INTERNAL_SECRET ?? "";
    const providedSecret = String(req.headers["x-internal-secret"] ?? "");

    if (!expectedSecret || !secretsMatch(providedSecret, expectedSecret)) {
      sendJson(res, 401, { error: "Invalid internal socket secret" });
      return true;
    }

    let raw = "";
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1_000_000) {
        req.destroy();
        return;
      }
      raw += chunk.toString("utf8");
    });

    req.on("end", () => {
      void (async () => {
        try {
          const parsed = JSON.parse(raw) as RealtimeRelayCommand;
          if (!parsed || typeof parsed !== "object" || !("kind" in parsed)) {
            sendJson(res, 400, { error: "Invalid relay command" });
            return;
          }
          await executeLocalRealtimeEmit(parsed);
          sendJson(res, 200, { ok: true });
        } catch (err) {
          sendJson(res, 400, { error: (err as Error).message });
        }
      })();
    });
    return true;
  }

  return false;
}
