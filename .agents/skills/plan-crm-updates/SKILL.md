---
name: plan-crm-updates
description: Plan idempotent field updates on existing CRM records using a read snapshot and expected values. Use for enrichment writeback, CRM automation, change review, or update reconciliation.
license: MIT
---

# Plan CRM updates

Use Node.js 22 or later for the runner.

1. Identify the CRM portal, object type, writable fields, and authoritative source per field. Resolve source IDs to canonical CRM record IDs before planning. Fetch a current snapshot including all requested fields.
2. Express each proposed change with a source reference and an expected current value. Run `node <skill-dir>/scripts/run.mjs input.json` with the [change contract](references/input.md). Review conflicts, unsourced proposals, and missing fields. Multiple incompatible proposals for one record block its update.
3. For an authorized write, re-read the relevant fields immediately before applying the plan. Compare field values to `before` and drop fields already at `after`. If any remaining expected value changed, re-plan that record. Use a conditional update when supported, or coordinate a controlled single writer when the provider exposes no compare-and-set operation.
4. Apply the smallest patch supported by the CRM. Re-read the affected record IDs, log each field outcome, and rerun the original proposals against the new snapshot. A successful replay returns no patch for already-applied values. After an uncertain response, reconcile before retrying.

Report planned records, applied records confirmed by re-read, unchanged records, conflicts, and failures. Measure reconciliation coverage as records with a verified final outcome divided by attempted records.
