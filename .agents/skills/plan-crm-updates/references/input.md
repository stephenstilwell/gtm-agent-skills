# CRM change contract

Supply `target` as `{system, portalId, objectType}`, `ownedFields` as an array of writable field names, `snapshot`, and `proposals`. Each snapshot row is `{recordId, values}`. Each proposal is `{recordId, field, before, after, sourceRef}`. Use CRM property names and normalize `before`, `after`, and snapshot values to the same type. Supported values are strings, numbers, booleans, and `null` for the existing value. Supply fetched empty fields explicitly as `null`. This planner supports updates to existing records and blocks blank or null proposed values.

The output includes `target`, `updates`, `skipped`, and `metrics`. `updates` contains each record's `{field, before, after, sourceRefs}` changes. `skipped` lists fields or rows with reasons. Conflicted fields block the rest of their record's patch. Independent proposals for the same field can coalesce when the expected and desired values agree.

## HubSpot execution recipe

- Read selected contact properties with CRM record IDs. If matching by a custom unique field, use the documented `idProperty` lookup to resolve record IDs before planning. For changed existing records use the update operation with explicit record IDs and property names.
- Bind each request to the reviewed portal and object type and respect the connector's scopes and current batch limits. Pair responses with record IDs. For partial or uncertain results, re-read all affected fields before submitting any remainder. Document connector attempts, result IDs, and final observed values.
- Plan outside hours when another job commonly owns the same properties, or coordinate an exclusive writer for those fields. A read followed by an unconditional patch has a race window.

[HubSpot contacts API](https://developers.hubspot.com/docs/api-reference/legacy/crm/objects/contacts/guide)
