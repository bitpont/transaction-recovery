// Input is a normalized local journal. No wallet, provider or submission API.
function identifier(value, key) {
  if (typeof value !== "string" || !value || value.trim() !== value || /[\x00-\x1f\x7f]/.test(value)) {
    throw new TypeError(`Invalid ${key}`);
  }
  return value;
}

function hash(value, key) {
  if (typeof value !== "string" || !/^0x[0-9a-f]{64}$/i.test(value)) {
    throw new TypeError(`Expected a 32-byte hexadecimal ${key}`);
  }
  return value.toLowerCase();
}

function integer(value, key, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(`Expected a safe integer >= ${minimum} for ${key}`);
  }
  return value;
}

function normalize(receipt, start, end) {
  const operationId = identifier(receipt?.operationId, "operationId");
  const network = identifier(receipt.network, "network");
  const txHash = hash(receipt.txHash, "txHash");
  const observedAtMs = integer(receipt.observedAtMs, "observedAtMs");
  if (observedAtMs < start || observedAtMs > end) {
    throw new RangeError("Receipt outside the evaluation window");
  }
  const { status, blockNumber, blockHash, confirmations } = receipt;
  const identity = { operationId, network, txHash, observedAtMs, status };
  if (status === "pending" || status === "not-found") {
    if (blockNumber !== undefined || blockHash !== undefined || confirmations !== undefined) {
      throw new TypeError("Unexpected block evidence for an unmined observation");
    }
    return identity;
  }
  if (status !== "included" && status !== "reverted") throw new TypeError("Unknown receipt status");
  return {
    ...identity,
    blockNumber: integer(blockNumber, "blockNumber"),
    blockHash: hash(blockHash, "blockHash"),
    confirmations: integer(confirmations, "confirmations", 1)
  };
}

function checkProgress(earlier, later) {
  const sameTime = later.observedAtMs === earlier.observedAtMs;
  if (sameTime && (later.status !== earlier.status || later.confirmations !== earlier.confirmations)) {
    return "simultaneous-disagreement";
  }
  if (earlier.status === "not-found") return null;
  if (later.status === "not-found") return "transaction-disappeared";
  if (earlier.status === "pending") return null;
  if (later.status === "pending") return "inclusion-lost";
  if (earlier.blockHash !== later.blockHash || earlier.blockNumber !== later.blockNumber) {
    return "block-changed";
  }
  if (earlier.status !== later.status) return "outcome-changed";
  if (later.confirmations < earlier.confirmations) return "confirmation-regression";
  return null;
}

/** Reconcile only the supplied operation. Never infer a new hash or resubmit. */
export function reconcileTransaction({ operation, receipts, asOfMs, requiredConfirmations, maxAgeMs }) {
  const original = {
    operationId: identifier(operation?.operationId, "operationId"),
    network: identifier(operation.network, "network"),
    txHash: operation.txHash === null ? null : hash(operation.txHash, "txHash"),
    attemptedAtMs: integer(operation.attemptedAtMs, "attemptedAtMs")
  };
  integer(asOfMs, "asOfMs", original.attemptedAtMs);
  integer(requiredConfirmations, "requiredConfirmations", 1);
  integer(maxAgeMs, "maxAgeMs");
  if (!Array.isArray(receipts)) throw new TypeError("Expected a receipts array");

  const history = receipts.map(r => normalize(r, original.attemptedAtMs, asOfMs))
    .sort((a, b) => a.observedAtMs - b.observedAtMs);
  const base = { operation: original, asOfMs, requiredConfirmations, maxAgeMs, resubmit: false };
  const unknown = { ...base, latest: null, ageMs: null };
  function review(reason) {
    return { ...unknown, state: "review", reason, nextStep: "verify-history" };
  }

  if (original.txHash === null) {
    if (history.length) return review("unbound-receipt");
    return { ...unknown, state: "missing-hash", nextStep: "locate-original-hash" };
  }
  for (const receipt of history) {
    if (receipt.operationId !== original.operationId) return review("operation-mismatch");
    if (receipt.network !== original.network) return review("network-mismatch");
    if (receipt.txHash !== original.txHash) return review("hash-mismatch");
  }
  for (let i = 1; i < history.length; i++) {
    const reason = checkProgress(history[i - 1], history[i]);
    if (reason) return review(reason);
  }

  const nextStep = "check-original-hash";
  const latest = history.at(-1);
  if (!latest) return { ...unknown, state: "unobserved", nextStep };
  const ageMs = asOfMs - latest.observedAtMs;
  const evidence = { ...base, latest, ageMs };
  if (ageMs > maxAgeMs) return { ...evidence, state: "stale", nextStep };
  if (latest.status === "not-found" || latest.status === "pending") {
    return { ...evidence, state: latest.status, nextStep };
  }
  if (latest.confirmations < requiredConfirmations) {
    return { ...evidence, state: "confirming", nextStep };
  }
  if (latest.status === "reverted") {
    return { ...evidence, state: "reverted", nextStep: "inspect-revert" };
  }
  return { ...evidence, state: "included", nextStep: "verify-protocol-outcome" };
}
