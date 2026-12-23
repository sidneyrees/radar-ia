import assert from "node:assert/strict";
import { test } from "node:test";
import { isOurWorkflow } from "../lib/auth/githubOidc.ts";

const NOW = 1_800_000_000;
const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { ...algorithm, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
  true,
  ["sign", "verify"]
);
const jwks = async () => ({ keys: [{ ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1" }] });

const VALID = {
  iss: "https://token.actions.githubusercontent.com",
  aud: "radar-ia-cron",
  repository: "sidneyrees/radar-ia",
  workflow_ref: "sidneyrees/radar-ia/.github/workflows/check-releases.yml@refs/heads/main",
  nbf: NOW - 10,
  exp: NOW + 300,
};
const b64 = (data: string | ArrayBuffer) => Buffer.from(data as string).toString("base64url");
async function sign(claims: object, header: object = { alg: "RS256", kid: "k1" }) {
  const body = `${b64(JSON.stringify(header))}.${b64(JSON.stringify(claims))}`;
  return `${body}.${b64(await crypto.subtle.sign(algorithm.name, privateKey, new TextEncoder().encode(body)))}`;
}
const check = (token: string) => isOurWorkflow(token, jwks, NOW);

test("accepts our workflow on main", async () => {
  assert.equal(await check(await sign(VALID)), true);
});

test("rejects other repos, workflows, branches, audiences, issuers and expired tokens", async () => {
  const bad = [
    { repository: "someone/radar-ia" },
    { workflow_ref: "sidneyrees/radar-ia/.github/workflows/ci.yml@refs/heads/main" },
    { workflow_ref: "sidneyrees/radar-ia/.github/workflows/check-releases.yml@refs/heads/other" },
    { aud: "https://github.com/sidneyrees" },
    { iss: "https://evil.example" },
    { exp: NOW - 3600 },
    { exp: undefined },
    { nbf: NOW + 3600 },
  ];
  for (const claims of bad) assert.equal(await check(await sign({ ...VALID, ...claims })), false, JSON.stringify(claims));
});

test("rejects tampered, unsigned, unknown-key and malformed tokens", async () => {
  const good = await sign(VALID);
  const [header, , signature] = good.split(".");
  assert.equal(await check(`${header}.${b64(JSON.stringify({ ...VALID, exp: NOW + 9999 }))}.${signature}`), false);
  assert.equal(await check(await sign(VALID, { alg: "none", kid: "k1" })), false);
  assert.equal(await check(await sign(VALID, { alg: "RS256", kid: "other" })), false);
  assert.equal(await check("not-a-token"), false);
});
