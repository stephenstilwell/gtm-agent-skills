import { readFileSync } from 'node:fs';

const hour = 3_600_000;
const text = value => typeof value === 'string' && value.trim() === value && value !== '';
const email = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

function time(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) throw new Error('Expected a UTC timestamp');
  const result = Date.parse(value);
  if (!Number.isFinite(result) || new Date(result).toISOString().slice(0, 19) !== value.slice(0, 19)) throw new Error('Invalid UTC timestamp');
  return result;
}

function index(rows, field) {
  const result = new Map(rows.map(row => [row[field], row]));
  if (result.size !== rows.length || [...result.keys()].some(value => !text(value))) throw new Error(`Expected unique ${field} values`);
  return result;
}

function latestVerifications(verifications, cutoff) {
  const latest = new Map();
  for (const record of verifications) {
    const key = email(record.email);
    const at = time(record.observedAt);
    if (!validEmail(key) || !text(record.status)) throw new Error('Invalid verification record');
    if (at > cutoff) continue;
    if (!latest.has(key) || at > latest.get(key).at) latest.set(key, { at, statuses: new Set(), hasEvidence: false });
    const entry = latest.get(key);
    if (entry.at === at) {
      entry.statuses.add(record.status);
      entry.hasEvidence ||= text(record.sourceRef);
    }
  }
  return latest;
}

function reviewMailboxes(mailboxes, messages, cutoff, policy) {
  const reports = new Map();
  const start = cutoff - policy.historyDays * 24 * hour;
  const end = cutoff - policy.settleHours * hour;
  for (const mailbox of index(mailboxes, 'id').values()) {
    const at = time(mailbox.observedAt);
    const from = time(mailbox.historyFrom);
    const through = time(mailbox.historyThrough);
    const reasons = [];
    if (at > cutoff || cutoff - at > policy.maxSnapshotAgeMinutes * 60_000) reasons.push('stale_sender_review');
    if (mailbox.senderApproved !== true || !text(mailbox.sourceRef)) reasons.push('sender_health_unconfirmed');
    if (from > start || through < end || through > at || from > through) reasons.push('incomplete_mailbox_history');
    reports.set(mailbox.id, { mailboxId: mailbox.id, messages: 0, finalized: 0, hardBounces: 0, unresolved: 0, reasons });
  }
  for (const message of index(messages, 'id').values()) {
    const sentAt = time(message.sentAt);
    const report = reports.get(message.mailboxId);
    if (!report || !['delivered', 'hard_bounce', 'soft_bounce', 'unresolved'].includes(message.status)) throw new Error('Invalid message history row');
    if (sentAt < start || sentAt > end) continue;
    report.messages++;
    if (message.status === 'unresolved') report.unresolved++;
    else report.finalized++;
    if (message.status === 'hard_bounce') report.hardBounces++;
  }
  for (const report of reports.values()) {
    report.hardBounceRate = report.finalized ? report.hardBounces / report.finalized : null;
    if (report.unresolved) report.reasons.push('unresolved_message_history');
    if (report.finalized < policy.minFinalizedMessages) report.reasons.push('insufficient_mailbox_sample');
    if (report.hardBounceRate !== null && report.hardBounceRate > policy.maxHardBounceRate) report.reasons.push('hard_bounce_rate_exceeded');
  }
  return { reports, historyFrom: new Date(start).toISOString(), historyThrough: new Date(end).toISOString() };
}

function suppressionLists(suppression, cutoff, policy, drafts) {
  const age = cutoff - time(suppression.observedAt);
  if (age < 0 || age > policy.maxSnapshotAgeMinutes * 60_000) throw new Error('Current suppression snapshot required');
  if (![suppression.accountIds, suppression.contactIds, suppression.emails].every(Array.isArray)
      || [...suppression.accountIds, ...suppression.contactIds].some(value => !text(value))) throw new Error('Invalid suppression lists');
  const accounts = new Set(suppression.accountIds);
  const contacts = new Set(suppression.contactIds);
  const emails = new Set(suppression.emails.map(email));
  if ([...emails].some(value => !validEmail(value))) throw new Error('Invalid suppression email');
  for (const draft of drafts) {
    if (accounts.has(draft.accountId) || contacts.has(draft.contactId)) emails.add(email(draft.email));
  }
  return { accounts, contacts, emails };
}

function run({ asOf, policy, outbound, suppression, verifications, mailboxes, messages }) {
  const cutoff = time(asOf);
  const durations = [policy.maxVerificationAgeHours, policy.maxSnapshotAgeMinutes, policy.historyDays, policy.settleHours];
  if (durations.some(value => !Number.isSafeInteger(value) || value < 0 || value > 100_000)
      || policy.historyDays * 24 <= policy.settleHours || !Number.isSafeInteger(policy.minFinalizedMessages) || policy.minFinalizedMessages < 1
      || !Number.isFinite(policy.maxHardBounceRate) || policy.maxHardBounceRate < 0 || policy.maxHardBounceRate > 1) throw new Error('Invalid activation policy');
  if (!text(outbound.campaignId)) throw new Error('Supply the campaign ID');
  const assignments = index(outbound.assignments, 'accountId');
  if ([...assignments.values()].some(item => !['holdout', 'treatment'].includes(item.group))) throw new Error('Invalid campaign assignment');
  const drafts = [...index(outbound.drafts, 'contactId').values()];
  const counts = new Map();
  for (const draft of drafts) counts.set(email(draft.email), (counts.get(email(draft.email)) ?? 0) + 1);
  const blocked = suppressionLists(suppression, cutoff, policy, drafts);
  const verified = latestVerifications(verifications, cutoff);
  const { reports, historyFrom, historyThrough } = reviewMailboxes(mailboxes, messages, cutoff, policy);
  const ready = [];
  const held = [];
  for (const { contactId, accountId, email: rawEmail, mailboxId } of drafts) {
    const key = email(rawEmail);
    const reasons = [];
    const group = assignments.get(accountId)?.group;
    const verification = verified.get(key);
    if (group !== 'treatment') reasons.push(group === 'holdout' ? 'holdout' : 'unassigned_account');
    if (blocked.accounts.has(accountId) || blocked.contacts.has(contactId) || blocked.emails.has(key)) reasons.push('suppressed');
    if (!validEmail(key)) reasons.push('invalid_email');
    else if (counts.get(key) > 1) reasons.push('duplicate_email');
    else if (!verification) reasons.push('verification_missing');
    else if (cutoff - verification.at > policy.maxVerificationAgeHours * hour) reasons.push('verification_stale');
    else if (verification.statuses.size !== 1 || !verification.statuses.has('verified') || !verification.hasEvidence) reasons.push('verification_unconfirmed');
    const report = reports.get(mailboxId);
    if (!report) reasons.push('unknown_mailbox');
    else if (report.reasons.length) reasons.push('mailbox_on_hold');
    const row = { contactId, accountId, mailboxId };
    if (reasons.length) held.push({ ...row, reasons });
    else ready.push(row);
  }
  return { campaignId: outbound.campaignId, asOf, historyFrom, historyThrough, ready, held, mailboxes: [...reports.values()],
    metrics: { drafts: drafts.length, ready: ready.length, held: held.length, mailboxesOnHold: [...reports.values()].filter(report => report.reasons.length).length } };
}

try {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  console.log(JSON.stringify(run(input), null, 2));
} catch (error) {
  console.error(`preflight-outbound-activation: ${error.message}`);
  process.exitCode = 1;
}
