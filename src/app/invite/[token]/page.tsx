"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const [status, setStatus] = useState<"loading" | "success" | "error">(
    "loading"
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const accept = async () => {
      const res = await fetch(`/api/invitations/${params.token}/accept`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.workspace?.id) {
        setStatus("success");
        setTimeout(() => {
          router.push(`/workspaces/${data.workspace.id}`);
        }, 800);
      } else {
        setStatus("error");
        setError(data.error ?? "Unable to accept invitation");
      }
    };
    void accept();
  }, [params.token, router]);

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
            <p className="text-sm text-red-500">{error}</p>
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
