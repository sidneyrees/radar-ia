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

test("changed filter: compares with the last run, missing option means off, RSS never counts", () => {
  assert.deepEqual([...sourcesWithChangedFilter([github(), rss], new Map([["gh", false]]))], []);
  assert.deepEqual([...sourcesWithChangedFilter([github(true), rss], new Map([["gh", false]]))], ["gh"]);
  assert.deepEqual([...sourcesWithChangedFilter([github(false), rss], new Map([["gh", true]]))], ["gh"]);
  assert.deepEqual([...sourcesWithChangedFilter([github(), rss], new Map())], ["gh"]);
});

test("after a filter change, old releases are silenced and fresh ones still notify", () => {
  const items = [
    item("fresh", "2026-12-23T09:00:00Z"),
    item("old", "2026-12-10T00:00:00Z"),
    item("seen", "2026-12-09T00:00:00Z"),
    item("rss-old", "2026-12-10T00:00:00Z", "rss"),
  ];
  const { notify, silent } = splitUnseen(items, new Set(["seen"]), new Set(["gh"]), now);
  assert.deepEqual(ids(notify), ["fresh", "rss-old"]);
  assert.deepEqual(ids(silent), ["old"]);
});

test("without a filter change every unseen item notifies, as before", () => {
  const { notify, silent } = splitUnseen([item("old", "2026-12-10T00:00:00Z")], new Set(), new Set(), now);
  assert.deepEqual(ids(notify), ["old"]);
  assert.deepEqual(silent, []);
});
