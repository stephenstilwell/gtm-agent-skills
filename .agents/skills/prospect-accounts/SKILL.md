---
name: prospect-accounts
description: Build a B2B prospect list from a named account cohort and buyer-title matrix. Use for role-based prospecting, finding contacts at target accounts, or auditing buying-group coverage.
license: MIT
---

# Prospect accounts

Use Node.js 22 or later for the runner.

1. Confirm the named accounts, their stable IDs and domains, the buyer-role taxonomy, and the per-account limit. When starting from an ICP, build the account cohort before looking up people.
2. Pull current-role candidates from an existing CRM or one authorized provider. For Apollo or Deepline, use the query and mapping in [the input reference](references/input.md). Use employment and title evidence from the same record. Resolve uncertain domains and title aliases before broadening the search.
3. Save the normalized input and run `node <skill-dir>/scripts/run.mjs input.json`. Give preference to the role priority defined in the input. Review conflicting identities and leave uncovered accounts in the report.
4. Return the selected candidates, uncovered account IDs, and reason counts. Send only the selected candidate IDs and account mapping to enrichment. Sample selected candidates against current employer and role to estimate precision.

Report coverage as accounts with at least one selected candidate divided by accounts searched. Report sampled precision as candidates still employed in a target role divided by candidates reviewed. Quote the sample size and data date.
