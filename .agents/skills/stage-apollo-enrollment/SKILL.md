---
name: stage-apollo-enrollment
description: Stage approved campaign contacts into paused Apollo sequence batches and reconcile partial enrollment results. Use for Apollo enrollment preparation, replay, or investigating skipped contacts.
license: MIT
---

# Stage Apollo enrollment

Use Node.js 22 or later. The runner generates paused batch proposals and reconciles response files locally.

1. Start with a frozen campaign's treatment assignments and reviewed drafts. Verify the target Apollo workspace, sequence, sender mailbox, copy, merge fields, and suppression policy. Resolve saved Apollo contact IDs by verified email using [the enrollment recipe](references/input.md).
2. Build a fresh suppression and Apollo contact snapshot. Run `node <skill-dir>/scripts/run.mjs plan.json`. Review holdouts, duplicate identities, prior sequence participation, and missing records. Enrolling a saved contact uses the sequence's configured content. Verify each reviewed draft is represented by that content or by tested Apollo merge fields before staging it.
3. When Apollo enrollment is authorized, recheck suppressions and memberships before submitting each paused batch. Preserve the contact IDs actually submitted. Keep activation separate so copy and deliverability can be verified before any sends.
4. Run the same script with the attempted batch and Apollo response as described in the reference. Count each contact separately. Re-read memberships before retrying an unresolved contact after a timeout or ambiguous response.

Report the fraction of approved drafts ready for staging, confirmed paused enrollments per attempted contact, skipped contacts by provider reason, and unresolved responses. Treat an unexpected membership state as a review item.
