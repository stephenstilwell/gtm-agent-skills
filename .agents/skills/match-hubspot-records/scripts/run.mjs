import { readFileSync } from 'node:fs';

const text = value => typeof value === 'string' && value.trim() === value && value !== '';
const emailKey = value => String(value).trim().toLowerCase();
const domainKey = value => String(value).trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validDomain = value => /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(value);

function byId(rows, idField) {
  const result = new Map(rows.map(row => [row[idField], row]));
  if (result.size !== rows.length || [...result.keys()].some(id => !text(id))) throw new Error(`Supply unique ${idField} values`);
  return result;
}

function indexAliases(rows, primaryField, additionalField, normalize, valid) {
  const index = new Map();
  for (const row of rows) {
    if (!Array.isArray(row[additionalField])) throw new Error(`Supply ${additionalField} for each HubSpot record`);
    const values = row[primaryField] == null || row[primaryField] === '' ? row[additionalField] : [row[primaryField], ...row[additionalField]];
    for (const value of values) {
      if (typeof value !== 'string' || !valid(normalize(value))) throw new Error(`Invalid ${primaryField} in HubSpot snapshot`);
      const key = normalize(value);
      if (!index.has(key)) index.set(key, new Set());
      index.get(key).add(row.id);
    }
  }
  return index;
}

function resolveIdentity({ id, raw, index, records, normalize, valid, field }) {
  const key = raw == null || raw === '' ? null : normalize(raw);
  const reason = (code, candidateId) => ({ reason: `${field}_${code}`, candidateId });
  if (id != null && !text(id)) return reason('invalid_id');
  if (id != null && !records.has(id)) return reason('id_not_found');
  if (key !== null && (typeof raw !== 'string' || !valid(key))) return reason('invalid_key', id);
  const matches = key === null ? new Set() : index.get(key) ?? new Set();
  if (matches.size > 1) return { ...reason('ambiguous_key', id), candidateIds: [...matches].sort() };
  if (id && key !== null && !matches.has(id)) {
    return { ...reason('id_key_conflict', id), candidateIds: [...new Set([id, ...matches])].sort() };
  }
  if (id) return { id, method: 'id' };
  if (matches.size === 1) return { id: [...matches][0], method: field === 'contact' ? 'email' : 'domain' };
  return key !== null ? { reason: `${field}_unmatched`, unmatched: true } : {};
}

function run({ portalId, snapshot, rows }) {
  if (!text(portalId) || snapshot.portalId !== portalId || snapshot.complete !== true) {
    throw new Error('Supply a complete snapshot for the intended HubSpot portal');
  }
  byId(rows, 'rowId');
  const contacts = byId(snapshot.contacts, 'id');
  const companies = byId(snapshot.companies, 'id');
  if (snapshot.contacts.some(contact => contact.primaryCompanyId !== null && !companies.has(contact.primaryCompanyId))) {
    throw new Error('Include every primary company in the snapshot, or use null for confirmed absence');
  }
  const emailIndex = indexAliases(snapshot.contacts, 'email', 'additionalEmails', emailKey, validEmail);
  const domainIndex = indexAliases(snapshot.companies, 'domain', 'additionalDomains', domainKey, validDomain);

  const results = rows.map(row => {
    const contact = resolveIdentity({ id: row.hubspotContactId, raw: row.email, index: emailIndex, records: contacts,
      normalize: emailKey, valid: validEmail, field: 'contact' });
    const company = resolveIdentity({ id: row.hubspotCompanyId, raw: row.companyDomain, index: domainIndex, records: companies,
      normalize: domainKey, valid: validDomain, field: 'company' });
    const primary = contacts.get(contact.id)?.primaryCompanyId ?? null;
    const reasons = [contact.reason, company.reason].filter(Boolean);
    if (!contact.id && !contact.reason) reasons.push('missing_contact_identity');
    if (contact.id && company.id && company.id !== primary) reasons.push(primary ? 'primary_company_conflict' : 'primary_company_unverified');
    let decision;
    if (contact.unmatched && (!company.reason || company.unmatched)) decision = 'unmatched';
    else decision = reasons.length ? 'review' : 'ready';
    return { rowId: row.rowId, decision, hubspotContactId: contact.id ?? null, hubspotCompanyId: company.id ?? primary,
      contactMatch: contact.method ?? null, companyMatch: company.method ?? (primary && !company.reason ? 'primary_association' : null),
      primaryCompanyId: primary, candidateContactIds: contact.candidateIds ?? (contact.candidateId ? [contact.candidateId] : []),
      candidateCompanyIds: company.candidateIds ?? (company.candidateId ? [company.candidateId] : []), reasons };
  });

  const rowsByContact = new Map();
  for (const result of results) {
    const ids = result.hubspotContactId ? [result.hubspotContactId] : result.candidateContactIds;
    for (const id of ids) {
      if (!rowsByContact.has(id)) rowsByContact.set(id, []);
      rowsByContact.get(id).push(result);
    }
  }
  const duplicateRows = new Set([...rowsByContact.values()].filter(items => items.length > 1).flat());
  const metrics = { rows: results.length, ready: 0, review: 0, unmatched: 0 };
  for (const result of results) {
    if (duplicateRows.has(result)) {
      result.reasons.push('repeated_source_contact');
      result.decision = 'review';
    }
    metrics[result.decision]++;
  }
  return { portalId, rows: results, metrics };
}

try {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  console.log(JSON.stringify(run(input), null, 2));
} catch (error) {
  console.error(`match-hubspot-records: ${error.message}`);
  process.exitCode = 1;
}
