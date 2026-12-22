/**
 * Google sign-in for the admin UI — same flow as AtomiCRM's login:
 *
 *   /auth/google           -> redirect to Google's consent screen (scopes: openid email profile),
 *                             CSRF state in a short-lived httpOnly cookie
 *   /auth/google/callback  -> check state, exchange the code, read the verified email,
 *                             issue a signed session JWT in an httpOnly cookie, redirect to /
 *   /auth/me               -> the signed-in user (401 when there is none)
 *   /auth/logout (POST)    -> clear the session cookie
 *
 * Differences from AtomiCRM, on purpose: there are no user/tenant tables here, so there is no
 * find-or-create step and no refresh-token table. Instead, only emails listed in ADMIN_EMAILS can
 * sign in, and that list is re-checked on every request, so removing an email revokes its
 * session immediately. The session is one HS256 JWT (default 7 days).
 *
 * Framework-free (Web Crypto + fetch only) and kept byte-identical between Signal Relay and
 * Content Foundry — change both copies together.
 */

export interface GoogleAuthEnv {
  /**
   * Canonical public origin, e.g. "https://signal-relay.cadenceridge.com". When set, sign-in always
   * runs there: /auth/google on any other host (workers.dev) bounces to it first, because the OAuth
   * state and session cookies are host-only and Google only knows this host's callback.
   */
  APP_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Optional override; defaults to `${APP_URL or request origin}/auth/google/callback`. */
  GOOGLE_REDIRECT_URI?: string;
  /** HMAC key for session JWTs. Any long random string. */
  SESSION_SECRET?: string;
  /** Comma/space separated emails allowed to sign in. Empty or unset = nobody (fail closed). */
  ADMIN_EMAILS?: string;
  /** Session lifetime in seconds. Default 7 days. */
  SESSION_TTL_SECONDS?: string;
}

export interface SessionUser {
  email: string;
  name: string | null;
  picture: string | null;
}

export interface GoogleAuthOptions {
  /** Cookie name prefix, e.g. "sr" -> sr_session / sr_oauth_state. */
  cookiePrefix: string;
  /** Injected in tests; defaults to global fetch. */
  fetchImpl?: typeof fetch;
}

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";
const LOGIN_SCOPES = ["openid", "email", "profile"];
const STATE_TTL_SECONDS = 600;
const DEFAULT_SESSION_TTL_SECONDS = 7 * 24 * 3600;

const sessionCookie = (o: GoogleAuthOptions) => `${o.cookiePrefix}_session`;
const stateCookie = (o: GoogleAuthOptions) => `${o.cookiePrefix}_oauth_state`;

/* ------------------------------------------------------------------ allowlist */

export function parseAllowedEmails(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isEmailAllowed(email: string, env: GoogleAuthEnv): boolean {
  return parseAllowedEmails(env.ADMIN_EMAILS).includes(email.trim().toLowerCase());
}

/* ------------------------------------------------------------------ JWT (HS256) */

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(s: string): Uint8Array<ArrayBuffer> {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signSession(user: SessionUser, secret: string, ttlSeconds: number, nowSeconds = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = b64url(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = b64url(
    enc.encode(JSON.stringify({ sub: user.email, name: user.name, picture: user.picture, iat: nowSeconds, exp: nowSeconds + ttlSeconds })),
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(`${header}.${payload}`)));
  return `${header}.${payload}.${b64url(sig)}`;
}

/** Null for a missing, malformed, expired or badly signed token. */
export async function verifySession(token: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): Promise<SessionUser | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, payload, sig] = parts as [string, string, string];
    const headerJson = JSON.parse(new TextDecoder().decode(b64urlDecode(header))) as { alg?: string };
    if (headerJson.alg !== "HS256") return null;
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), b64urlDecode(sig), enc.encode(`${header}.${payload}`));
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(payload))) as {
      sub?: unknown;
      name?: unknown;
      picture?: unknown;
      exp?: unknown;
    };
    if (typeof claims.sub !== "string" || typeof claims.exp !== "number" || claims.exp <= nowSeconds) return null;
    return {
      email: claims.sub,
      name: typeof claims.name === "string" ? claims.name : null,
      picture: typeof claims.picture === "string" ? claims.picture : null,
    };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ cookies */

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function cookie(name: string, value: string, maxAge: number, secure: boolean): string {
  return [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

const isSecure = (request: Request) => new URL(request.url).protocol === "https:";

/* ------------------------------------------------------------------ request helpers */

/**
 * The signed-in admin for this request, or null. Checks signature, expiry AND the current
 * ADMIN_EMAILS list (so removing an email ends its session on the next request).
 */
export async function sessionFromRequest(request: Request, env: GoogleAuthEnv, options: GoogleAuthOptions): Promise<SessionUser | null> {
  if (!env.SESSION_SECRET) return null;
  const token = readCookie(request, sessionCookie(options));
  if (!token) return null;
  const user = await verifySession(token, env.SESSION_SECRET);
  if (!user || !isEmailAllowed(user.email, env)) return null;
  return user;
}

/**
 * CSRF defense in depth for cookie-authenticated writes (SameSite=Lax already blocks cross-site
 * POSTs): safe methods pass; anything else needs an Origin header equal to this origin.
 */
export function isSameOriginOrSafe(request: Request): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return true;
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

/* ------------------------------------------------------------------ routes */

function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

function json(body: unknown, status = 200, cookies: string[] = []): Response {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(JSON.stringify(body), { status, headers });
}

function randomState(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function configured(env: GoogleAuthEnv): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET);
}

function canonicalOrigin(env: GoogleAuthEnv): string | null {
  try {
    return env.APP_URL ? new URL(env.APP_URL).origin : null;
  } catch {
    return null;
  }
}

function redirectUri(request: Request, env: GoogleAuthEnv): string {
  return env.GOOGLE_REDIRECT_URI || `${canonicalOrigin(env) ?? new URL(request.url).origin}/auth/google/callback`;
}

/**
 * Handles /auth/*. Returns null for any other path so the caller can keep routing.
 */
export async function handleAuthRoute(request: Request, env: GoogleAuthEnv, options: GoogleAuthOptions): Promise<Response | null> {
  const url = new URL(request.url);
  const secure = isSecure(request);
  const doFetch = options.fetchImpl ?? fetch;

  if (url.pathname === "/auth/google" && request.method === "GET") {
    const canonical = canonicalOrigin(env);
    if (canonical && canonical !== url.origin) return redirect(`${canonical}/auth/google`);
    if (!configured(env)) return redirect("/login?error=not_configured");
    const state = randomState();
    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!,
      redirect_uri: redirectUri(request, env),
      response_type: "code",
      scope: LOGIN_SCOPES.join(" "),
      state,
      // No include_granted_scopes: the login must only ever receive openid/email/profile, even
      // when the same Google account granted Gmail/Calendar to AtomiCRM on this OAuth client.
      prompt: "select_account",
    });
    return redirect(`${AUTH_ENDPOINT}?${params}`, [cookie(stateCookie(options), state, STATE_TTL_SECONDS, secure)]);
  }

  if (url.pathname === "/auth/google/callback" && request.method === "GET") {
    const clearState = cookie(stateCookie(options), "", 0, secure);
    if (!configured(env)) return redirect("/login?error=not_configured", [clearState]);
    if (url.searchParams.get("error")) return redirect("/login?error=cancelled", [clearState]);

    const code = url.searchParams.get("code") ?? "";
    const state = url.searchParams.get("state") ?? "";
    if (!code || !constantTimeEqual(state, readCookie(request, stateCookie(options)) ?? "")) {
      return redirect("/login?error=invalid_state", [clearState]);
    }

    const tokenRes = await doFetch(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID!,
        client_secret: env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri(request, env),
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) {
      console.error("google oauth exchange failed", tokenRes.status, await tokenRes.text());
      return redirect("/login?error=exchange_failed", [clearState]);
    }
    const { access_token } = (await tokenRes.json()) as { access_token?: string };
    if (!access_token) return redirect("/login?error=exchange_failed", [clearState]);

    const infoRes = await doFetch(USERINFO_ENDPOINT, { headers: { Authorization: `Bearer ${access_token}` } });
    if (!infoRes.ok) return redirect("/login?error=exchange_failed", [clearState]);
    const info = (await infoRes.json()) as { email?: string; email_verified?: boolean; name?: string; picture?: string };

    if (!info.email || info.email_verified !== true || !isEmailAllowed(info.email, env)) {
      console.warn("google login rejected", JSON.stringify({ email: info.email ?? null, verified: info.email_verified ?? null }));
      return redirect("/login?error=not_allowed", [clearState]);
    }

    const ttl = Number(env.SESSION_TTL_SECONDS) > 0 ? Number(env.SESSION_TTL_SECONDS) : DEFAULT_SESSION_TTL_SECONDS;
    const user: SessionUser = { email: info.email.toLowerCase(), name: info.name ?? null, picture: info.picture ?? null };
    const jwt = await signSession(user, env.SESSION_SECRET!, ttl);
    console.log("google login", JSON.stringify({ email: user.email }));
    return redirect("/", [clearState, cookie(sessionCookie(options), jwt, ttl, secure)]);
  }

  if (url.pathname === "/auth/me" && request.method === "GET") {
    const user = await sessionFromRequest(request, env, options);
    return user ? json({ user }) : json({ error: "unauthorized" }, 401);
  }

  if (url.pathname === "/auth/logout" && request.method === "POST") {
    if (!isSameOriginOrSafe(request)) return json({ error: "forbidden" }, 403);
    return json({ ok: true }, 200, [cookie(sessionCookie(options), "", 0, secure)]);
  }

  if (url.pathname.startsWith("/auth/")) return json({ error: "not found" }, 404);
  return null;
}
