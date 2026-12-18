export interface Operation {
  operationId: string;
  network: string;
  /** Use null when the original attempt produced no known hash. */
  txHash: string | null;
  attemptedAtMs: number;
}

export type Receipt = {
  operationId: string;
  network: string;
  txHash: string;
  observedAtMs: number;
} & (
  | { status: "not-found" | "pending"; blockNumber?: never; blockHash?: never; confirmations?: never }
  | { status: "included" | "reverted"; blockNumber: number; blockHash: string; confirmations: number }
);

export interface RecoveryInput {
  operation: Operation;
  receipts: readonly Receipt[];
  asOfMs: number;
  requiredConfirmations: number;
  maxAgeMs: number;
}

export type ReviewReason =
  | "unbound-receipt" | "operation-mismatch" | "network-mismatch" | "hash-mismatch"
  | "simultaneous-disagreement" | "transaction-disappeared" | "inclusion-lost"
  | "block-changed" | "outcome-changed" | "confirmation-regression";

type NoEvidence = { latest: null; ageMs: null };
type Evidence = { latest: Receipt; ageMs: number };

export type RecoveryReport = Omit<RecoveryInput, "receipts"> & { resubmit: false } & (
  | (NoEvidence & { state: "missing-hash"; nextStep: "locate-original-hash" })
  | (NoEvidence & { state: "unobserved"; nextStep: "check-original-hash" })
  | (NoEvidence & { state: "review"; reason: ReviewReason; nextStep: "verify-history" })
  | (Evidence & {
      state: "stale" | "not-found" | "pending" | "confirming";
      nextStep: "check-original-hash";
    })
  | (Evidence & { state: "reverted"; nextStep: "inspect-revert" })
  | (Evidence & { state: "included"; nextStep: "verify-protocol-outcome" })
);

export function reconcileTransaction(input: RecoveryInput): RecoveryReport;
