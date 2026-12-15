import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isPublicPath, loginPath } from "@/lib/auth-paths";
import { supabaseEnv } from "@/lib/supabase-env";

/**
 * Runs before every page: refreshes the Supabase session cookie when the token has expired, and
 * sends visitors who are not signed in to /login (they come back to the same page afterwards).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = supabaseEnv();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [header, value] of Object.entries(headers)) response.headers.set(header, value);
      },
    },
  });

  // Verifies the token and refreshes it if needed (writes new cookies through setAll above).
  const { data } = await supabase.auth.getClaims();
  const { pathname, search } = request.nextUrl;
  if (data?.claims?.sub || isPublicPath(pathname)) return response;

  const redirect = NextResponse.redirect(new URL(loginPath(pathname + search), request.url));
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export const config = {
  // Not for static files, images, icons and the web app manifest.
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|txt)$).*)",
  ],
};
