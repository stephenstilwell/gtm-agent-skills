---
name: enrich-contacts
description: Reconcile work-email enrichment attempts, measure verified coverage and spend, and schedule the next bounded waterfall step. Use for contact enrichment, verifier reconciliation, or provider cost comparisons.
license: MIT
---

# Enrich contacts

Use Node.js 22 or later for the runner.

1. Start from a qualified list with stable contact IDs and confirmed employer domains. Provide an ordered provider list, worst-case cost per lookup, and one budget in integer minor currency units.
2. Reuse eligible existing work-email evidence and normalize provider and verifier results into the [attempt ledger](references/input.md). Treat wrong employer domains, conflicting verified addresses, and unverifiable addresses as review cases.
3. Run `node <skill-dir>/scripts/run.mjs input.json`. Use `next` as the bounded paid lookup queue. Execute one planned lookup per contact through the chosen provider only when the user has authorized the cost. Persist an attempt ID and pending reservation before dispatch. Reconcile the provider charge or status before retrying an uncertain lookup.
4. Append final observations and rerun. Stop when the budget, coverage target, or provider list is exhausted. Return the verified contacts, review reasons, unanswered contacts, actual spend, and the next queue if requested.

Measure verified coverage as verified contacts divided by the input cohort. Cost per verified contact uses actual run spend divided by verified contacts. For a provider comparison, also report spend and incremental verified contacts by provider and use the same cohort definition across runs.
