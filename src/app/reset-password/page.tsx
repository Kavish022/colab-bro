"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getReturnPath, loginPath } from "@/lib/auth/navigation";
import { authErrorMessage } from "@/lib/auth/errors";
import { cleanRecoveryUrl, verifyRecoverySession } from "@/lib/auth/recovery";
import { useLogoLoader } from "@/context/LogoLoaderContext";
import { Button, Input } from "@/components/ui";

function ResetPasswordForm() {
  const params = useSearchParams();
  const next = getReturnPath(params.get("redirect"));
  const { renderLogo } = useLogoLoader();
  const [status, setStatus] = useState<"checking" | "ready" | "invalid" | "success">("checking");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientRef = useRef<ReturnType<typeof createClient> | null>(null);
  const verificationRef = useRef<Promise<string | null> | null>(null);

  useEffect(() => {
    let active = true;
    setStatus("checking");
    setError(null);
    const recoveryUrl = new URL(window.location.href);
    const checkSession = async () => {
      try {
        // Manual verification prevents the SDK and effect replay exchanging a one-use code twice.
        clientRef.current ??= createClient({ detectSessionInUrl: false });
        verificationRef.current ??= verifyRecoverySession(clientRef.current.auth, recoveryUrl);
        const sessionError = await verificationRef.current;
        if (!active) return;
        setStatus(sessionError ? "invalid" : "ready");
        setError(sessionError);
      } catch {
        if (active) {
          setStatus("invalid");
          setError("We could not verify your reset link. Please request a new one.");
        }
      } finally {
        if (active) window.history.replaceState(window.history.state, "", cleanRecoveryUrl(recoveryUrl));
      }
    };
    void checkSession();
    return () => { active = false; };
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || status !== "ready") return;
    setError(null);
    if (password.length < 6) {
      setError("Use at least 6 characters for your password.");
      return;
    }
    if (password !== confirmation) {
      setError("Passwords do not match. Re-enter your confirmation.");
      return;
    }
    setSaving(true);
    try {
      const { error: updateError } = await clientRef.current!.auth.updateUser({ password });
      if (updateError) {
        setError(authErrorMessage(updateError));
        if (
          updateError.name === "AuthSessionMissingError" || updateError.status === 401 ||
          ["session_not_found", "refresh_token_not_found", "refresh_token_already_used", "bad_jwt"].includes(updateError.code ?? "")
        ) setStatus("invalid");
      } else {
        setPassword("");
        setConfirmation("");
        setStatus("success");
      }
    } catch {
      setError("Unable to connect. Your password has not been confirmed as updated; please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50/40 to-indigo-50/50 dark:from-gray-950 dark:via-gray-900 dark:to-slate-900 p-4">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6 sm:p-8 space-y-5 shadow-lg">
        {renderLogo({ size: 42, showWordmark: true })}
        <h1 className="text-xl font-bold">{status === "success" ? "Password updated" : "Set a new password"}</h1>
        {status === "checking" && <p role="status" className="flex items-center gap-2"><Loader2 size={16} className="animate-spin" />Checking your reset link...</p>}
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        {status === "ready" && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="New password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              minLength={6}
              required
              disabled={saving}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              hint="Use at least 6 characters."
              rightElement={<button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>}
            />
            <Input
              label="Confirm new password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              minLength={6}
              required
              disabled={saving}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
            <Button type="submit" fullWidth loading={saving}>Update password</Button>
          </form>
        )}
        {status === "invalid" && <Link href={loginPath(next, "forgot")} className="inline-block text-blue-600 dark:text-blue-400 underline">Request a new reset link</Link>}
        {status === "success" && (
          <div role="status" className="space-y-4">
            <p className="text-sm">Your new password is ready to use the next time you sign in.</p>
            <Link href={next} className="inline-block rounded-xl bg-blue-600 px-4 py-2.5 text-white">Continue to workspace</Link>
          </div>
        )}
        <Link href={loginPath(next)} className="block text-sm text-gray-500 hover:underline">Back to sign in</Link>
      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return <Suspense fallback={<p role="status" className="p-6">Loading password recovery...</p>}><ResetPasswordForm /></Suspense>;
}
