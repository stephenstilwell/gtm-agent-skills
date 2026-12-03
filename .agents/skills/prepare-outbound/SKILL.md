---
name: prepare-outbound
description: Prepare evidence-backed outbound drafts and freeze an account-level campaign cohort. Use for sequence preparation, suppression checks, and outbound experiments with holdouts.
license: MIT
---

# Prepare outbound

Use Node.js 22 or later for the runner.

1. Confirm the approved offer, audience, sender, eligible jurisdictions, and a current suppression export. Use a stable campaign ID and holdout percentage. Eligibility applies before assignment.
2. Use qualified accounts and verified work addresses. For each contact, write one approved personalization line grounded in a traceable source, or route the contact for review. Configure campaign copy and the [outbound input](references/input.md). Honor account-level exclusions and stop rules.
3. Run `node <skill-dir>/scripts/run.mjs input.json`. Review treatment drafts, holdout assignments, and excluded rows. Freeze the eligible account list and assignments. Review the actual subject, body, links, sender identity, unsubscribe flow, and rendering in the target sequencer.
4. If enrollment is authorized, compare the frozen treatment cohort to fresh suppressions and existing enrollments immediately before upload. Use the sequencer's durable enrollment ID for replay and audit. Stop subsequent steps upon opt-out, bounce, or reply as defined by the campaign policy.

Measure positive replies and booked meetings per eligible account by assigned group within the same follow-up window. Where assignment is randomized by the campaign seed and tracked across the full cohort, report the absolute difference between group meeting rates. Track bounces, complaints, and opt-outs as guardrails.
