import type { SupabaseClient } from "@supabase/supabase-js";
import { getReturnPath } from "./navigation";

const RECOVERY_ERROR = "This reset link is invalid or has expired. Request a new link to continue.";
const AUTH_PARAMETERS = ["code", "token_hash", "type", "flow", "sb_flow_id", "next", "error", "error_code"];

export function authRequestOrigin(request: { url: string; headers: Pick<Headers, "get"> }): string {
  const host = request.headers.get("x-forwarded-host")?.split(",")[0].trim();
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? "https";
  return host ? `${protocol}://${host}` : new URL(request.url).origin;
}

export function isRecoveryReturn(params: URLSearchParams): boolean {
  const next = params.get("next");
  return params.get("flow") === "recovery" || params.get("type") === "recovery" ||
    next === "/reset-password" || next?.startsWith("/reset-password?") === true;
}

export function recoveryReturnPath(params: URLSearchParams): string {
  const next = params.get("next");
  if (next === "/reset-password" || next?.startsWith("/reset-password?")) {
    return getReturnPath(new URL(next, "https://colab-bro.invalid").searchParams.get("redirect"));
  }
  return getReturnPath(next ?? params.get("redirect"));
}

/** Supabase Site URL fallbacks must exchange the code before ordinary navigation. */
export function forwardedAuthCallback(url: URL): string | null {
  if (!["/", "/login", "/reset-password"].includes(url.pathname)) return null;
  const params = url.searchParams;
  const recovery = url.pathname === "/reset-password" || isRecoveryReturn(params);
  const errorFallback = url.pathname !== "/reset-password" && recovery && (params.has("error") || params.has("error_code"));
  if (!params.has("code") && !params.has("token_hash") && !errorFallback) return null;
  const forwarded = new URLSearchParams();
  for (const key of AUTH_PARAMETERS) {
    const value = params.get(key);
    if (value !== null) forwarded.set(key, value);
  }
  forwarded.set("next", recoveryReturnPath(params));
  if (recovery) forwarded.set("flow", "recovery");
  return `/auth/callback?${forwarded}`;
}

/** Fragments never reach the server, so legacy recovery links need a browser handoff. */
export function recoveryLandingPath(url: URL): string | null {
  if (url.pathname === "/reset-password") return null;
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (fragment.get("type") !== "recovery" && !isRecoveryReturn(url.searchParams)) return null;
  const target = new URL("/reset-password", url.origin);
  target.searchParams.set("redirect", recoveryReturnPath(url.searchParams));
  target.hash = url.hash;
  return `${target.pathname}${target.search}${target.hash}`;
}

type RecoveryAuth = Pick<SupabaseClient["auth"], "setSession" | "exchangeCodeForSession" | "verifyOtp" | "getUser">;

/** Verify the supplied link itself; an existing login must not hide an invalid token. */
export async function verifyRecoverySession(auth: RecoveryAuth, url: URL): Promise<string | null> {
  const query = url.searchParams;
  const fragment = new URLSearchParams(url.hash.slice(1));
  if ([query, fragment].some((params) => params.has("error") || params.has("error_code") || params.has("error_description"))) return RECOVERY_ERROR;

  const accessToken = fragment.get("access_token");
  const refreshToken = fragment.get("refresh_token");
  if (accessToken || refreshToken) {
    if (!accessToken || !refreshToken || fragment.get("type") !== "recovery") return RECOVERY_ERROR;
    const { error } = await auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (error) return RECOVERY_ERROR;
  } else if (query.has("code")) {
    const flowId = query.get("sb_flow_id");
    const { error } = await auth.exchangeCodeForSession(query.get("code")!, flowId ? { flowId } : undefined);
    if (error) return RECOVERY_ERROR;
  } else if (query.has("token_hash")) {
    if (query.get("type") !== "recovery") return RECOVERY_ERROR;
    const { error } = await auth.verifyOtp({ token_hash: query.get("token_hash")!, type: "recovery" });
    if (error) return RECOVERY_ERROR;
  }

  const { data, error } = await auth.getUser();
  return error || !data.user ? RECOVERY_ERROR : null;
}

export function cleanRecoveryUrl(url: URL): string {
  const clean = new URL(url);
  for (const key of ["code", "token_hash", "sb_flow_id", "access_token", "refresh_token"]) clean.searchParams.delete(key);
  const fragment = new URLSearchParams(clean.hash.slice(1));
  if (fragment.has("access_token") || fragment.has("refresh_token") || fragment.get("type") === "recovery") clean.hash = "";
  return `${clean.pathname}${clean.search}${clean.hash}`;
}
