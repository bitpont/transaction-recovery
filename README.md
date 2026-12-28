# Bitpont Transaction Recovery

[Resume an interrupted Bitpont operation](https://www.bitpont.com/developers/agent-recovery/#next-action) in the private workspace that created it. A timeout leaves the outcome uncertain. Check the original ticket before considering another submission.

## Inspect the recovery tool without disclosing a ticket

[Connect to Bitpont](https://www.bitpont.com/help/ai-agents/connect-bitpont-mcp/) over Streamable HTTP at `https://www.bitpont.com/api/v1/mcp?catalog=compact`. If your client supports `mcpServers`, merge the [Bitpont entry](examples/client.json) once. Leave credentials out of the file. Keep manual approval enabled.

Keep `?catalog=compact` for this example. It exposes three helpers, including a dispatcher. Allow only `bitpont_getTool` for this example. Changing the catalogue does not restrict permissions.

Pass these arguments to `bitpont_getTool` only. Keep `bitpont_callTool` disabled during discovery. This request sends only the tool name.

```json
{
  "name": "bitpont_executionNext"
}
```

Confirm that `bitpont_executionNext` is hosted and read-only with scope `positions:read`. Its input schema uses `oneOf` for the two identifiers. Stop if that contract differs or if Bitpont is unavailable. A schema lookup cannot recover a receipt.

## Check the original ticket privately

1. Follow the [recovery guide](https://www.bitpont.com/developers/agent-recovery/#next-action) in the original trusted application. Keep the workspace secret, wallet data and receipts out of chat, URLs, GitHub and shared configuration.
2. Supply exactly one original UUID. Use `requestId` if the preparation response was lost, or `executionId` if you retained the ticket. A transaction hash cannot replace either identifier. If neither is available, locate the original record first.
3. Review the result before taking any other action. `data.submitted: false` describes this check. The original transaction may already have reached the network. A suggested `next` step grants no authority to run it.

| Reported stage | What to verify |
| --- | --- |
| `not-found` or `submission-unknown` | Recheck the workspace and original identifier. Avoid resubmission while the outcome is uncertain. |
| `chain-included` or `chain-confirmed` | Match the transaction and look for the protocol result. Chain inclusion alone cannot prove a fill. |
| `partial-fill` | Compare the filled and remaining amounts against the same order. |
| `delivery-pending` or `refund-reported` | Verify the corresponding credit on the receiving or source network. |

A recovery check submits no trade. A quoted [fee](https://www.bitpont.com/fees/) cannot prove collection. Review the [original receipt](https://www.bitpont.com/help/ai-agents/verified-swap-receipts/) for a supported swap and leave missing evidence unresolved.

## Moving from version 0.1.0

This branch replaces the journal reader and CLI with hosted recovery guidance. The hosted check needs a Bitpont ticket. It cannot reconcile an arbitrary EVM journal. Keep old journals private and never substitute a local `operationId` for a Bitpont UUID. The earlier release and its license remain unchanged.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
