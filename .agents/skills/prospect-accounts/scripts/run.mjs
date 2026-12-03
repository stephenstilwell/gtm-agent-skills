import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function domain(value) {
  return String(value ?? '').trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
}

export function title(value) {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function evidenceUrl(value) {
  return typeof value === 'string' && URL.canParse(value) && new URL(value).protocol === 'https:';
}

function source(candidate) {
  if (evidenceUrl(candidate.sourceUrl)) return { sourceUrl: candidate.sourceUrl };
  if (typeof candidate.sourceRef === 'string' && candidate.sourceRef.trim()) return { sourceRef: candidate.sourceRef.trim() };
  return null;
}

export function run({ accounts, roles, candidates, perAccount }) {
  if (!Number.isSafeInteger(perAccount) || perAccount < 1) throw new Error('perAccount must be positive');
  const targets = new Map(accounts.map(account => [domain(account.domain), account.id]));
  if (targets.has('') || targets.size !== accounts.length || new Set(targets.values()).size !== accounts.length
      || accounts.some(account => !account.id)) throw new Error('Accounts need unique IDs and domains');
  const titles = new Map();
  for (const [rank, role] of roles.entries()) {
    for (const alias of role.titles) {
      const normalized = title(alias);
      if (normalized && !titles.has(normalized)) titles.set(normalized, { role: role.id, rank });
    }
  }
  if (!titles.size || roles.some(role => !role.id) || new Set(roles.map(role => role.id)).size !== roles.length) {
    throw new Error('Supply unique buyer roles and title aliases');
  }

  const byId = new Map();
  for (const candidate of candidates) {
    if (!candidate.id) throw new Error('Candidate ID is required');
    if (!byId.has(candidate.id)) byId.set(candidate.id, []);
    byId.get(candidate.id).push(candidate);
  }
  const rejected = [];
  const matches = [];
  for (const [id, records] of byId) {
    const signatures = new Set(records.map(record => JSON.stringify([domain(record.accountDomain), title(record.title)])));
    const evidence = records.map(record => ({ record, source: source(record) })).filter(item => item.source);
    const best = evidence.sort((a, b) => Object.values(a.source)[0].localeCompare(Object.values(b.source)[0])
      || String(a.record.title).localeCompare(String(b.record.title)))[0];
    if (signatures.size > 1) rejected.push({ id, reason: 'identity_conflict' });
    else if (!best) rejected.push({ id, reason: 'missing_evidence' });
    else {
      const candidate = best.record;
      const accountDomain = domain(candidate.accountDomain);
      const accountId = targets.get(accountDomain);
      const match = titles.get(title(candidate.title));
      if (!accountId) rejected.push({ id, reason: 'outside_cohort' });
      else if (!match) rejected.push({ id, reason: 'role_mismatch' });
      else matches.push({ id, accountId, accountDomain, title: candidate.title, ...best.source, ...match });
    }
  }

  const selected = [];
  const counts = new Map();
  for (const { rank, ...candidate } of matches.sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))) {
    const count = counts.get(candidate.accountId) ?? 0;
    if (count >= perAccount) rejected.push({ id: candidate.id, reason: 'account_limit' });
    else {
      selected.push(candidate);
      counts.set(candidate.accountId, count + 1);
    }
  }
  const uncoveredAccountIds = accounts.map(account => account.id).filter(id => !counts.has(id)).sort();
  const rejectionCounts = {};
  for (const { reason } of rejected) rejectionCounts[reason] = (rejectionCounts[reason] ?? 0) + 1;
  return {
    selected, uncoveredAccountIds, rejected: rejected.sort((a, b) => a.id.localeCompare(b.id)),
    metrics: { accounts: accounts.length, coveredAccounts: counts.size, selectedContacts: selected.length, rejectionCounts },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
    console.log(JSON.stringify(run(input), null, 2));
  } catch (error) {
    console.error(`prospect-accounts: ${error.message}`);
    process.exitCode = 1;
  }
}
