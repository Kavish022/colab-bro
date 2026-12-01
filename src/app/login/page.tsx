"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Eye,
  EyeOff,
  Loader2,
  Mail,
  Sparkles,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLogoLoader } from "@/context/LogoLoaderContext";
import { Button, Input } from "@/components/ui";

type AuthMode = "signin" | "signup" | "magic" | "forgot";

function LoginForm() {
  const router = useRouter();
  const { renderLogo, showLoader } = useLogoLoader();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect") ?? "/dashboard";
  const nextPath =
    redirectParam.startsWith("/") && !redirectParam.startsWith("//")
      ? redirectParam
      : "/dashboard";

  const [mode, setMode] = useState<AuthMode>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<"google" | "github" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const urlError = searchParams.get("error");
    if (urlError) {
      setError(urlError);
    }
  }, [searchParams]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setMessage(null);
  };

  const handleOAuth = async (provider: "google" | "github") => {
    setOauthLoading(provider);
    setError(null);
    setMessage(null);

    const supabase = createClient();
    const callbackUrl = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
      nextPath
    )}`;

    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: callbackUrl },
    });

    if (oauthError) {
      setError(oauthError.message);
      setOauthLoading(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    const supabase = createClient();
    const callbackUrl = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
      nextPath
    )}`;

    try {
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInError) {
          setError(signInError.message);
        } else {
          showLoader("Entering your workspace...");
          router.push(nextPath);
          router.refresh();
        }
      } else if (mode === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: callbackUrl,
            data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
          },
        });
        if (signUpError) {
          setError(signUpError.message);
        } else if (data.session) {
          router.push(nextPath);
          router.refresh();
        } else {
          setMessage(
            "Account created! Check your inbox to confirm your email, then sign in."
          );
          setMode("signin");
        }
      } else if (mode === "magic") {
        const { error: otpError } = await supabase.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: callbackUrl },
        });
        if (otpError) {
          setError(otpError.message);
        } else {
          setMessage("Magic link sent! Check your email inbox to sign in.");
        }
      } else if (mode === "forgot") {
        const { error: resetError } =
          await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: callbackUrl,
          });
        if (resetError) {
          setError(resetError.message);
        } else {
          setMessage(
            "Password reset link sent! Check your email to set a new password."
          );
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const titles: Record<AuthMode, { heading: string; sub: string }> = {
    signin: {
      heading: "Welcome back",
      sub: "Sign in to your collaborative workspace.",
    },
    signup: {
      heading: "Create your account",
      sub: "Start co-authoring documents in real time.",
    },
    magic: {
      heading: "Sign in with Magic Link",
      sub: "We'll email you a one-click sign-in link—no password needed.",
    },
    forgot: {
      heading: "Reset your password",
      sub: "Enter your email and we'll send you a recovery link.",
    },
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50/40 to-indigo-50/50 dark:from-gray-950 dark:via-gray-900 dark:to-slate-900 p-4">
      <div className="w-full max-w-md bg-white dark:bg-gray-800/95 rounded-2xl shadow-lg border border-gray-200/80 dark:border-gray-700 p-8">
        {/* Brand Header */}
        <div className="flex items-center justify-between mb-6">
          {renderLogo({
            size: 42,
            showWordmark: true,
            subtitle: "Real-Time Workspace",
          })}
          {(mode === "magic" || mode === "forgot") && (
            <button
              type="button"
              onClick={() => switchMode("signin")}
              className="flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
            >
              <ArrowLeft size={14} />
              Back
            </button>
          )}
        </div>

        {/* Mode Tabs for Sign In / Sign Up */}
        {(mode === "signin" || mode === "signup") && (
          <div className="grid grid-cols-2 gap-1 p-1 mb-6 rounded-xl bg-gray-100 dark:bg-gray-900">
            <button
              type="button"
              onClick={() => switchMode("signin")}
              className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                mode === "signin"
                  ? "bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-xs"
                  : "text-gray-500 dark:text-gray-400 hover:text-gray-700"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode("signup")}
              className={`py-2 text-sm font-semibold rounded-lg transition-all ${
                mode === "signup"
                  ? "bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-xs"
                  : "text-gray-500 dark:text-gray-400 hover:text-gray-700"
              }`}
            >
              Sign Up
            </button>
          </div>
        )}

        <div className="mb-5">
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">
            {titles[mode].heading}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {titles[mode].sub}
          </p>
        </div>

        {/* Alerts */}
        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-sm flex items-start gap-2">
            <AlertCircle size={17} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-sm flex items-start gap-2">
            <CheckCircle2 size={17} className="shrink-0 mt-0.5" />
            <span>{message}</span>
          </div>
        )}

        {/* OAuth Providers */}
        {(mode === "signin" || mode === "signup") && (
          <>
            <div className="grid grid-cols-2 gap-3 mb-5">
              <button
                type="button"
                disabled={oauthLoading !== null || loading}
                onClick={() => void handleOAuth("google")}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-700/60 text-sm font-medium text-gray-700 dark:text-gray-200 transition-colors disabled:opacity-50"
              >
                {oauthLoading === "google" ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <GoogleIcon />
                )}
                Google
              </button>

              <button
                type="button"
                disabled={oauthLoading !== null || loading}
                onClick={() => void handleOAuth("github")}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-700/60 text-sm font-medium text-gray-700 dark:text-gray-200 transition-colors disabled:opacity-50"
              >
                {oauthLoading === "github" ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <GitHubIcon />
                )}
                GitHub
              </button>
            </div>

            <div className="relative flex items-center justify-center mb-5">
              <div className="w-full border-t border-gray-200 dark:border-gray-700" />
              <span className="px-3 text-xs uppercase tracking-wider text-gray-400 bg-white dark:bg-gray-800 shrink-0">
                or continue with email
              </span>
              <div className="w-full border-t border-gray-200 dark:border-gray-700" />
            </div>
          </>
        )}

        {/* Email Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <Input
              label="Full Name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Alex Morgan"
            />
          )}

          <Input
            label="Email Address"
            type="email"
            required
            leftIcon={<Mail size={16} />}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />

          {(mode === "signin" || mode === "signup") && (
            <Input
              label="Password"
              type={showPassword ? "text" : "password"}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              rightLabel={
                mode === "signin" ? (
                  <button
                    type="button"
                    onClick={() => switchMode("forgot")}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                ) : undefined
              }
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 cursor-pointer"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              }
            />
          )}

          <Button
            type="submit"
            fullWidth
            loading={loading}
            disabled={oauthLoading !== null}
          >
            {mode === "signin" && "Sign In"}
            {mode === "signup" && "Create Account"}
            {mode === "magic" && "Send Magic Link"}
            {mode === "forgot" && "Send Reset Link"}
          </Button>
        </form>

        {/* Magic Link Switcher */}
        {(mode === "signin" || mode === "signup") && (
          <button
            type="button"
            onClick={() => switchMode("magic")}
            className="mt-3 w-full py-2.5 px-4 rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50 text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center justify-center gap-2 transition-colors"
          >
            <Sparkles size={15} className="text-blue-600 dark:text-blue-400" />
            Sign in with a Magic Link
          </button>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
          <Loader2 className="animate-spin text-blue-600" size={28} />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

function GoogleIcon() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg
      className="w-4 h-4 fill-current"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}
