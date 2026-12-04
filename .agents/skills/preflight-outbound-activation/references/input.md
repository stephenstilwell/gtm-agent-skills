# Outbound activation inputs

Use UTC timestamps with seconds and a `Z` suffix. Choose thresholds from the operator's actual sending policy.

| Field | Shape |
| --- | --- |
| `asOf`, `policy` | Evaluation timestamp and `{maxVerificationAgeHours, maxSnapshotAgeMinutes, historyDays, settleHours, minFinalizedMessages, maxHardBounceRate}`. The rate is a fraction between zero and one. |
| `outbound` | `{campaignId, assignments, drafts}` from the campaign preparation workflow. Add `mailboxId` to each draft. The runner uses the drafts' `contactId`, `accountId`, `email`, and `mailboxId`. |
| `suppression` | `{observedAt, accountIds, contactIds, emails}`. Include current campaign and organization exclusions. |
| `verifications[]` | `{email, observedAt, status, sourceRef}`. `verified` means the operator's approved verifier returned a usable work email. Map catch-all, invalid, or uncertain results to any distinct status other than `verified`. Include a source reference for the latest result. |
| `mailboxes[]` | `{id, observedAt, senderApproved, sourceRef, historyFrom, historyThrough}`. `senderApproved` requires a current sender review including the relevant authentication, complaint reporting, provider restrictions, and policy checks. `historyFrom` and `historyThrough` describe the interval observed completely. |
| `messages[]` | `{id, mailboxId, sentAt, status}`. Use each message once with its final state as of the audit. Valid statuses are `delivered`, `hard_bounce`, `soft_bounce`, and `unresolved`. |

The history window ends at `asOf - settleHours`, and starts at `asOf - historyDays`. The runner requires the entire interval and flags unresolved messages. The rate uses hard bounces divided by finalized sent messages, including soft bounces in the denominator. A small sample remains on hold even if no bounces were observed. Thresholds here are operator criteria. Check mailbox provider guidance and use the authoritative complaint data at the granularity the provider supports. [Gmail sender guidelines](https://support.google.com/mail/answer/81126)

For Apollo, use authorized message search or a report export and match each message to its actual linked sender. Resolve outcome states as of the gate timestamp. For other sequencers, use equivalent message, sender and verification exports. Refresh the suppressions and mailbox approvals in the same run. [Apollo outreach emails](https://docs.apollo.io/reference/search-for-outreach-emails) · [Apollo message status](https://docs.apollo.io/reference/check-email-send-status)

Pass only the `ready` IDs to the reviewed sequencer workflow. `held` results include reasons and can be re-evaluated with a refreshed snapshot. The most recent verification at or before `asOf` wins and conflicting statuses at that time are held. The result contains contact IDs and mailbox metrics without echoing email addresses.
