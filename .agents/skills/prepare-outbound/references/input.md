# Outbound inputs and enrollment handoff

Supply `campaign`, `asOf`, `suppression`, and `contacts`. Use UTC calendar dates.

| Field | Shape |
| --- | --- |
| `campaign` | `{id, holdoutPercent, perAccount, maxSuppressionAgeDays, subject, body}`. Use a campaign ID fixed before assigning accounts. Percent is an integer from 0 to 100. |
| `suppression` | `{observedOn, accountIds, contactIds, emails}`. Use an authorized full suppression snapshot for the campaign's population, including active enrollment or relevant do-not-contact blocks. |
| `contacts[]` | `{id, accountId, email, qualified, verified, policyEligible, fields, evidenceRef}`. Set `policyEligible` only when outreach is allowed under the operator's policy for the contact, campaign, and jurisdiction. |

`subject` and `body` may interpolate `{{firstName}}`, `{{company}}`, and `{{personalization}}`. Values come from `fields`. Give `personalization` a reviewed, single-line claim drawn from the evidence identified by `evidenceRef`. Keep configured footers and unsubscribe options in the approved template or sequencer. Subject and value fields are single-line text. Treat generated copy as plain text and let the sequencer handle HTML escaping if needed.

The runner emits `drafts`, `assignments`, `excluded`, and `metrics`. It blocks stale snapshots, duplicate contact IDs, shared emails across accounts, and addresses on a suppression list. Account assignment hashes the campaign ID and account ID so all eligible contacts at an account receive the same group. Freeze the output before enrollment. Track post-assignment exclusions as delivery exceptions within the original assigned cohorts.

Use the operator's required outreach policy, including the sender's approved regions and opt-out mechanisms. Gmail authentication and unsubscribe requirements depend on sending patterns, and applicable laws depend on the sender and recipients. [Gmail sender guidelines](https://support.google.com/a/answer/81126) · [FTC CAN-SPAM guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)
