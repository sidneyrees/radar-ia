import { NextResponse, type NextRequest } from "next/server";
import { sessionFromRequest } from "@/lib/auth/googleSession";
import { authEnv, RADAR_SESSION } from "@/lib/auth/session";

/**
 * Everything requires a Google session except the login flow itself, the cron endpoint (it has
 * its own CRON_SECRET) and the static files a PWA needs before sign-in (see matcher).
 * The session check re-reads ADMIN_EMAILS on every request, so removing an email locks it out.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const user = await sessionFromRequest(request, authEnv(), RADAR_SESSION);

  if (pathname === "/login") {
    // Already signed in: skip the page (unless it is showing an error).
    if (user && !request.nextUrl.searchParams.has("error")) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return NextResponse.next();
  }

  if (user) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: [
    "/((?!auth/|api/cron/|_next/static|_next/image|manifest\\.json|sw\\.js|icon-|apple-touch-icon|favicon).*)",
  ],
};
