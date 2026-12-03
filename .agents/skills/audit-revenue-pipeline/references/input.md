# Revenue pipeline snapshot

Supply `asOf` as a UTC date, `stages`, and `deals`. Use stable CRM record IDs and CRM stage IDs. A stage row is `{pipelineId, stageId, state, maxAgeDays}`. `state` is `open`, `won`, or `lost`. Supply a nonnegative integer `maxAgeDays` for open stages. The same stage ID can exist in multiple pipelines.

Each deal is `{id, pipelineId, stageId, stageEnteredOn, closeOn, ownerId, nextStep, currency, amountMinor}`. Dates use `YYYY-MM-DD`. Provide `null` for unknown fields. Set `ownerId` only when the owner has been resolved against the target roster. Normalize the amount to integer minor units for its own ISO currency. Use `null` when the amount or currency is unknown. A zero amount is valid.

The output includes `flagged`, `unmapped`, `owners`, `totalsByCurrency`, and `metrics`. `flagged` contains known open deals with one or more exceptions and their owner. `owners` contains one queue per owner, with null for unassigned deals. `unmapped` counts separately from known open deals, since the snapshot does not establish their status. `totalsByCurrency` counts each known amount once for total and flagged exposure. A date equal to `asOf` is not overdue, and age is flagged after the configured limit.

For HubSpot, fetch `pipeline`, `dealstage`, `closedate`, owner ID, amount, currency, and the portal's next-step field. Resolve the stage list through the target portal and use stage property history or a timestamp tied to entry into the current stage. Preserve the portal-local business close date when converting the source format into the chosen review calendar. [HubSpot deals](https://developers.hubspot.com/blog/a-developers-guide-to-hubspot-crm-objects-deals-object)
