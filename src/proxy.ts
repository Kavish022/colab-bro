import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { loginPath } from "@/lib/auth/navigation";
import { authRequestOrigin, forwardedAuthCallback } from "@/lib/auth/recovery";

export async function proxy(request: NextRequest) {
  const forwardedCallback = forwardedAuthCallback(request.nextUrl);
  if (forwardedCallback) return NextResponse.redirect(new URL(forwardedCallback, authRequestOrigin(request)));
  if (["/auth/callback", "/reset-password"].includes(request.nextUrl.pathname)) {
    return NextResponse.next({ request });
  }
  let supabaseResponse = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  if (
    !user &&
    (pathname.startsWith("/dashboard") ||
      pathname.startsWith("/docs") ||
      pathname.startsWith("/workspaces") ||
      pathname.startsWith("/invite"))
  ) {
    const loginUrl = request.nextUrl.clone();
    const target = new URL(loginPath(`${pathname}${request.nextUrl.search}`), loginUrl.origin);
    const response = NextResponse.redirect(target);
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
