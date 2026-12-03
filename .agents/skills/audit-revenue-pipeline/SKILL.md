---
name: audit-revenue-pipeline
description: Audit open pipeline for overdue close dates, stale stages, missing owners or next steps, and unusable amounts. Use for RevOps pipeline reviews, forecast hygiene, and sales-owner follow-up queues.
license: MIT
---

# Audit revenue pipeline

Use Node.js 22 or later for the runner.

1. Fetch the agreed pipeline and stage inventory, the deal snapshot, and the owner roster for the review date. Use actual stage-entry history for aging. Map false or missing evidence to an unknown field that the auditor can surface.
2. Configure per-stage age thresholds and normalize deals using [the snapshot contract](references/input.md). Run `node <skill-dir>/scripts/run.mjs input.json`.
3. Review unmapped stages and unknown amounts before interpreting totals. Send each owner their deal IDs, reason codes, and evidence to verify. Route unassigned deals to the review owner. Confirm stale-stage and past-close exceptions against the deal record before changing forecasts or fields.
4. Replay against a later snapshot to count fixed, persistent, and newly flagged deal IDs. Keep exposure by currency and count each affected deal once even when it has multiple issues.

Report flagged open deals divided by open deals with mapped stages, exposed and total known open pipeline by currency, unknown amount and stage counts, and resolved issues within the review SLA.
