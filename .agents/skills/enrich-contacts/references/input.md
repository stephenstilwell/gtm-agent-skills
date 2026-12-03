# Enrichment input and accounting

Supply `contacts`, `providers`, `attempts`, and `budgetMinor`. Use one currency throughout. The order of `providers` defines fallback priority.

| Field | Shape |
| --- | --- |
| `contacts[]` | `{id, accountId, accountDomain}` with unique contact IDs. Use a confirmed email domain if it differs from the website domain. |
| `providers[]` | `{id, maxCostMinor}` with a conservative all-in cost including validation. A historical or internal source can use `0`. |
| `attempts[]` | `{id, contactId, provider, status, costMinor, email?, evidenceRef?}`. Use a stable attempt ID and one current row per attempt. |
| `budgetMinor` | Maximum cumulative spend plus outstanding reservations. A run stops if the recorded ledger exceeds this limit. |

Use `pending` for a dispatched or reserved attempt and record its reserved maximum in `costMinor`. Replace that row with its final `verified`, `unverified`, or `miss` result and actual cost after reconciliation. `verified` requires a verifier or approved authorized source and an `evidenceRef`. A regex match alone yields `unverified`. A `miss` means a completed lookup found no usable address. Keep ambiguous charges pending until confirmed. Run one queue dispatcher per ledger or reserve budget transactionally in the host system.

The output has `verified`, `unresolved`, `next`, and `metrics`. The next queue reserves the maximum possible charge for each planned attempt and skips contacts with pending work or conflicting evidence. Store queue reservations before dispatch. An operator can update evidence and rerun after resolving a conflict.

Map Clay waterfall steps or an Apollo enrichment response to attempt records. When using an asynchronous waterfall, treat the first acknowledgement as `pending` and reconcile the callback or provider job status using its durable identifier. Check configured provider billing for hits and misses before planning a batch. [Clay waterfalls](https://university.clay.com/docs/building-a-data-waterfall) · [Apollo waterfall enrichment](https://docs.apollo.io/docs/enrich-phone-and-email-using-data-waterfall)
