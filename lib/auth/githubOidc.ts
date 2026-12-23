/**
 * Lets this repo's scheduled workflow call the cron endpoint without a shared secret: GitHub signs
 * a short-lived token saying which workflow is running, and this checks the signature and that it
 * is exactly ours, on main. A fork or another workflow gets a token with other claims.
 */

export const CRON_AUDIENCE = "radar-ia-cron";

const ISSUER = "https://token.actions.githubusercontent.com";
const REPOSITORY = "sidneyrees/radar-ia";
const WORKFLOW_REF = `${REPOSITORY}/.github/workflows/check-releases.yml@refs/heads/main`;
const CLOCK_SKEW_SECONDS = 60;

export type Jwks = { keys: Array<JsonWebKey & { kid?: string }> };

async function fetchJwks(): Promise<Jwks> {
  const res = await fetch(`${ISSUER}/.well-known/jwks`, {
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(10_000),
  } as RequestInit);
  if (!res.ok) throw new Error(`GitHub JWKS respondió ${res.status}`);
  return res.json();
}

function decode(part: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}

function decodeJson(part: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(decode(part)));
}

export async function isOurWorkflow(
  token: string,
  getJwks: () => Promise<Jwks> = fetchJwks,
  nowSeconds = Date.now() / 1000
): Promise<boolean> {
  try {
    const [header, payload, signature, ...rest] = token.split(".");
    if (!header || !payload || !signature || rest.length > 0) return false;

    const { alg, kid } = decodeJson(header);
    const claims = decodeJson(payload);
    // Cheap checks first: they avoid fetching GitHub's keys for tokens that are not even close.
    if (
      alg !== "RS256" ||
      claims.iss !== ISSUER ||
      claims.aud !== CRON_AUDIENCE ||
      claims.repository !== REPOSITORY ||
      claims.workflow_ref !== WORKFLOW_REF ||
      typeof claims.exp !== "number" ||
      claims.exp + CLOCK_SKEW_SECONDS < nowSeconds ||
      (typeof claims.nbf === "number" && claims.nbf - CLOCK_SKEW_SECONDS > nowSeconds)
    ) {
      return false;
    }

    const jwk = (await getJwks()).keys.find((k) => k.kid === kid);
    if (!jwk) return false;
    const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["verify"]);
    return await crypto.subtle.verify(
      algorithm.name,
      key,
      decode(signature),
      new TextEncoder().encode(`${header}.${payload}`)
    );
  } catch (err) {
    console.error("isOurWorkflow", err);
    return false;
  }
}
