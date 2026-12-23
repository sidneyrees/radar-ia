import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_PAGES,
  PAGE_SIZE,
  collectReleases,
  isPrerelease,
  selectReleases,
  type GithubRelease,
} from "../lib/githubReleases.ts";

let nextId = 1;
function release(tag: string, over: Partial<GithubRelease> = {}): GithubRelease {
  return {
    id: nextId++,
    tag_name: tag,
    name: tag,
    html_url: `https://example.com/${tag}`,
    published_at: "2026-12-20T00:00:00Z",
    created_at: "2026-12-20T00:00:00Z",
    body: `Notes for ${tag}`,
    draft: false,
    prerelease: false,
    ...over,
  };
}
const tags = (rs: GithubRelease[]) => rs.map((r) => r.tag_name);
const cutoff = new Date("2026-09-23T00:00:00Z");

const PRERELEASES = [
  "kimi-code-desktop@1.8.0-canary.20261223053650-fba9543",
  "v0.76.0-nightly.20261218.gd2cc59adf",
  "v0.75.0-preview.1",
  "canary.20261222T064612Z-v1.0.8",
  "cli-rs-v0.1.0-preview.8",
];
const STABLES = [
  "kimi-code-desktop@1.8.0",
  "@moonshot-ai/kimi-code@2.11.0",
  "v0.74.1",
  "v1.0.8",
  "v2026.1221.0",
  "v2.6.7",
  "n8n@1.123.112",
];

for (const tag of PRERELEASES) {
  test(`prerelease by tag alone: ${tag}`, () => assert.equal(isPrerelease(release(tag)), true));
}
for (const tag of STABLES) {
  test(`stable: ${tag}`, () => assert.equal(isPrerelease(release(tag)), false));
}

test("markers: numeric suffixes, any case, tag or name, API flag", () => {
  for (const tag of ["v1.0.0-rc1", "v1.0.0-beta.0", "v1.0.0-RC.2", "v1.0.0_alpha3", "dev"]) {
    assert.equal(isPrerelease(release(tag)), true, tag);
  }
  assert.equal(isPrerelease(release("v1.0.0", { name: "1.0.0 Beta" })), true);
  assert.equal(isPrerelease(release("n8n@3.8.1", { prerelease: true })), true);
});

test("markers inside other words, or in the notes, do not count", () => {
  for (const tag of ["device-v1.0.0", "v1.0.0-arch", "alphabet@1.0.0", "devtools@2.0.0"]) {
    assert.equal(isPrerelease(release(tag)), false, tag);
  }
  assert.equal(isPrerelease(release("v1.0.0", { body: "Promotes the beta, drops nightly" })), false);
});

test("n8n: moving tags give way to the versioned ones", () => {
  const all = [
    release("v2", { body: "notes 2.50.19\r\n" }),
    release("stable", { body: "notes  3.7.5" }),
    release("n8n@3.7.5", { body: "notes 3.7.5" }),
    release("n8n@2.50.19", { body: "notes 2.50.19" }),
  ];
  assert.deepEqual(tags(selectReleases(all, false).releases), ["n8n@3.7.5", "n8n@2.50.19"]);
});

test("moving tags without a twin, or with empty notes, stay", () => {
  const all = [release("stable"), release("v2", { body: null }), release("v2.0.0", { body: "" })];
  assert.deepEqual(tags(selectReleases(all, false).releases), ["stable", "v2", "v2.0.0"]);
});

test("Claude Code: different versions with identical notes all stay", () => {
  const body = "Bug fixes and reliability improvements";
  const all = ["v2.1.357", "v2.1.356", "v2.1.355"].map((t) => release(t, { body }));
  assert.deepEqual(tags(selectReleases(all, false).releases), ["v2.1.357", "v2.1.356", "v2.1.355"]);
});

test("with the option on, prereleases come back", () => {
  const all = PRERELEASES.map((t) => release(t, { prerelease: true }));
  assert.deepEqual(selectReleases(all, false).releases, []);
  assert.equal(selectReleases(all, false).hidden.length, 5);
  assert.deepEqual(tags(selectReleases(all, true).releases), PRERELEASES);
  assert.equal(selectReleases(all, true).hidden.length, 0);
});

test("filters and dedupes before cutting to 5; drafts never count", () => {
  const all = [
    release("v9.9.9", { draft: true }),
    ...PRERELEASES.map((t) => release(t)),
    release("stable", { body: "same" }),
    release("v1.0.6", { body: "same" }),
    ...["v1.0.5", "v1.0.4", "v1.0.3", "v1.0.2", "v1.0.1"].map((t) => release(t)),
  ];
  assert.deepEqual(tags(selectReleases(all, false).releases), ["v1.0.6", "v1.0.5", "v1.0.4", "v1.0.3", "v1.0.2"]);
});

/** Serves `all` in pages and records which ones were asked for. */
function pager(all: GithubRelease[]) {
  const asked: number[] = [];
  const fetchPage = async (page: number) => {
    asked.push(page);
    return all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  };
  return { asked, fetchPage };
}
const canaries = (n: number, over: Partial<GithubRelease> = {}) =>
  Array.from({ length: n }, (_, i) => release(`v2.0.0-canary.${i}`, over));

test("paging: keeps going until it has 5 stable ones, then stops", async () => {
  const stables = ["v1.0.5", "v1.0.4", "v1.0.3", "v1.0.2", "v1.0.1"].map((t) => release(t));
  const { asked, fetchPage } = pager([...canaries(30), ...stables, ...canaries(40)]);
  const res = await collectReleases(fetchPage, { includePrereleases: false, cutoff });
  assert.deepEqual(tags(res.releases), tags(stables));
  assert.deepEqual(asked, [1, 2]);
});

test("paging: only prereleases stops at the page cap", async () => {
  const { asked, fetchPage } = pager(canaries(PAGE_SIZE * (MAX_PAGES + 2)));
  const res = await collectReleases(fetchPage, { includePrereleases: false, cutoff });
  assert.equal(asked.length, MAX_PAGES);
  assert.equal(res.truncated, true);
  assert.equal(res.releases.length, 0);
  assert.equal(res.hidden.length, PAGE_SIZE * MAX_PAGES);
});

test("paging: stops when a whole page is older than the window", async () => {
  const old = canaries(60, { published_at: "2026-01-01T00:00:00Z" });
  const { asked, fetchPage } = pager([...canaries(PAGE_SIZE), ...old]);
  const res = await collectReleases(fetchPage, { includePrereleases: false, cutoff });
  assert.deepEqual(asked, [1, 2]);
  assert.equal(res.truncated, false);
});

test("paging: a moving tag at the end of a page still finds its twin", async () => {
  const first = ["v1.0.9", "v1.0.8", "v1.0.7", "v1.0.6"].map((t) => release(t));
  const { fetchPage } = pager([
    ...first,
    ...canaries(PAGE_SIZE - 5),
    release("stable", { body: "same" }),
    release("v1.0.5", { body: "same" }),
    ...canaries(30),
  ]);
  const res = await collectReleases(fetchPage, { includePrereleases: false, cutoff });
  assert.deepEqual(tags(res.releases), ["v1.0.9", "v1.0.8", "v1.0.7", "v1.0.6", "v1.0.5"]);
});

test("paging: a later page failing keeps what was found; with nothing found it fails", async () => {
  const failing = (first: GithubRelease[]) => async (page: number) => {
    if (page > 1) throw new Error("403");
    return first;
  };
  const opts = { includePrereleases: false, cutoff };
  const res = await collectReleases(failing([release("v1.0.0"), ...canaries(PAGE_SIZE - 1)]), opts);
  assert.deepEqual(tags(res.releases), ["v1.0.0"]);
  await assert.rejects(collectReleases(failing(canaries(PAGE_SIZE)), opts), /403/);
});
