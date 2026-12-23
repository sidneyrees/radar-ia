import assert from "node:assert/strict";
import { test } from "node:test";
import { datedItemIds, withoutLegacyPosition } from "../lib/itemIds.ts";

const DEC_21 = "2026-12-21T00:00:00.000Z";
const DEC_22 = "2026-12-22T00:00:00.000Z";

test("a new entry on top does not change the other ids", () => {
  const before = datedItemIds("claude", [DEC_21, "undated"]);
  assert.deepEqual(datedItemIds("claude", [DEC_22, DEC_21, "undated"]).slice(1), before);
});

test("repeated headings get different ids and the older one keeps its own", () => {
  assert.deepEqual(datedItemIds("claude", [DEC_21, DEC_21]), [`claude-${DEC_21}~2`, `claude-${DEC_21}`]);
});

test("ids saved with the position match the current ones; others are untouched", () => {
  assert.equal(withoutLegacyPosition(`claude-${DEC_21}-3`), datedItemIds("claude", [DEC_21])[0]);
  for (const id of ["n8n-123456", `claude-${DEC_21}`, "openai-https://openai.com/index/gpt-6-3"]) {
    assert.equal(withoutLegacyPosition(id), id);
  }
});
