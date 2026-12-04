---
name: trace-gtm-handoffs
description: Reconcile a GTM run from approved source rows to enrichment, CRM, and sequencer receipts. Use when n8n shows success but leads are missing, records are duplicated, routes are bypassed, or excluded rows incur charges.
license: MIT
---

# Trace GTM handoffs

1. Recover the frozen route manifest from the source run. Include deliberately excluded rows with empty routes. Capture independent destination receipts, along with the timestamp through which each export is complete. Read [the receipt contract](references/input.md) for Clay, n8n, CRM, and sequencer mappings.
2. Run `node <skill-dir>/scripts/run.mjs trace.json` with Node.js 22 or later. Start with overdue missing receipts, route bypasses, and duplicate destination IDs. Inspect one example per stage in the underlying tool. Treat missing snapshot coverage as a data collection task.
3. Use durable destination receipts and the source row ID to decide which rows can be retried. Check the destination for an existing record or membership before any authorized replay. Keep skipped, partial, and ambiguous outcomes in the next audit.
4. Re-run the trace after repairing a handoff. Report confirmed routes per planned row, the first unresolved stage, and measured charges on excluded or unattributed rows. Keep units such as Clay credits and USD cents separate.
