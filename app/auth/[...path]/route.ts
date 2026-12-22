import { handleAuthRoute } from "@/lib/auth/googleSession";
import { authEnv, RADAR_SESSION } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

// /auth/google, /auth/google/callback, /auth/me, /auth/logout (POST).
async function handle(request: Request): Promise<Response> {
  const res = await handleAuthRoute(request, authEnv(), RADAR_SESSION);
  return res ?? Response.json({ error: "not found" }, { status: 404 });
}

export const GET = handle;
export const POST = handle;
