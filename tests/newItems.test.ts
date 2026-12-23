import assert from "node:assert/strict";
import { test } from "node:test";
import { sourcesWithChangedFilter, splitUnseen } from "../lib/newItems.ts";
import type { ReleaseItem, SourceRecord } from "../lib/types.ts";

const now = new Date("2026-12-23T13:00:00Z");
const item = (id: string, publishedAt: string, sourceId = "gh"): ReleaseItem => ({
  id,
  sourceId,
  sourceLabel: sourceId,
  sourceColor: "#000000",
  version: id,
  title: id,
  url: "",
  publishedAt,
  excerpt: "",
});
const ids = (items: ReleaseItem[]) => items.map((i) => i.id);
const github = (includePrereleases?: boolean): SourceRecord => ({
  kind: "github", id: "gh", label: "gh", owner: "o", repo: "r", color: "#000000", paused: false, includePrereleases,
});
const rss: SourceRecord = { kind: "rss", id: "rss", label: "rss", url: "", color: "#000000", paused: false };

const last = new Date("2026-12-23T12:00:00Z");
const state = (includePrereleases: boolean, checkedAt: Date | null = last) =>
  new Map([["gh", { includePrereleases, checkedAt }]]);
const none = { muted: new Set<string>(), changedFilter: new Map<string, Date>() };

test("changed filter: compares with the last run, missing option means off, RSS never counts", () => {
  assert.deepEqual([...sourcesWithChangedFilter([github(), rss], state(false), now)], []);
  assert.deepEqual([...sourcesWithChangedFilter([github(true), rss], state(false), now)], [["gh", last]]);
  assert.deepEqual([...sourcesWithChangedFilter([github(false), rss], state(true), now)], [["gh", last]]);
});

test("changed filter: without a recorded check it looks back 24 hours", () => {
  const dayAgo = new Date("2026-12-22T13:00:00Z");
  assert.deepEqual([...sourcesWithChangedFilter([github(), rss], new Map(), now)], [["gh", dayAgo]]);
  assert.deepEqual([...sourcesWithChangedFilter([github(true)], state(false, null), now)], [["gh", dayAgo]]);
});

test("after a filter change, only what came out since the last run notifies", () => {
  const items = [
    item("fresh", "2026-12-23T12:30:00Z"),
    item("hidden-this-morning", "2026-12-23T09:00:00Z"),
    item("seen", "2026-12-09T00:00:00Z"),
    item("rss-old", "2026-12-10T00:00:00Z", "rss"),
  ];
  const { notify, silent } = splitUnseen(items, new Set(["seen"]), { ...none, changedFilter: new Map([["gh", last]]) });
  assert.deepEqual(ids(notify), ["fresh", "rss-old"]);
  assert.deepEqual(ids(silent), ["hidden-this-morning"]);
});

test("a muted source is marked seen in silence, whatever its kind", () => {
  const items = [item("a", "2026-12-23T12:30:00Z", "rss"), item("b", "2026-12-23T12:30:00Z")];
  const { notify, silent } = splitUnseen(items, new Set(), { ...none, muted: new Set(["rss"]) });
  assert.deepEqual(ids(notify), ["b"]);
  assert.deepEqual(ids(silent), ["a"]);
});

test("otherwise every unseen item notifies", () => {
  const { notify, silent } = splitUnseen([item("old", "2026-12-10T00:00:00Z")], new Set(), none);
  assert.deepEqual(ids(notify), ["old"]);
  assert.deepEqual(silent, []);
});
