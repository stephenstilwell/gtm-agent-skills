---
name: match-hubspot-records
description: Resolve Clay, Apollo, and other source rows to existing HubSpot contact and company IDs before writeback. Use to reconcile duplicate emails, company domains, primary associations, or stale record references.
license: MIT
---

# Match HubSpot records

Use Node.js 22 or later. This skill produces a match report for an existing CRM portal.

1. Pin the portal and freeze a source export with stable row IDs. Pull candidate HubSpot contacts, companies, and primary associations using [the snapshot recipe](references/input.md). Include all records matching the same identifier so duplicates remain visible.
2. Run `node <skill-dir>/scripts/run.mjs input.json`. Review ambiguous email or domain matches, retired IDs, changed employment, and repeated source rows. Use curated aliases that the CRM team recognizes.
3. Feed `ready` rows and their CRM IDs into the approved update workflow. Resolve `review` rows against HubSpot or the source. Treat `unmatched` rows as candidates for further discovery or duplicate review before anyone creates a record.

Report ready rows divided by all source rows, review reasons, and sampled match precision. Review precision against both contact identity and primary company when a company matters to the update.
