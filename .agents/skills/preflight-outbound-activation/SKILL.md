---
name: preflight-outbound-activation
description: Check a frozen outbound list immediately before activation for stale email verification, new suppressions, and unhealthy sender mailboxes. Use before Apollo or another sequencer activates a reviewed campaign.
license: MIT
---

# Preflight outbound activation

1. Take the approved campaign's account assignments and drafts. Attach the intended sender mailbox to each draft. Pull a current suppression list and re-verify work addresses whose last verification is outside the approved age window.
2. Collect settled message outcomes and sender-health checks for the actual mailbox. Use your sending policy for acceptable bounce rate, sample size, and verification age. See [the input contract](references/input.md) for provider fields and history windows.
3. Run `node <skill-dir>/scripts/run.mjs preflight.json` with Node.js 22 or later. Fix mailbox-level holds before repeating per-contact checks. Review the `ready` IDs alongside the sequencer's current enrollment and content state before any authorized activation.
4. Report contacts held per reason, senders held, and hard bounces per finalized message in the configured history window. Keep holdout assignments and the latest suppression state when replaying the review.
