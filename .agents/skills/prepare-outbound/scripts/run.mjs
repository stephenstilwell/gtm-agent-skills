import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) return NaN;
  return timestamp / 86_400_000;
}

const placeholders = /\{\{([^{}]+)\}\}/g;
const allowed = new Set(['firstName', 'company', 'personalization']);

function keys(template) {
  return [...template.matchAll(placeholders)].map(match => match[1]);
}

function render(template, fields) {
  return template.replace(placeholders, (_, key) => fields[key]);
}

function singleLine(value) {
  return typeof value === 'string' && value.trim() && !/[\r\n\u2028\u2029]/.test(value);
}

function emailKey(email) {
  return String(email ?? '').trim().toLowerCase();
}

function run({ campaign, asOf, suppression, contacts }) {
  const { id, holdoutPercent, perAccount, maxSuppressionAgeDays, subject, body } = campaign;
  if (!id || !Number.isInteger(holdoutPercent) || holdoutPercent < 0 || holdoutPercent > 100
      || !Number.isSafeInteger(perAccount) || perAccount < 1
      || !Number.isSafeInteger(maxSuppressionAgeDays) || maxSuppressionAgeDays < 0
      || !singleLine(subject) || typeof body !== 'string' || !body.trim()) throw new Error('Invalid campaign');
  const requiredFields = new Set([...keys(subject), ...keys(body)]);
  if (!requiredFields.has('personalization') || [...requiredFields].some(key => !allowed.has(key))
      || [subject, body].some(template => /[{}]/.test(template.replace(placeholders, '')))) {
    throw new Error('Use supported placeholders and include personalization');
  }
  const age = day(asOf) - day(suppression.observedOn);
  if (!Number.isFinite(age) || age < 0 || age > maxSuppressionAgeDays
      || ![suppression.accountIds, suppression.contactIds, suppression.emails].every(Array.isArray)) {
    throw new Error('Supply a current suppression snapshot');
  }
  if (contacts.some(contact => !contact.id || !contact.accountId)
      || new Set(contacts.map(contact => contact.id)).size !== contacts.length) throw new Error('Supply unique contact IDs and account IDs');

  const suppressedAccounts = new Set(suppression.accountIds);
  const suppressedContacts = new Set(suppression.contactIds);
  const suppressedEmails = new Set(suppression.emails.map(emailKey));
  const emailAccounts = new Map();
  for (const contact of contacts) {
    const email = emailKey(contact.email);
    if (email && suppressedContacts.has(contact.id)) suppressedEmails.add(email);
    if (!emailAccounts.has(email)) emailAccounts.set(email, new Set());
    emailAccounts.get(email).add(contact.accountId);
  }

  const groupByAccount = new Map();
  const counts = new Map();
  const seen = new Set();
  const excluded = [];
  const drafts = [];
  for (const contact of [...contacts].sort((a, b) => a.id.localeCompare(b.id))) {
    const { accountId } = contact;
    const email = emailKey(contact.email);
    const count = counts.get(accountId) ?? 0;
    let reason;
    if (suppressedAccounts.has(accountId) || suppressedContacts.has(contact.id) || suppressedEmails.has(email)) reason = 'suppressed';
    else if (contact.qualified !== true || contact.verified !== true || contact.policyEligible !== true
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) reason = 'ineligible';
    else if (emailAccounts.get(email).size > 1) reason = 'email_account_conflict';
    else if (!singleLine(contact.evidenceRef) || [...requiredFields].some(key => !singleLine(contact.fields?.[key]))) reason = 'missing_personalization';
    else if (seen.has(email)) reason = 'duplicate_email';
    else if (count >= perAccount) reason = 'account_limit';
    if (reason) {
      excluded.push({ contactId: contact.id, accountId, reason });
      continue;
    }

    seen.add(email);
    counts.set(accountId, count + 1);
    if (!groupByAccount.has(accountId)) {
      const hash = createHash('sha256').update(JSON.stringify([id, accountId])).digest().readUInt32BE();
      groupByAccount.set(accountId, hash / 2 ** 32 * 100 < holdoutPercent ? 'holdout' : 'treatment');
    }
    if (groupByAccount.get(accountId) === 'treatment') {
      drafts.push({ contactId: contact.id, accountId, email, subject: render(subject, contact.fields),
        body: render(body, contact.fields), evidenceRef: contact.evidenceRef });
    }
  }
  const assignments = [...groupByAccount].sort(([a], [b]) => a.localeCompare(b))
    .map(([accountId, group]) => ({ accountId, group, eligibleContacts: counts.get(accountId) }));
  const holdoutAccounts = assignments.filter(item => item.group === 'holdout').length;
  return { campaignId: id, asOf, assignments, drafts, excluded,
    metrics: { eligibleAccounts: assignments.length, holdoutAccounts,
      treatmentAccounts: assignments.length - holdoutAccounts, drafts: drafts.length, excludedContacts: excluded.length } };
}

try {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  console.log(JSON.stringify(run(input), null, 2));
} catch (error) {
  console.error(`prepare-outbound: ${error.message}`);
  process.exitCode = 1;
}
