import assert from "node:assert/strict";
import test from "node:test";
import { MemoryOperationsStore } from "./store/memory-store.js";
import { createBenchDependencies } from "./bench.js";

test("bench composition always uses isolated in-memory stores", async () => {
  const previous = process.env.OPSPILOT_DB;
  process.env.OPSPILOT_DB = "this-path-must-not-be-opened.db";
  try {
    const dependencies = createBenchDependencies();
    const first = await dependencies.createStore();
    const second = await dependencies.createStore();
    assert.ok(first instanceof MemoryOperationsStore);
    assert.ok(second instanceof MemoryOperationsStore);
    assert.notEqual(first, second);
  } finally {
    if (previous === undefined) delete process.env.OPSPILOT_DB;
    else process.env.OPSPILOT_DB = previous;
  }
});