import { createBrowserClient } from "@supabase/ssr";

export const DOCUMENT_ASSETS_BUCKET = "document-assets";

export function createClient(options?: { detectSessionInUrl: false }) {
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    supabaseKey!,
    options ? { isSingleton: false, auth: { detectSessionInUrl: options.detectSessionInUrl } } : undefined
  );
}

export async function uploadFileToSignedUrl(
  storageKey: string,
  token: string,
  file: File,
  bucket = DOCUMENT_ASSETS_BUCKET
) {
  const supabase = createClient();
  const { data, error } = await supabase.storage
    .from(bucket)
    .uploadToSignedUrl(storageKey, token, file, {
      contentType: file.type || "application/octet-stream",
    });

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to upload file to storage");
  }
  return data;
}
