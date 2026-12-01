import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { ApiError } from "@/server/middleware/core-auth";

export const DOCUMENT_ASSETS_BUCKET = "document-assets";

export async function createClient() {
  const cookieStore = await cookies();

  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    supabaseKey!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component where setting cookies is not allowed.
          }
        },
      },
    }
  );
}

/**
 * Uses the service-role key if configured (bypassing per-user storage RLS checks
 * after backend RBAC has already authorized the request), otherwise falls back
 * to the authenticated cookie client backed by storage.objects RLS policies.
 */
export async function createSignedUploadSlot(
  storageKey: string,
  bucket = DOCUMENT_ASSETS_BUCKET
): Promise<{
  signedUrl: string;
  token: string;
  publicUrl: string;
}> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  const client = serviceKey
    ? createSupabaseJsClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : await createClient();

  const { data, error } = await client.storage
    .from(bucket)
    .createSignedUploadUrl(storageKey);

  if (error || !data) {
    throw new ApiError(500, error?.message ?? "Failed to create signed upload URL");
  }

  const {
    data: { publicUrl },
  } = client.storage.from(bucket).getPublicUrl(storageKey);

  return {
    signedUrl: data.signedUrl,
    token: data.token,
    publicUrl,
  };
}
