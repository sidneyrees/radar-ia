import assert from "node:assert/strict";
import { test } from "node:test";
import { matches, searchWords } from "../lib/search.ts";

test("ignores case, accents and word order", () => {
  assert.equal(matches(searchWords("  VERSION  n8n "), "n8n", "Nueva versión 3.7.5"), true);
  assert.equal(matches(searchWords("versión"), "New VERSION"), true);
});

test("every word must appear", () => {
  assert.equal(matches(searchWords("n8n docker"), "n8n", "Nueva versión"), false);
});

test("versions and symbols are searched as typed", () => {
  assert.equal(matches(searchWords("3.7.5"), "n8n@3.7.5"), true);
  assert.equal(matches(searchWords("3.7.5"), "n8n@3x7y5"), false);
  assert.equal(matches(searchWords("(#123)"), "Fix (#123)"), true);
});

test("an empty query has no words", () => assert.deepEqual(searchWords("   "), []));
