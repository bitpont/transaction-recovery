import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { reconcileTransaction } from "../index.mjs";
import input from "../examples/interrupted.json" with { type: "json" };
import missing from "../examples/missing-hash.json" with { type: "json" };
import changed from "../examples/changed-block.json" with { type: "json" };

const [absent, pending, mined] = input.receipts;
const final = { ...mined, confirmations: 3, observedAtMs: input.asOfMs };
const run = (...receipts) => reconcileTransaction({ ...input, receipts });

function assertReview(result, reason) {
  assert.equal(result.state, "review");
  assert.equal(result.nextStep, "verify-history");
  assert.equal(result.reason, reason);
  assert.equal(result.latest, null);
  assert.equal(result.resubmit, false);
}

test("a missing hash cannot be inferred from a plausible receipt", () => {
  const unknown = reconcileTransaction(missing);
  assert.equal(unknown.state, "missing-hash");
  assert.equal(unknown.nextStep, "locate-original-hash");
  assert.equal(unknown.operation.txHash, null);
  assert.equal(unknown.resubmit, false);
  assertReview(reconcileTransaction({ ...missing, receipts: [final] }), "unbound-receipt");
});

test("no receipt, not-found and pending retain distinct states and the original identity", () => {
  for (const [result, state] of [
    [run(), "unobserved"], [run(absent), "not-found"], [run(absent, pending), "pending"]
  ]) {
    assert.equal(result.state, state);
    assert.deepEqual(result.operation, input.operation);
    assert.equal(result.nextStep, "check-original-hash");
    assert.equal(result.resubmit, false);
  }
});

test("duplicates and out-of-order receipts never add confirmations", () => {
  const result = run(mined, pending, absent, mined, mined);
  assert.equal(result.state, "confirming");
  assert.equal(result.latest.confirmations, 2);
  assert.equal(result.ageMs, 4000);
  assert.equal(result.resubmit, false);
});

test("an included receipt reaching the requested count still requires outcome verification", () => {
  const result = run(mined, { ...final, txHash: final.txHash.toUpperCase() });
  assert.equal(result.state, "included");
  assert.equal(result.latest.txHash, input.operation.txHash);
  assert.equal(result.nextStep, "verify-protocol-outcome");
  assert.equal(result.resubmit, false);
});

test("reverts must reach the requested count and never recommend a replay", () => {
  const low = { ...mined, status: "reverted" };
  assert.equal(run(low).state, "confirming");
  const result = run(low, { ...final, status: "reverted" });
  assert.equal(result.state, "reverted");
  assert.equal(result.nextStep, "inspect-revert");
  assert.equal(result.resubmit, false);
});

test("stale evidence retains its original time, even at sufficient confirmations", () => {
  const atLimit = { ...input, receipts: [final], asOfMs: final.observedAtMs + input.maxAgeMs };
  assert.equal(reconcileTransaction(atLimit).state, "included");
  const stale = reconcileTransaction({ ...atLimit, asOfMs: atLimit.asOfMs + 1 });
  assert.equal(stale.state, "stale");
  assert.equal(stale.nextStep, "check-original-hash");
  assert.equal(stale.ageMs, input.maxAgeMs + 1);
  assert.deepEqual(stale.latest, final);
});

test("rejects foreign operation IDs, networks and hashes even in older evidence", () => {
  for (const [patch, reason] of [
    [{ operationId: "other" }, "operation-mismatch"],
    [{ network: "other" }, "network-mismatch"],
    [{ txHash: "0x" + "ef".repeat(32) }, "hash-mismatch"]
  ]) {
    const result = run(final, { ...absent, ...patch });
    assertReview(result, reason);
    assert.deepEqual(result.operation, input.operation);
  }
});

test("block, outcome and count changes require review even with a later matching receipt", () => {
  assertReview(reconcileTransaction(changed), "block-changed");
  for (const [patch, reason] of [
    [{ blockNumber: 222 }, "block-changed"],
    [{ status: "reverted" }, "outcome-changed"],
    [{ confirmations: 1 }, "confirmation-regression"]
  ]) {
    const intermediate = { ...mined, observedAtMs: mined.observedAtMs + 1, ...patch };
    assertReview(run(final, intermediate, mined), reason);
  }
});

test("observations cannot silently regress or disagree at the same time", () => {
  assertReview(run(mined, { ...pending, observedAtMs: input.asOfMs }), "inclusion-lost");
  assertReview(run(pending, { ...absent, observedAtMs: input.asOfMs }), "transaction-disappeared");
  assertReview(run(mined, { ...mined, confirmations: 3 }), "simultaneous-disagreement");
  assertReview(run(mined, { ...pending, observedAtMs: mined.observedAtMs }), "simultaneous-disagreement");
});

test("rejects invalid hashes, contradictory receipt shapes and invalid heights", () => {
  for (const patch of [
    { status: "success" }, { blockHash: null }, { txHash: "0xA1" }, { network: "" },
    { blockNumber: -1 }, { blockNumber: 2.5 }, { confirmations: 0 }, { confirmations: "5" },
    { blockNumber: Number.MAX_SAFE_INTEGER + 1 }
  ]) assert.throws(() => run({ ...mined, ...patch }));
  assert.throws(() => run({ ...pending, confirmations: 0 }), /Unexpected block/);
  const operation = { ...input.operation, txHash: undefined };
  assert.throws(() => reconcileTransaction({ ...input, operation }), /32-byte/);
});

test("enforces explicit clocks and policy bounds", () => {
  for (const observedAtMs of [input.operation.attemptedAtMs - 1, input.asOfMs + 1, NaN]) {
    assert.throws(() => run({ ...mined, observedAtMs }), RangeError);
  }
  for (const patch of [
    { requiredConfirmations: 0 }, { requiredConfirmations: 1.5 },
    { asOfMs: input.operation.attemptedAtMs - 1 }, { maxAgeMs: -1 }, { maxAgeMs: Infinity }
  ]) assert.throws(() => reconcileTransaction({ ...input, ...patch }), RangeError);
});

test("ignores extra fields and never changes the input journal", () => {
  const journal = structuredClone(input);
  journal.receipts.reverse();
  journal.receipts[0].note = "private memo";
  journal.operation.note = "private memo";
  const before = structuredClone(journal);
  const report = reconcileTransaction(journal);
  assert.deepEqual(journal, before);
  assert.ok(!JSON.stringify(report).includes("private memo"));
});

test("CLI prints a valid report on stdout and invalid journal diagnostics on stderr", () => {
  const cli = value => spawnSync(process.execPath, ["cli.mjs", "-"], {
    cwd: new URL("../", import.meta.url), encoding: "utf8", input: JSON.stringify(value)
  });
  const result = cli(changed);
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), reconcileTransaction(changed));
  const invalid = cli({ ...input, maxAgeMs: -1 });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /maxAgeMs/);
  assert.equal(invalid.stdout, "");
});
