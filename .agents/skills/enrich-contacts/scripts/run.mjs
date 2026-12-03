import { readFileSync } from 'node:fs';

function money(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function run({ contacts, providers, attempts, budgetMinor }) {
  const costs = new Map(providers.map(provider => [provider.id, provider.maxCostMinor]));
  const contactIds = new Set(contacts.map(contact => contact.id));
  if (costs.size !== providers.length || providers.some(provider => !provider.id || !money(provider.maxCostMinor))) {
    throw new Error('Providers need unique IDs and nonnegative integer costs');
  }
  if (contactIds.size !== contacts.length || contacts.some(contact => !contact.id || !contact.accountId || !contact.accountDomain)) {
    throw new Error('Contacts need unique IDs, account IDs, and employer domains');
  }
  if (!money(budgetMinor)) throw new Error('budgetMinor must be a nonnegative integer');

  const byContact = new Map();
  const attemptIds = new Set();
  let spentMinor = 0;
  let pendingMinor = 0;
  for (const attempt of attempts) {
    if (!attempt.id || attemptIds.has(attempt.id) || !contactIds.has(attempt.contactId) || !costs.has(attempt.provider)
        || !money(attempt.costMinor) || !['pending', 'verified', 'unverified', 'miss'].includes(attempt.status)) {
      throw new Error('Invalid or duplicate enrichment attempt');
    }
    if (attempt.status === 'verified' && !attempt.evidenceRef) throw new Error('Verified attempts need evidenceRef');
    if (attempt.status === 'pending') {
      if (attempt.costMinor < costs.get(attempt.provider)) throw new Error('Pending attempts must reserve the maximum cost');
      pendingMinor += attempt.costMinor;
    } else spentMinor += attempt.costMinor;
    attemptIds.add(attempt.id);
    if (!byContact.has(attempt.contactId)) byContact.set(attempt.contactId, []);
    byContact.get(attempt.contactId).push(attempt);
  }
  if (!Number.isSafeInteger(spentMinor + pendingMinor)) throw new Error('Ledger total exceeds integer range');

  const verified = [];
  const unresolved = [];
  const next = [];
  let remainingMinor = budgetMinor - spentMinor - pendingMinor;
  const budgetExceeded = remainingMinor < 0;
  for (const contact of contacts) {
    const history = byContact.get(contact.id) ?? [];
    const resolved = history.filter(attempt => attempt.status === 'verified');
    const addresses = new Set(resolved.map(attempt => String(attempt.email ?? '').trim().toLowerCase()));
    const tried = new Set(history.map(attempt => attempt.provider));
    const nextProvider = providers.find(provider => !tried.has(provider.id));
    const [email] = addresses;
    let reason;
    if (history.some(attempt => attempt.status === 'pending')) reason = 'lookup_pending';
    else if (addresses.size > 1) reason = 'conflicting_verified_emails';
    else if (addresses.size === 1) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.split('@')[1] !== contact.accountDomain.trim().toLowerCase()) {
        reason = 'invalid_or_wrong_domain';
      } else verified.push({ ...contact, email, evidenceRefs: [...new Set(resolved.map(attempt => attempt.evidenceRef))].sort() });
    } else if (!nextProvider) reason = 'providers_exhausted';
    else if (nextProvider.maxCostMinor > remainingMinor) reason = 'budget_limit';
    else {
      next.push({ contactId: contact.id, provider: nextProvider.id, reserveMinor: nextProvider.maxCostMinor });
      remainingMinor -= nextProvider.maxCostMinor;
      reason = 'lookup_planned';
    }
    if (reason) unresolved.push({ contactId: contact.id, reason });
  }
  return {
    verified, unresolved, next,
    metrics: {
      contacts: contacts.length, verified: verified.length, spentMinor, pendingMinor, budgetExceeded,
      plannedMinor: next.reduce((sum, item) => sum + item.reserveMinor, 0),
      availableAfterPlanMinor: Math.max(0, remainingMinor),
      costPerVerifiedMinor: verified.length ? spentMinor / verified.length : null,
    },
  };
}

try {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  console.log(JSON.stringify(run(input), null, 2));
} catch (error) {
  console.error(`enrich-contacts: ${error.message}`);
  process.exitCode = 1;
}
