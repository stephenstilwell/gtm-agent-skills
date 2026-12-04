---
name: backtest-buying-signals
description: Backtest buying signals on point-in-time account cohorts and compare meeting and opportunity rates within ICP segments. Use to test whether hiring, funding, intent, or technographic triggers predict useful outcomes.
license: MIT
---

# Backtest buying signals

1. Write the offer-specific hypothesis and choose a historical targeting date. Freeze all eligible accounts and their then-known ICP segments before joining outcomes. Use the source coverage and outcome rules in [the cohort contract](references/input.md).
2. Join dated Clay, Apollo, or warehouse signal observations and CRM meeting or opportunity events by stable account ID. Preserve capture timestamps from the original snapshots. Keep accounts with zero observed events in the cohort.
3. Run `node <skill-dir>/scripts/run.mjs backtest.json` with Node.js 22 or later. Report mature, covered accounts with and without each signal, conversion rates within the same segment, and the size of the excluded population. A provider feed gap means coverage is unknown.
4. Review misfires and unusually strong results against the underlying records. Use a prospective cohort or randomized rollout to estimate incremental results. The historical comparison can reflect differences in which accounts were worked.
