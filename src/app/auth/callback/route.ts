import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { loginPath } from "@/lib/auth/navigation";
import { authRequestOrigin, isRecoveryReturn, recoveryReturnPath } from "@/lib/auth/recovery";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const publicOrigin = authRequestOrigin(request);

  const next = recoveryReturnPath(searchParams);
  const type = searchParams.get("type");
  let recovery = isRecoveryReturn(searchParams);

  const failure = (message: string) => {
    const url = new URL(recovery ? "/reset-password" : loginPath(next), publicOrigin);
    if (recovery) url.searchParams.set("redirect", next);
    url.searchParams.set("error", message);
    return NextResponse.redirect(url);
  };

  if (searchParams.has("error") || searchParams.has("error_code")) {
    return failure("This sign-in link is invalid or has expired. Request a new email and try again.");
  }

  try {
    const code = searchParams.get("code");
    const tokenHash = searchParams.get("token_hash");
    if (!code && !tokenHash) return failure("This link is incomplete. Request a new email and try again.");

    const supabase = await createClient();
    let error;
    if (code) {
      const flowId = searchParams.get("sb_flow_id");
      const result = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
      error = result.error;
      // The SDK returns redirectType at runtime for PKCE recovery exchanges.
      recovery ||= "redirectType" in result.data && result.data.redirectType === "recovery";
    } else {
      const emailTypes = ["email", "signup", "magiclink", "recovery", "invite", "email_change"];
      if (!type || !emailTypes.includes(type)) return failure("This email link is invalid. Request a new one.");
      ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: type as EmailOtpType }));
    }

    if (error) {
      return failure("This link could not be verified. It may have expired or already been used. Request a new email, or open the link in the browser where you requested it.");
    }

    const target = new URL(recovery ? "/reset-password" : next, publicOrigin);
    if (recovery) target.searchParams.set("redirect", next);
    return NextResponse.redirect(target);
  } catch {
    return failure("We could not verify this link. Please try again or request a new email.");
  }
}
