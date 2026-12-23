import { isSameOriginOrSafe, sessionFromRequest, type GoogleAuthEnv, type GoogleAuthOptions, type SessionUser } from "./googleSession";

/**
 * Google sign-in for Radar IA. `googleSession.ts` is a verbatim copy of the module shared by
 * Signal Relay and Content Foundry (framework-free: Web Crypto + fetch) -- keep the three copies
 * identical (one deliberate delta: `b64urlDecode` returns `Uint8Array<ArrayBuffer>`,
 * which the DOM lib types need; it is also valid under workers-types) and put
 * Radar-specific wiring here instead.
 */

/** Cookie names: ri_session / ri_oauth_state. */
export const RADAR_SESSION: GoogleAuthOptions = { cookiePrefix: "ri" };

export function authEnv(): GoogleAuthEnv {
  return {
    APP_URL: process.env.APP_URL,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI,
    SESSION_SECRET: process.env.SESSION_SECRET,
    ADMIN_EMAILS: process.env.ADMIN_EMAILS,
    SESSION_TTL_SECONDS: process.env.SESSION_TTL_SECONDS,
  };
}

/** The signed-in user, or null. */
export function sessionUser(request: Request): Promise<SessionUser | null> {
  return sessionFromRequest(request, authEnv(), RADAR_SESSION);
}

/**
 * Guard for API writes. The proxy already requires a session for /api/*; this re-checks it in the
 * route (defense in depth) and requires a same-origin Origin header on non-GET requests (CSRF).
 * Returns an error Response, or null when the request may proceed.
 */
export async function guardApi(request: Request): Promise<Response | null> {
  const user = await sessionUser(request);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!isSameOriginOrSafe(request)) return Response.json({ error: "forbidden" }, { status: 403 });
  return null;
}
