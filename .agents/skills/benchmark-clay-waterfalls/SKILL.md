---
name: benchmark-clay-waterfalls
description: Compare Clay enrichment waterfalls on a fixed cohort using CSV results and actual credit and action usage. Use to evaluate providers, run conditions, coverage, and cost per verified contact.
license: MIT
---

# Benchmark Clay waterfalls

Use Node.js 22 or later. The runner reads local Clay exports and calculates paired results. A new Clay experiment requires access to the workspace and approval for its spend.

1. Freeze one representative cohort with stable row IDs and a shared verification rule. Compare a named baseline with one or more variants. Choose the minimum acceptable coverage and export each variant with the same row IDs.
2. Follow [the Clay capture recipe](references/input.md) to isolate run costs and prepare a consistent CSV view. Keep data credits and actions in separate columns when capturing usage.
3. Run `node <skill-dir>/scripts/run.mjs benchmark.json`. Resolve missing rows and unresolved verifier outcomes before drawing a conclusion. Use the paired gains and losses to find the rows affected by the change.
4. Report verified coverage, cost per verified row, and gains and losses versus the baseline. For a production rollout, review representative mismatches and check that the improvement holds across the segments you work.

Coverage uses the full input cohort as its denominator. Cost uses actual spend for that cohort and stays unavailable when the outcomes are incomplete. Keep sample size and the run window with the result.
