# Backtest cohort contract

Use UTC calendar dates in `YYYY-MM-DD` format and one account ID namespace.

| Field | Shape |
| --- | --- |
| `asOf`, `evaluatedOn` | Targeting snapshot date and audit date. Require `evaluatedOn` on or after `asOf`. |
| `outcomeDays`, `minAccountsPerGroup` | Positive integer outcome horizon and minimum sample per group for comparison. |
| `signals[]` | `{id, lookbackDays}`. Define each signal and a nonnegative lookback before running the backtest. |
| `accounts[]` | `{id, segment, coveredSignals, outcomesThrough}`. `coveredSignals` lists feeds whose full lookback was covered for the account at targeting time. Use `null` when outcome capture is incomplete. |
| `observations[]` | `{accountId, signalId, happenedOn, observedOn}`. `observedOn` is the first real capture date. Use the actual capture date for an old event found during a later export. |
| `outcomes[]` | `{accountId, kind, happenedOn}`. Use `meeting` for the chosen meeting milestone or `opportunity` for a newly created opportunity. Define each milestone once for the cohort. |

Signals qualify from `asOf - lookbackDays` through `asOf`, with capture on or before `asOf`. Conversion counts use events after `asOf` through `asOf + outcomeDays`, inclusive of the end date. A cohort without complete follow-up through the end date stays out of both groups. Each account can contribute once per outcome kind per signal. An account with multiple signals can appear in multiple comparisons. Positive observations also require full configured source coverage so reporters can compare the same observation process in both groups.

Use point-in-time exports from your monitor, CRM, engagement platform, or warehouse. Map normalized account IDs and source capture dates before running. The detector skill's `firstObservedOn` is one eligible observation field. Preserve the operator's consistent definition of a booked meeting or a created opportunity. [Clay signal types](https://university.clay.com/lessons/types-of-signals-in-clay-signals-abm) · [HubSpot deals](https://developers.hubspot.com/blog/a-developers-guide-to-hubspot-crm-objects-deals-object)

Rates use account denominators, and differences are percentage points. Relative lift is `signal rate / no-signal rate - 1` when the comparison group has a nonzero rate. Lift and rate differences are unavailable when a group is below its configured size. For a causal estimate, hold the activation policy constant or run a prospective experiment. [Microsoft experimentation research](https://www.microsoft.com/en-us/research/publication/a-dirty-dozen-twelve-common-metric-interpretation-pitfalls-in-online-controlled-experiments/)
