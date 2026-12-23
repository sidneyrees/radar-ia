import assert from "node:assert/strict";
import { test } from "node:test";
import { SUMMARY_SCHEMA, parseSummary, supportsFallbacks } from "../lib/summary.ts";

const valid = { overview: "Trae X.", breaking: ["Se quitó `--old`."], highlights: ["Más rápido."] };

test("accepts a summary, with or without lists", () => {
  assert.deepEqual(parseSummary(JSON.stringify(valid)), valid);
  assert.deepEqual(parseSummary(JSON.stringify({ ...valid, breaking: [], highlights: [] })), {
    overview: "Trae X.",
    breaking: [],
    highlights: [],
  });
});

test("each entry stays in one list item, and empty ones are dropped", () => {
  const parsed = parseSummary(JSON.stringify({ ...valid, breaking: ["Uno\n\n# título\n- dos", "  "] }));
  assert.deepEqual(parsed?.breaking, ["Uno # título - dos"]);
});

test("rejects cut, empty or wrongly shaped output", () => {
  for (const json of ["", "null", "[]", '{"overview":"Trae', JSON.stringify({ ...valid, overview: " " }), JSON.stringify({ ...valid, breaking: "no" }), JSON.stringify({ ...valid, highlights: [1] }), JSON.stringify({ overview: "x" })]) {
    assert.equal(parseSummary(json), null, json);
  }
});

test("the schema requires every property and allows no other", () => {
  assert.deepEqual(SUMMARY_SCHEMA.required, Object.keys(SUMMARY_SCHEMA.properties));
  assert.equal(SUMMARY_SCHEMA.additionalProperties, false);
});

test("Haiku is called without fallbacks", () => {
  assert.equal(supportsFallbacks("claude-haiku-5-5"), false);
  assert.equal(supportsFallbacks("claude-opus-5-6"), true);
});
