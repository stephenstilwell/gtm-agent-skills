import { readFileSync } from 'node:fs';

const text = value => typeof value === 'string' && value.trim() === value && value !== '';
const hasText = value => typeof value === 'string' && value.trim() !== '';
const emailKey = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = value => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);

function clock(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) return NaN;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 19) === value.slice(0, 19) ? timestamp : NaN;
}

function uniqueIds(values, label) {
  if (!Array.isArray(values) || !values.every(text) || new Set(values).size !== values.length) throw new Error(`${label} needs unique IDs`);
  return new Set(values);
}

function groupByEmail(rows) {
  const groups = new Map();
  for (const row of rows) {
    const email = emailKey(row.email);
    if (!groups.has(email)) groups.set(email, []);
    groups.get(email).push(row);
  }
  return groups;
}

function plan({ asOf, target, outbound, snapshot }) {
  const { workspaceId, campaignId, sequenceId, mailboxId, batchSize, maxSnapshotAgeMinutes } = target;
  if (![workspaceId, campaignId, sequenceId, mailboxId].every(text) || !Number.isSafeInteger(batchSize) || batchSize < 1
      || !Number.isSafeInteger(maxSnapshotAgeMinutes) || maxSnapshotAgeMinutes < 0) throw new Error('Invalid enrollment target');
  if (campaignId !== outbound.campaignId || workspaceId !== snapshot.workspaceId) throw new Error('Campaign or Apollo workspace does not match target');
  const age = (clock(asOf) - clock(snapshot.observedAt)) / 60_000;
  if (!Number.isFinite(age) || age < 0 || age > maxSnapshotAgeMinutes) throw new Error('Supply a current Apollo and suppression snapshot');

  const { assignments, drafts } = outbound;
  uniqueIds(assignments.map(item => item.accountId), 'Assignments');
  uniqueIds(drafts.map(item => item.contactId), 'Campaign drafts');
  if (assignments.some(item => !['holdout', 'treatment'].includes(item.group))) throw new Error('Supply valid campaign assignments');
  uniqueIds(snapshot.contacts.map(item => item.id), 'Apollo contacts');
  const groups = new Map(assignments.map(item => [item.accountId, item.group]));
  const contacts = groupByEmail(snapshot.contacts);
  const draftsByEmail = groupByEmail(drafts);
  const blockedAccounts = uniqueIds(snapshot.suppression.accountIds, 'Suppressed accounts');
  const blockedContacts = uniqueIds(snapshot.suppression.contactIds, 'Suppressed contacts');
  if (!Array.isArray(snapshot.suppression.emails)) throw new Error('Supply a suppression email list');
  const blockedEmails = new Set(snapshot.suppression.emails.map(emailKey));
  if ([...blockedEmails].some(value => !validEmail(value))) throw new Error('Supply valid suppression emails');
  for (const draft of drafts) {
    if (blockedAccounts.has(draft.accountId) || blockedContacts.has(draft.contactId)) blockedEmails.add(emailKey(draft.email));
  }

  const ready = [];
  const skipped = [];
  for (const draft of [...drafts].sort((a, b) => a.contactId.localeCompare(b.contactId))) {
    const { contactId, accountId } = draft;
    const email = emailKey(draft.email);
    const matches = contacts.get(email) ?? [];
    const apollo = matches[0];
    let reason;
    if (blockedEmails.has(email)) reason = 'suppressed';
    else if (groups.get(accountId) !== 'treatment') reason = groups.get(accountId) === 'holdout' ? 'holdout' : 'unassigned';
    else if (!validEmail(email) || !hasText(draft.subject) || !hasText(draft.body)) reason = 'invalid_draft';
    else if (draftsByEmail.get(email).length > 1) reason = 'duplicate_campaign_email';
    else if (matches.length !== 1) reason = matches.length ? 'ambiguous_apollo_contact' : 'missing_apollo_contact';
    else if (apollo.blocked !== false || apollo.emailStatus !== 'verified') reason = 'apollo_eligibility_unconfirmed';
    else if (!Array.isArray(apollo.memberships) || apollo.memberships.some(item => !text(item?.sequenceId) || !text(item?.status))) reason = 'membership_unknown';
    else if (apollo.memberships.some(item => item.sequenceId === sequenceId)) reason = 'already_in_target_sequence';
    else if (apollo.memberships.some(item => item.status !== 'finished')) reason = 'other_membership_requires_review';

    if (reason) skipped.push({ contactId, accountId, reason });
    else ready.push({ contactId, accountId, apolloContactId: apollo.id });
  }

  const batches = [];
  for (let offset = 0; offset < ready.length; offset += batchSize) {
    const members = ready.slice(offset, offset + batchSize);
    batches.push({ members, request: { method: 'POST', path: `/api/v1/emailer_campaigns/${encodeURIComponent(sequenceId)}/add_contact_ids`,
      query: { emailer_campaign_id: sequenceId, contact_ids: members.map(item => item.apolloContactId),
        send_email_from_email_account_id: mailboxId, status: 'paused' } } });
  }
  return { workspaceId, campaignId, sequenceId, asOf, observedAt: snapshot.observedAt, batches, skipped,
    metrics: { drafts: drafts.length, ready: ready.length, skipped: skipped.length } };
}

function reconcile({ sequenceId, attemptedContactIds, response }) {
  if (!text(sequenceId)) throw new Error('Supply the attempted sequence ID');
  const attempted = uniqueIds(attemptedContactIds, 'Attempted contacts');
  if (response != null && (typeof response !== 'object' || Array.isArray(response))) throw new Error('Supply an Apollo response object or null');
  if (response?.emailer_campaign?.id !== undefined && response.emailer_campaign.id !== sequenceId) throw new Error('Apollo response names a different sequence');
  const skipReasons = response?.skipped_contact_ids ?? {};
  if (typeof skipReasons !== 'object' || Array.isArray(skipReasons)) throw new Error('Apollo skipped_contact_ids must be keyed by contact ID');
  const skipped = new Map(Object.entries(skipReasons));
  const returned = new Map();
  for (const contact of response?.contacts ?? []) {
    if (!text(contact.id)) throw new Error('Invalid Apollo contact response');
    if (!returned.has(contact.id)) returned.set(contact.id, []);
    returned.get(contact.id).push(contact);
  }

  const metrics = { attempted: attempted.size, confirmed: 0, skipped: 0, unresolved: 0 };
  const outcomes = [];
  for (const apolloContactId of attempted) {
    const matches = returned.get(apolloContactId) ?? [];
    const memberships = (matches[0]?.contact_campaign_statuses ?? []).filter(item => item.emailer_campaign_id === sequenceId);
    let result;
    if (matches.length > 1 || memberships.length > 1 || (memberships.length && skipped.has(apolloContactId))) {
      result = { outcome: 'unresolved', reason: 'conflicting_provider_response' };
    } else if (memberships.length === 1 && text(memberships[0].id) && memberships[0].status === 'paused') {
      result = { outcome: 'confirmed', membershipId: memberships[0].id };
    } else if (memberships.length === 1) {
      result = { outcome: 'unresolved', reason: 'unexpected_membership', observedStatus: memberships[0].status ?? null };
    } else if (text(skipped.get(apolloContactId))) {
      result = { outcome: 'skipped', reason: skipped.get(apolloContactId) };
    } else result = { outcome: 'unresolved', reason: 'missing_provider_outcome' };
    outcomes.push({ apolloContactId, ...result });
    metrics[result.outcome]++;
  }
  const unexpectedContactIds = [...new Set([...returned.keys(), ...skipped.keys()])].filter(id => !attempted.has(id)).sort();
  return { sequenceId, outcomes, unexpectedContactIds, metrics };
}

try {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  if (input.mode !== undefined && !['plan', 'reconcile'].includes(input.mode)) throw new Error('Unknown mode');
  console.log(JSON.stringify(input.mode === 'reconcile' ? reconcile(input) : plan(input), null, 2));
} catch (error) {
  console.error(`stage-apollo-enrollment: ${error.message}`);
  process.exitCode = 1;
}
