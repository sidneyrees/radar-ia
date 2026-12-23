import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPending, takeBatch, withoutSent } from "../lib/readState.ts";

test("pending changes win over the server's list", () => {
  assert.deepEqual([...applyPending(["a", "b"], { b: false, c: true })], ["a", "c"]);
});

test("an item changed again while it was being sent stays in the queue", () => {
  assert.deepEqual(withoutSent({ a: true, b: false, c: true }, { a: true, b: true }), { b: false, c: true });
});

test("the queue is sent in batches", () => {
  const pending = { a: true, b: true, c: false };
  const first = takeBatch(pending, 2);
  assert.deepEqual(first, { a: true, b: true });
  assert.deepEqual(takeBatch(withoutSent(pending, first), 2), { c: false });
});
