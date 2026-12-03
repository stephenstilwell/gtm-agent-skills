---
name: detect-account-signals
description: Detect fresh, evidence-backed events at named accounts and deduplicate them across feeds and runs. Use for hiring, funding, job changes, launches, intent, or signal replay.
license: MIT
---

# Detect account signals

Use Node.js 22 or later for the runner.

1. Choose the account cohort, one or more permitted event feeds, and a freshness window per signal type. Define which downstream decision each signal will inform.
2. Resolve each event to the correct account and capture both the event date and the first observed date. Group sightings of the same event under one stable key. Read [the input reference](references/input.md) for keys, date semantics, and feed mapping.
3. Run `node <skill-dir>/scripts/run.mjs input.json`. Review rejected events and flag conflicting dates for research. Sample accepted event/account matches against their primary evidence before routing.
4. Persist an event ID after downstream acknowledgement. Supply the acknowledged IDs on the next poll. Replay with the original timestamps and a fixed evaluation date to reproduce what was available that day.

Report actionable precision as relevant, verified events divided by sampled accepted events. Report freshness and median event-to-detection latency in days. Track how many account-matched events reached the intended owner within the agreed SLA.
