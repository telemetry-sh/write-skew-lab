import assert from "node:assert/strict";
import test from "node:test";
import { defaultConfig, simulate } from "../lib/simulation";

test("is deterministic for identical configuration", () => {
  assert.deepEqual(simulate(defaultConfig), simulate(defaultConfig));
});

test("applies one seeded transaction population to every policy", () => {
  const result = simulate();
  const totals = result.results.map((policy) => policy.metrics.totalRequests);
  assert.equal(new Set(totals).size, 1);
  assert.equal(totals[0], defaultConfig.operationsPerMinute * defaultConfig.runMinutes);
});

test("snapshot isolation commits both writers and violates the invariant", () => {
  const snapshot = simulate().results[0];
  assert.ok(snapshot.metrics.invariantViolations > 0);
  assert.ok(snapshot.metrics.correctnessPercent < 100);
  assert.equal(snapshot.metrics.serializationAborts, 0);
});

test("serializable isolation aborts dangerous structures", () => {
  const serializable = simulate().results[1];
  assert.equal(serializable.metrics.invariantViolations, 0);
  assert.ok(serializable.metrics.serializationAborts > 0);
  assert.equal(serializable.metrics.retries, serializable.metrics.serializationAborts);
});

test("row locking preserves correctness through waiting", () => {
  const locked = simulate().results[2];
  assert.equal(locked.metrics.invariantViolations, 0);
  assert.equal(locked.metrics.serializationAborts, 0);
  assert.ok(locked.metrics.totalLockWaitMs > 0);
  assert.ok(locked.metrics.rowsLocked > 0);
});

test("a guard row turns the hidden conflict into a direct one", () => {
  const guard = simulate().results[3];
  const serializable = simulate().results[1];
  assert.equal(guard.metrics.invariantViolations, 0);
  assert.ok(guard.metrics.guardConflicts > 0);
  assert.equal(guard.metrics.guardConflicts, serializable.metrics.serializationAborts);
  assert.ok(guard.metrics.p99LatencyMs < serializable.metrics.p99LatencyMs);
});

test("changing the seed changes the overlap cohort", () => {
  const first = simulate({ seed: 1 }).results[0].metrics.invariantViolations;
  const second = simulate({ seed: 2 }).results[0].metrics.invariantViolations;
  assert.notEqual(first, second);
});
