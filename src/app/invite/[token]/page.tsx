"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { loginPath } from "@/lib/auth/navigation";

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const [status, setStatus] = useState<"loading" | "success" | "error">(
    "loading"
  );
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const requestRef = useRef<{ key: string; promise: Promise<Response> } | null>(null);

  useEffect(() => {
    let active = true;
    const key = `${params.token}:${attempt}`;
    // Reuse the request during React's effect replay instead of consuming an invite twice.
    if (requestRef.current?.key !== key) {
      requestRef.current = {
        key,
        promise: fetch(`/api/invitations/${params.token}/accept`, { method: "POST" }),
      };
    }
    const request = requestRef.current.promise;
    const accept = async () => {
      try {
        const res = await request;
        const data = await res.clone().json().catch(() => ({}));
        if (!active) return;
        if (res.status === 401) {
          router.replace(loginPath(`/invite/${params.token}`));
        } else if (res.ok && data.workspace?.id) {
          setStatus("success");
          router.replace(`/workspaces/${data.workspace.id}`);
          router.refresh();
        } else {
          setStatus("error");
          setError(data.error ?? "Unable to accept invitation. Ask the workspace owner for a new link.");
        }
      } catch {
        if (active) {
          setStatus("error");
          setError("Unable to connect. Please try accepting your invitation again.");
        }
      }
    };
    void accept();
    return () => { active = false; };
  }, [params.token, router, attempt]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 p-4">
      <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-8 text-center space-y-4">
        {status === "loading" && (
          <>
            <Loader2 className="animate-spin mx-auto text-blue-600" size={32} />
            <h1 className="text-lg font-bold">Joining workspace...</h1>
          </>
        )}
        {status === "success" && (
          <>
            <CheckCircle2 className="mx-auto text-emerald-600" size={32} />
            <h1 className="text-lg font-bold">Welcome to the workspace!</h1>
            <p className="text-sm text-gray-500">Redirecting you now...</p>
          </>
        )}
        {status === "error" && (
          <>
            <AlertCircle className="mx-auto text-red-500" size={32} />
            <h1 className="text-lg font-bold">Invitation Error</h1>
            <p role="alert" className="text-sm text-red-500">{error}</p>
            <button
              type="button"
              onClick={() => { setError(null); setStatus("loading"); setAttempt((value) => value + 1); }}
              className="px-4 py-2 rounded-lg border border-blue-500 text-blue-600 text-sm font-semibold"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold"
            >
              Go Home
            </button>
          </>
        )}
      </div>
    </div>
  );
}
