# Apollo staging and reconciliation

## Plan input

| Field | Shape |
| --- | --- |
| `asOf` | UTC timestamp ending in `Z`. Use this as the evaluation clock. |
| `target` | `{workspaceId, campaignId, sequenceId, mailboxId, batchSize, maxSnapshotAgeMinutes}`. Use one confirmed mailbox and a positive batch size. Set the freshness limit based on how often suppressions and membership change. |
| `outbound` | `{campaignId, assignments, drafts}` from `prepare-outbound` or an equivalent frozen roster. Assignments are `{accountId, group}` with `holdout` or `treatment`. Drafts are `{contactId, accountId, email, subject, body}`. Contact IDs here are local. |
| `snapshot` | `{workspaceId, observedAt, suppression, contacts}`. `suppression` is `{accountIds, contactIds, emails}`. Use the oldest capture timestamp across the inputs in `observedAt`. `contacts` contains `{id, email, emailStatus, blocked, memberships}`. The ID is the saved Apollo contact ID. Set `blocked` to `false` only after checking current contact eligibility, bounce, opt-out, and job-change checks. `memberships` contains `{sequenceId, status}`. Use `[]` only when Apollo membership is known to be empty. |

Resolve the sequence and mailbox IDs with Apollo's sequence and email-account endpoints. Map the Apollo contact's `id`, `email`, `email_status`, and `contact_campaign_statuses` into the snapshot. Map each membership's `emailer_campaign_id` into `sequenceId`. A search candidate ID identifies a person. Resolve or create the saved contact through the workspace's authorized workflow before making an enrollment proposal. [Apollo contacts search](https://docs.apollo.io/reference/search-for-contacts) · [Apollo sequences search](https://docs.apollo.io/reference/search-for-sequences) · [Apollo email accounts](https://docs.apollo.io/reference/get-a-list-of-email-accounts)

The runner returns batches with an internal contact list and the documented Apollo request path and query. Serialize `contact_ids` as repeated `contact_ids[]` parameters. Use explicit saved contact IDs and keep Apollo's enrollment protections enabled. The planned status is `paused` and excludes automatic unpause. Confirm the approved workspace and templates before any use of the output. [Apollo Add Contacts to a Sequence](https://docs.apollo.io/reference/add-contacts-to-sequence)

## Reconcile input

```json
{
  "mode": "reconcile",
  "sequenceId": "sequence-1",
  "attemptedContactIds": ["apollo-1", "apollo-2"],
  "response": {
    "emailer_campaign": {"id": "sequence-1"},
    "contacts": [{"id": "apollo-1", "contact_campaign_statuses": [{"id": "membership-1", "emailer_campaign_id": "sequence-1", "status": "paused"}]}],
    "skipped_contact_ids": {"apollo-2": "contact_not_found"}
  }
}
```

Use the captured Apollo response body. Use `null` if no response was received. A confirmed enrollment requires a durable membership ID and the expected paused state for the target sequence. Other states, duplicate confirmations, conflicting skip and success reports, and missing outcomes require a read-back. Unexpected response IDs are listed separately. A membership under another sequence cannot confirm the attempted enrollment.
