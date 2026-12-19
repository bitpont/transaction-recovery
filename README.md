# Bitpont Transaction Recovery

A connection drops after an EVM submission. Which transaction should the
application check, and how much can the latest receipt establish?

Reconcile a saved operation and its receipt history locally. Every report
retains the original identity, gives a next step and sets `resubmit` to
`false`. This library has no wallet, network, signing or submission code.
It runs on Node.js 24+ with no dependencies.

## Use with Bitpont

[Check the original operation on Bitpont](https://www.bitpont.com/developers/agent-recovery/?utm_source=github&utm_medium=readme&utm_campaign=transaction-recovery#next-action) before trying again. Use the original workspace and request or execution ID. Keep the workspace secret out of messages and links. For a Jupiter or KyberSwap trade, [verify the receipt and fee](https://www.bitpont.com/help/ai-agents/verified-swap-receipts/).

[Integrate settlement updates ↗](https://www.bitpont.com/business/?utm_source=github&utm_medium=readme&utm_campaign=transaction-recovery&utm_content=partner) · [Access and request limits](https://www.bitpont.com/developers/free-access/?utm_source=github&utm_medium=readme&utm_campaign=transaction-recovery)

The local analysis is free. [Route and network fees](https://www.bitpont.com/fees/) can apply when you transact. The links include this project’s campaign name and carry no receipt or wallet data.

## Replay three interrupted operations

From the repository root, run these synthetic examples.

```sh
node cli.mjs examples/interrupted.json
node cli.mjs examples/missing-hash.json
node cli.mjs examples/changed-block.json
node --test
```

| Example | Report | What to check next |
| --- | --- | --- |
| [Interrupted](examples/interrupted.json) | `confirming` | Two of three requested confirmations were observed. Check the original hash again. |
| [Missing hash](examples/missing-hash.json) | `missing-hash` | Locate the original hash in the wallet or submission journal. |
| [Changed block](examples/changed-block.json) | `review` | The same hash appeared in two different blocks. Verify the history before relying on either receipt. |

The CLI accepts a JSON file or `-` for standard input. Exit code 0 means the
report was produced. Check its `state` before using it. Invalid input exits
with code 1.

## Use the library

```js
import { reconcileTransaction } from "./index.mjs";
import input from "./examples/interrupted.json" with { type: "json" };

const report = reconcileTransaction(input);
console.log(report.state, report.nextStep, report.resubmit);
// confirming check-original-hash false
```

## Build a local journal

Use the [TypeScript definitions](index.d.mts) to map your own observations
into this format. Supply only public transaction metadata. Keep private keys,
signatures and raw signed payloads out of the journal.

1. Save the original `operationId`, canonical `network`, `attemptedAtMs` and
   `txHash`. Use `null` explicitly when the hash is unknown. The library never
   adopts a receipt as a substitute for the original hash.
2. For each receipt observation, include the same operation ID, network and
   transaction hash, plus `observedAtMs` and `status`. Network and operation
   IDs must match exactly. Transaction and block hashes use 32 bytes of
   hexadecimal with a `0x` prefix. Reports use lowercase hashes.
3. For `included` and `reverted`, provide a nonnegative `blockNumber`,
   `blockHash` and a positive `confirmations` count. Omit those fields for
   `pending` and `not-found`. Repeated observations never add confirmations.
4. Choose `requiredConfirmations` and `maxAgeMs` for your use case. Supply an
   explicit evaluation clock, `asOfMs`. Use Unix milliseconds for timestamps
   and safe integers for all numeric fields. Observations must fall between
   the original attempt and the evaluation, inclusive.

## Interpret the report

- **Missing evidence.** `unobserved` means the hash is known but the journal is
  empty. `not-found` means a lookup did not find it. `pending` records a
  pending observation. None of these establishes failure.
- **Conflicting evidence.** `review` includes a machine-readable `reason`.
  Check for a different identity, changed block, inconsistent result,
  disappearing transaction, falling confirmation count or contradictory
  observations at one time. The report withholds `latest` until the conflict
  is resolved. Conflicts take precedence over age and confirmation count.
- **Old evidence.** `stale` preserves `latest` and `ageMs` when the last
  observation is older than `maxAgeMs`. Refresh the original hash.
- **Mined evidence.** `confirming` retains the observed result until the
  chosen count is reached. Then `reverted` calls for inspecting the revert
  and `included` calls for verifying the protocol outcome separately.

The reconciler trusts the supplied observations. It cannot authenticate a
receipt, prove finality, identify replacement transactions or establish a
fill or cross-chain delivery. The example thresholds apply only to the fixtures.

[MIT license](LICENSE)

[Contribute](CONTRIBUTING.md) · [Security](SECURITY.md)
