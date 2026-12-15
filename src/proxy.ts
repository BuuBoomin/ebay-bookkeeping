import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, supabaseConfigured } from "@/lib/supabase/env";

// Pages eBay needs to reach, which work even before Supabase is set up.
const ALWAYS_OPEN = ["/setup-check", "/privacy", "/api/marketplace-account-deletion"];

// Pages anyone can open without signing in. The background check has its
// own password.
const PUBLIC_PATHS = ["/login", "/auth/", "/api/background/", ...ALWAYS_OPEN];

// Runs before every page request: refreshes the login session and sends
// anyone who isn't signed in to the login page.
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // Without usable Supabase settings nothing works, so explain what's wrong.
  if (!supabaseConfigured) {
    if (ALWAYS_OPEN.some((p) => path.startsWith(p))) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = "/setup-check";
    url.search = "";
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Do not put code between createServerClient and getClaims: it refreshes
  // the session and must run first.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(p));

  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (signedIn && path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: [
    // Everything except static files, images and the app icons/manifest.
    "/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.webmanifest|ocr/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
