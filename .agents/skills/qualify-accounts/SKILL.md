---
name: qualify-accounts
description: Qualify accounts against evidence-backed ICP gates and weighted fit criteria. Use for account scoring, territory prioritization, or reviewing why accounts were qualified, disqualified, or held for evidence.
license: MIT
---

# Qualify accounts

Use Node.js 22 or later for the runner.

1. Translate the ICP into hard gates and weighted fit criteria. Use only facts the team can verify at the time of scoring. Keep buying signals available for routing separate from fit unless the ICP explicitly includes them.
2. Collect fact values and evidence references. When sources disagree, verify the correct fact or mark it unknown. Configure the [scoring policy](references/input.md) and choose a threshold appropriate to the cohort.
3. Run `node <skill-dir>/scripts/run.mjs input.json`. Return every account with its decision, rule trace, and score range. Research missing facts for `needs_review` accounts before spending on enrichment or routing them to sellers.
4. Record the policy version and data snapshot. Review a sample of qualified, rejected, and uncertain accounts against a seller's judgment or subsequent observed outcomes. Replay against point-in-time evidence when tuning a policy.

Report qualified accounts divided by scored accounts, reviewed qualification precision, and opportunity creation per exposed account. Keep the reviewed cohort and observation window available for comparisons.
