# HubSpot identity snapshot

| Field | Shape |
| --- | --- |
| `portalId` | ID for the intended HubSpot portal, as a string. |
| `rows[]` | `{rowId, email?, hubspotContactId?, companyDomain?, hubspotCompanyId?}`. Include a work email or a verified portal-scoped contact ID. Include company hints when available. |
| `snapshot` | `{portalId, complete, contacts, companies}`. Set `complete` to `true` after all lookup pages, alias searches, and associations for the cohort are collected. |
| `snapshot.contacts[]` | `{id, email, additionalEmails, primaryCompanyId}`. `primaryCompanyId` is the primary association for that contact, or `null` when confirmed absent. |
| `snapshot.companies[]` | `{id, domain, additionalDomains}`. Normalize extra domains into an array and include only aliases that legitimately represent that company record. Include companies reached through primary associations. |

## Acquire the snapshot

- Export Clay or Apollo data with source row IDs, prior HubSpot IDs, and flat email/domain fields. For existing IDs, confirm they refer to the intended portal. Capture a fresh HubSpot view or read contacts with `email` and `hs_additional_emails`. Include company domains and any curated company alias fields. Use a paginated read or a connector capable of finding all matching primary and secondary identifiers. [Clay HubSpot integration](https://university.clay.com/docs/hubspot-integration-overview) · [HubSpot contacts](https://developers.hubspot.com/docs/api-reference/legacy/crm/objects/contacts/guide) · [HubSpot companies](https://developers.hubspot.com/docs/api-reference/legacy/crm/objects/companies/guide)
- Read contact-to-company associations and identify the HubSpot-defined primary label in the correct direction. Confirm the mapped primary company in the snapshot. A secondary association alone leaves the primary unconfirmed. [HubSpot associations](https://developers.hubspot.com/docs/api-reference/latest/crm/associations/associate-records/guide)

## Decisions and handoff

The runner compares exact IDs and normalized email addresses and bare domains. A known contact ID must agree with a supplied email, and a known company ID must agree with a supplied domain. The runner reports competing aliases even when an ID was passed. When there is a company hint, the resolved company must agree with the contact's current primary company. In the absence of a hint the runner preserves a known primary company, or returns a contact-only match. When multiple input rows resolve to the same HubSpot contact, all of those rows require review so the operator can resolve conflicting source updates.

Output `rows` contains the match decision, CRM IDs when established, match methods, and reason codes. `ready` rows can be mapped to `recordId` in a field-level update plan. Keep the source `rowId` as provenance and re-read fields before any authorized mutation.
