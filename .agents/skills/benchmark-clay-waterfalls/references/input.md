# Capture a Clay waterfall comparison

1. Export the eligible cohort and retain a stable row ID in a text column. Copy the same cohort into isolated experiment tables or controlled runs. Turn off automatic table runs while preparing the experiment. Review downstream actions before triggering a paid column. [Table management settings](https://university.clay.com/docs/table-management-settings) · [Clay credit conservation](https://university.clay.com/docs/clay-credit-conservation)
2. Create a CSV export view with two scalar columns named `row_id` and `outcome`. Set `outcome` to `verified` when a contact meets the shared verification rule, `no_match` when a completed row has no verified result, and `unresolved` when the row is pending or the outcome is uncertain. A blank cell is unresolved. Run-condition blanks need to be interpreted using the whole row's waterfall, including earlier steps. [Clay CSV export](https://university.clay.com/lessons/download-as-a-csv-clay-101) · [Clay waterfalls](https://university.clay.com/docs/building-a-data-waterfall)
3. Copy actual data credits and actions from the table's Usage dashboard for just that cohort and variant. Use a `usageRef` to identify the captured run or report. Record `null` for either metric when it cannot be isolated. Keep separately billed provider spend in its own ledger. [Clay credit usage](https://university.clay.com/docs/credit-usage) · [Actions and data credits](https://university.clay.com/docs/actions-data-credits)

## Configuration

```json
{
  "cohort": ["lead-01", "lead-02"],
  "baselineId": "current",
  "minimumCoverage": 0.5,
  "variants": [
    {"id": "current", "csv": "current.csv", "dataCredits": 4, "actions": 6, "usageRef": "usage/current"},
    {"id": "candidate", "csv": "candidate.csv", "dataCredits": 2, "actions": 4, "usageRef": "usage/candidate"}
  ]
}
```

CSV paths are relative to the configuration file. IDs must be unique within each export. Extra IDs outside the frozen cohort are rejected because aggregate spend would cover another population. Missing or blank outcomes are unresolved. The report contains lower and upper coverage bounds, a coverage decision, and paired differences from the baseline. A positive paired gain indicates rows verified in the candidate that had a conclusive miss in the baseline. Every pair with an unresolved side stays out of gains and losses. Complete outcomes and known spend are required to compute unit cost. Compare actions and data credits independently.
