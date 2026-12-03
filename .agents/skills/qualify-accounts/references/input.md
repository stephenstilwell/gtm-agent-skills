# Qualification inputs and score interpretation

Supply `policy` and `accounts`. Set `policy.version`, a numeric `threshold` from 0 to 100, `gates`, and `weights`. Each rule contains unique `id`, `field`, `op`, and `value`. Use `eq`, `in`, `gte`, or `lte`. `in` takes an array of strings, numbers, or booleans. Numeric comparisons require numbers. Add a positive integer `points` to each weighted rule. Points must sum to 100.

Each account is `{id, facts}`. Each fact is `{value, evidenceRef}`. Normalize enumerations and numeric units before scoring. Missing evidence and incompatible types count as unknown. Keep multiple conflicting provider values outside the canonical facts until they are resolved.

The lower score includes evidenced matches. The upper score adds the points still possible from unknown rules. A failed gate disqualifies. A score range entirely below threshold disqualifies. Passing gates and a lower score at or above threshold qualifies. Other cases need review. `matched`, `failed`, and `unknown` traces include the evidence reference when available.
