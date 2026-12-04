# Trace input and receipt mapping

All timestamps are UTC ISO 8601 with seconds and a `Z` suffix. The configuration has `asOf`, ordered `stages`, `rows`, `receipts`, and optional `charges`.

| Field | Shape |
| --- | --- |
| `stages[]` | `{id, slaMinutes, completeThrough}`. The SLA starts at the previous planned stage's first confirmed receipt or the start of the route. Use `null` for unknown completeness. |
| `rows[]` | `{id, startedAt, route}`. `route` contains stage IDs in the configured order. Use an empty route for intentionally excluded rows and keep their IDs in the manifest. |
| `receipts[]` | `{rowId, stage, receiptId, status, at}`. Use `confirmed` for a durable destination effect and `failed` for a recorded unsuccessful attempt. The confirmation ID identifies the logical destination effect for this run. |
| `charges[]` | `{id, rowId, stage, amount, unit, at}`. Each ID represents one ledger charge. Supply nonnegative integer amounts in separate units such as `clay_data_credit` or `USD_minor`. |

Use a shared source ID throughout the workflow and a single frozen cohort per audit. A successful n8n execution shows that the workflow ran. Use a destination record, enrollment, or row-linked read-back to prove the intended effect. Check rescoped or retried executions for the same source ID. [n8n executions](https://docs.n8n.io/workflows/executions/all-executions/)

For a CRM update, use destination proof tied to the intended update and its expected final values. For an enrollment, use a provider membership ID and the intended sequence. Use a Clay run or usage export for stage costs. Attribute only charges that can be reliably joined to the source rows, and put charges with unknown source IDs into `unattributed`. [HubSpot contacts](https://developers.hubspot.com/docs/api-reference/legacy/crm/objects/contacts/guide) · [Apollo enrollment](https://docs.apollo.io/reference/add-contacts-to-sequence) · [Clay usage](https://university.clay.com/docs/credit-usage)

The result distinguishes confirmed stages, gaps before and after the SLA, and incomplete exports. `late` means a confirmation arrived after its SLA. `confirmed_without_prerequisite` means downstream proof arrived before the prior required step was confirmed or while that proof was missing. `duplicate` flags multiple durable receipts for the same stage on one source row. `sharedReceipt` flags a single receipt claimed by multiple source rows. When multiple updates to one CRM record are intentional, key each receipt by the intended update rather than the record ID alone. Receipt and charge timestamps after `asOf` are reserved for a later replay. Charges are `unplanned` when the frozen route excludes the billed stage and `unattributed` when the row is outside the manifest.
